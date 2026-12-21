import type { FlushScheduler } from "./file-sink";
import { OtlpClient } from "./otlp-client";
import {
	DEFAULT_OTLP_BATCH_SIZE,
	DEFAULT_OTLP_FLUSH_INTERVAL_MS,
	DEFAULT_OTLP_MAX_QUEUE_SIZE,
	DEFAULT_OTLP_RETRY_BASE_MS,
	DEFAULT_OTLP_RETRY_MAX_MS,
	OTLP_INTERNAL_SCOPE,
	type OtlpRuntimeConfig,
	type OtlpSinkOptions,
	type OtlpSinkStatus,
	type OtlpStaticIdentity,
	type OtlpTestResult,
} from "./otlp-contracts";
import { validateOtlpEndpoint } from "./otlp-endpoint";
import { OtlpQueue } from "./otlp-queue";
import { buildOtlpResourceIdentity, computeBackoffDelayMs, defaultOtlpSchedule } from "./otlp-utils";
import { redactLogEntry, redactSpanRecord, type RedactOptions } from "./redact";
import { isAtLeast, type LogEntry, type LogSink, type SpanRecord, type TraceSink } from "./types";

export {
	DEFAULT_OTLP_BATCH_SIZE,
	DEFAULT_OTLP_FLUSH_INTERVAL_MS,
	DEFAULT_OTLP_MAX_QUEUE_SIZE,
	DEFAULT_OTLP_PERSIST_DELAY_MS,
	DEFAULT_OTLP_RETRY_BASE_MS,
	DEFAULT_OTLP_RETRY_MAX_MS,
	OTLP_INTERNAL_SCOPE,
	type OtlpRuntimeConfig,
	type OtlpSinkOptions,
	type OtlpSinkStatus,
	type OtlpStaticIdentity,
	type OtlpTestResult,
} from "./otlp-contracts";

/**
 * Coordinates batching, flush/retry scheduling, status publication, and log/trace
 * sink lifecycles over {@link OtlpQueue} and {@link OtlpClient}.
 * Never logs its own sends into `LogService`.
 * See [[decision-user-owned-otlp-export-extends-observability-privacy-posture]].
 */
export class OtlpSink implements LogSink, TraceSink {
	private readonly identity: OtlpStaticIdentity;
	private readonly getRedactOptions: () => Omit<RedactOptions, "fullDetail">;
	private readonly now: () => number;
	private readonly client: OtlpClient;
	private readonly queue: OtlpQueue;
	private readonly schedule: FlushScheduler;
	private readonly batchSize: number;
	private readonly flushIntervalMs: number;
	private readonly retryBaseMs: number;
	private readonly retryMaxMs: number;
	private readonly listeners = new Set<() => void>();

	private config: OtlpRuntimeConfig | null = null;
	private validatedBaseUrl: string | null = null;
	private endpointError: string | null = null;

	private sentCount = 0;
	private lastError: string | null = null;
	private lastSuccessAt: number | null = null;
	private consecutiveFailures = 0;

	private cancelFlushTimer: (() => void) | null = null;
	private cancelRetryTimer: (() => void) | null = null;
	/** At most one drain runs; it loops until the queue is empty, so later flushes join it. */
	private draining = false;
	private drainRun: Promise<void> = Promise.resolve();
	private disposed = false;
	private statusSnapshot: OtlpSinkStatus;

	constructor(options: OtlpSinkOptions) {
		this.identity = options.identity;
		this.getRedactOptions = options.getRedactOptions ?? (() => ({}));
		this.now = options.now;
		this.schedule = options.schedule ?? defaultOtlpSchedule;
		this.batchSize = Math.max(1, options.batchSize ?? DEFAULT_OTLP_BATCH_SIZE);
		this.flushIntervalMs = Math.max(1, options.flushIntervalMs ?? DEFAULT_OTLP_FLUSH_INTERVAL_MS);
		this.retryBaseMs = Math.max(1, options.retryBaseMs ?? DEFAULT_OTLP_RETRY_BASE_MS);
		this.retryMaxMs = Math.max(this.retryBaseMs, options.retryMaxMs ?? DEFAULT_OTLP_RETRY_MAX_MS);

		this.client = new OtlpClient({
			identity: options.identity,
			getSecret: options.getSecret,
			now: options.now,
			...(options.transport ? { transport: options.transport } : {}),
		});
		this.queue = new OtlpQueue({
			namespace: options.namespace,
			vaultScope: options.vaultScope,
			maxQueueSize: options.maxQueueSize ?? DEFAULT_OTLP_MAX_QUEUE_SIZE,
			schedule: this.schedule,
			onPersisted: () => this.publishStatus(),
			...(options.backend ? { backend: options.backend } : {}),
		});

		this.statusSnapshot = this.buildStatus();
	}

	getStatus = (): OtlpSinkStatus => this.statusSnapshot;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	applyConfig(config: OtlpRuntimeConfig): void {
		if (this.disposed) return;
		this.config = config;

		if (!config.enabled) {
			this.resetInactiveState(null, true);
			return;
		}

		const validation = validateOtlpEndpoint(config.endpoint);
		if (!validation.valid) {
			this.resetInactiveState(validation.reason, false);
			return;
		}

		this.validatedBaseUrl = validation.baseUrl;
		this.endpointError = null;
		this.publishStatus();
		this.armFlushTimerIfIdle();
	}

	write(entry: LogEntry): void {
		const active = this.activeConnection();
		if (!active) return;
		const { cfg } = active;
		if (entry.scope === OTLP_INTERNAL_SCOPE || cfg.include === "traces") return;
		if (!isAtLeast(entry.level, cfg.minLevel)) return;

		this.queue.enqueueLog(
			redactLogEntry(entry, {
				...this.getRedactOptions(),
				fullDetail: cfg.fullDetail,
			})
		);
		this.onEnqueued();
	}

	writeSpan(span: SpanRecord): void {
		const active = this.activeConnection();
		if (!active) return;
		const { cfg } = active;
		if (span.scope === OTLP_INTERNAL_SCOPE || cfg.include === "logs") return;

		this.queue.enqueueSpan(
			redactSpanRecord(span, {
				...this.getRedactOptions(),
				fullDetail: cfg.fullDetail,
			})
		);
		this.onEnqueued();
	}

	flush(): Promise<void> {
		this.queue.flushPendingPersist();
		if (this.draining) return this.drainRun;

		this.clearTimers();
		this.draining = true;
		this.drainRun = Promise.resolve().then(() => this.drain());
		return this.drainRun;
	}

	async dispose(): Promise<void> {
		if (this.disposed) return;
		this.queue.flushPendingPersist();
		this.clearTimers();
		if (this.activeConnection() !== null && this.queue.pendingCount > 0) {
			await this.flush();
		} else {
			await this.drainRun;
		}
		this.disposed = true;
		this.clearTimers();
		this.queue.clearPersistTimer();
		this.listeners.clear();
	}

	testConnection(overrideConfig?: OtlpRuntimeConfig): Promise<OtlpTestResult> {
		const cfg = overrideConfig ?? this.config;
		if (!cfg) {
			return Promise.resolve({ ok: false, message: "OTLP configuration is not loaded yet." });
		}
		return this.client.testConnection(cfg);
	}

	private activeConnection(): { cfg: OtlpRuntimeConfig; baseUrl: string } | null {
		const baseUrl = this.validatedBaseUrl;
		if (this.disposed || baseUrl === null) return null;
		const cfg = this.config;
		return cfg?.enabled ? { cfg, baseUrl } : null;
	}

	private resetInactiveState(endpointError: string | null, resetFailures: boolean): void {
		this.validatedBaseUrl = null;
		this.endpointError = endpointError;
		this.clearTimers();
		if (resetFailures) this.consecutiveFailures = 0;
		this.publishStatus();
	}

	private onEnqueued(): void {
		this.publishStatus();
		// A running drain picks the record up, and a pending retry must not be cut
		// short: offline, every further record would otherwise send at once.
		if (this.draining || this.cancelRetryTimer !== null) return;
		if (this.queue.pendingCount >= this.batchSize) {
			void this.flush();
			return;
		}
		if (this.cancelFlushTimer === null) this.armFlushTimer();
	}

	/** Queued records always have a timer or a running drain behind them. */
	private armFlushTimerIfIdle(): void {
		if (this.activeConnection() === null || this.queue.pendingCount === 0 || this.draining) return;
		if (this.cancelFlushTimer === null && this.cancelRetryTimer === null) this.armFlushTimer();
	}

	private armFlushTimer(): void {
		this.cancelFlushTimer = this.schedule(() => {
			this.cancelFlushTimer = null;
			void this.flush();
		}, this.flushIntervalMs);
	}

	private armRetryTimer(delayMs: number): void {
		this.cancelRetryTimer?.();
		this.cancelRetryTimer = this.schedule(() => {
			this.cancelRetryTimer = null;
			void this.flush();
		}, delayMs);
	}

	private clearTimers(): void {
		this.cancelFlushTimer?.();
		this.cancelFlushTimer = null;
		this.cancelRetryTimer?.();
		this.cancelRetryTimer = null;
	}

	private async drain(): Promise<void> {
		try {
			await this.sendQueued();
		} finally {
			this.draining = false;
			this.armFlushTimerIfIdle();
		}
	}

	private async sendQueued(): Promise<void> {
		let active = this.activeConnection();
		while (active) {
			const batch = this.queue.nextBatch(this.batchSize);
			if (!batch) return;

			const identity = buildOtlpResourceIdentity(this.identity, active.cfg);
			const result = await this.client.post(active.baseUrl, batch.path, batch.buildPayload(identity), active.cfg);

			if (result.outcome === "retry") {
				this.consecutiveFailures += 1;
				this.lastError = result.reason ?? "Retryable error";
				const delayMs = computeBackoffDelayMs(
					this.consecutiveFailures,
					this.retryBaseMs,
					this.retryMaxMs,
					result.retryAfterMs ?? null
				);
				this.armRetryTimer(delayMs);
				this.publishStatus();
				return;
			}

			this.consecutiveFailures = 0;
			if (result.outcome === "drop") {
				this.lastError = result.reason ?? "Dropped batch";
			} else {
				this.lastError = null;
				this.lastSuccessAt = this.now();
				this.sentCount += batch.count;
			}
			batch.ack(result.outcome === "drop");
			this.publishStatus();
			active = this.activeConnection();
		}
	}

	private buildStatus(): OtlpSinkStatus {
		return {
			enabled: this.config?.enabled ?? false,
			validEndpoint: this.validatedBaseUrl !== null,
			endpointError: this.endpointError,
			queuedLogs: this.queue.queuedLogs,
			queuedSpans: this.queue.queuedSpans,
			droppedCount: this.queue.droppedCount,
			sentCount: this.sentCount,
			lastError: this.lastError,
			lastSuccessAt: this.lastSuccessAt,
		};
	}

	private publishStatus(): void {
		this.statusSnapshot = this.buildStatus();
		for (const listener of this.listeners) {
			listener();
		}
	}
}
