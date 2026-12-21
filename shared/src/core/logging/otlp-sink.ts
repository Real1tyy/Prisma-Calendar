import { z } from "zod";

import { requestUrlTransport, type HttpTransport } from "../../billing-api/transport";
import { describeError } from "../../utils/errors";
import { LocalKV, type KVBackend } from "../storage/local-kv";
import type { FlushScheduler } from "./file-sink";
import {
	encodeOtlpLogsPayload,
	encodeOtlpTracesPayload,
	type OtlpLogsPayload,
	type OtlpResourceIdentity,
	type OtlpTracesPayload,
} from "./otlp";
import type { OtlpDeviceSnapshot } from "./otlp-device";
import { parseOtlpHeaders, validateOtlpEndpoint } from "./otlp-endpoint";
import { redactLogEntry, redactSpanRecord, type RedactOptions } from "./redact";
import type { OtlpIncludeMode } from "./settings";
import {
	isAtLeast,
	LOG_LEVELS,
	type LogEntry,
	type LogLevel,
	type LogSink,
	type SpanRecord,
	type TraceSink,
} from "./types";

export const DEFAULT_OTLP_BATCH_SIZE = 200;
export const DEFAULT_OTLP_FLUSH_INTERVAL_MS = 10_000;
export const DEFAULT_OTLP_MAX_QUEUE_SIZE = 1_000;
export const DEFAULT_OTLP_RETRY_BASE_MS = 1_000;
export const DEFAULT_OTLP_RETRY_MAX_MS = 60_000;
/** Storing serializes the whole queue, so a burst of records shares one write. */
export const DEFAULT_OTLP_PERSIST_DELAY_MS = 1_000;

/** Scope reserved for OTLP self-diagnostics; `OtlpSink` always ignores it to avoid send loops. */
export const OTLP_INTERNAL_SCOPE = "logging.otlp";

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const QUEUE_SCOPE_PREFIX = "otlp-queue";

const PersistedQueueSchema = z.object({
	logs: z.array(z.unknown()).catch([]),
	spans: z.array(z.unknown()).catch([]),
});

export interface OtlpRuntimeConfig {
	enabled: boolean;
	endpoint: string;
	headers: string;
	secretName: string;
	environment: string;
	minLevel: LogLevel;
	include: OtlpIncludeMode;
	fullDetail: boolean;
	device: OtlpDeviceSnapshot;
}

export interface OtlpStaticIdentity {
	pluginId: string;
	pluginVersion: string;
	buildCommit?: string;
	platform: string;
	obsidianVersion: string;
}

export interface OtlpSinkStatus {
	readonly enabled: boolean;
	readonly validEndpoint: boolean;
	readonly endpointError: string | null;
	readonly queuedLogs: number;
	readonly queuedSpans: number;
	readonly droppedCount: number;
	readonly sentCount: number;
	readonly lastError: string | null;
	readonly lastSuccessAt: number | null;
}

export interface OtlpTestResult {
	readonly ok: boolean;
	readonly status?: number;
	readonly message: string;
}

export interface OtlpSinkOptions {
	namespace: string;
	vaultScope: string;
	identity: OtlpStaticIdentity;
	getSecret: (secretName: string) => string;
	getRedactOptions?: () => Omit<RedactOptions, "fullDetail">;
	now: () => number;
	transport?: HttpTransport;
	backend?: KVBackend;
	schedule?: FlushScheduler;
	batchSize?: number;
	flushIntervalMs?: number;
	maxQueueSize?: number;
	retryBaseMs?: number;
	retryMaxMs?: number;
}

const defaultSchedule: FlushScheduler = (callback, delayMs) => {
	const handle = window.setTimeout(callback, delayMs);
	return () => window.clearTimeout(handle);
};

function sanitizeErrorText(text: string, secret: string): string {
	const trimmed = secret.trim();
	if (trimmed.length >= 4 && text.includes(trimmed)) {
		return text.replaceAll(trimmed, "[redacted]");
	}
	return text;
}

function parseRetryAfterMs(headers: Record<string, string> | undefined): number | null {
	if (!headers) return null;
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() !== "retry-after") continue;
		const seconds = Number(value.trim());
		if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
	}
	return null;
}

function isPersistedLogEntry(value: unknown): value is LogEntry {
	if (typeof value !== "object" || value === null) return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item["seq"] === "number" &&
		typeof item["ts"] === "number" &&
		(LOG_LEVELS as readonly unknown[]).includes(item["level"]) &&
		typeof item["scope"] === "string" &&
		typeof item["message"] === "string"
	);
}

function isPersistedSpanRecord(value: unknown): value is SpanRecord {
	if (typeof value !== "object" || value === null) return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item["traceId"] === "string" &&
		typeof item["spanId"] === "string" &&
		typeof item["scope"] === "string" &&
		typeof item["name"] === "string" &&
		typeof item["kind"] === "string" &&
		typeof item["startTs"] === "number" &&
		typeof item["endTs"] === "number" &&
		typeof item["status"] === "object" &&
		item["status"] !== null
	);
}

/**
 * Batched, offline-resilient OTLP/HTTP JSON sink for logs and traces.
 *
 * Unsent records are redacted before entering the device-local queue (`LocalKV`),
 * flushed every 10s / 200 records / background transition, and retried with
 * exponential backoff on 429/502/503/504 or transport failure without creating
 * duplicates. Never logs its own sends into `LogService`.
 * See [[decision-user-owned-otlp-export-extends-observability-privacy-posture]].
 */
export class OtlpSink implements LogSink, TraceSink {
	private readonly identity: OtlpStaticIdentity;
	private readonly getSecret: (secretName: string) => string;
	private readonly getRedactOptions: () => Omit<RedactOptions, "fullDetail">;
	private readonly now: () => number;
	private readonly transport: HttpTransport;
	private readonly kv: LocalKV<z.infer<typeof PersistedQueueSchema>>;
	private readonly queueScope: string;
	private readonly schedule: FlushScheduler;
	private readonly batchSize: number;
	private readonly flushIntervalMs: number;
	private readonly maxQueueSize: number;
	private readonly retryBaseMs: number;
	private readonly retryMaxMs: number;
	private readonly listeners = new Set<() => void>();

	private config: OtlpRuntimeConfig | null = null;
	private validatedBaseUrl: string | null = null;
	private endpointError: string | null = null;

	private logQueue: LogEntry[] = [];
	private spanQueue: SpanRecord[] = [];
	private droppedCount = 0;
	private sentCount = 0;
	private lastError: string | null = null;
	private lastSuccessAt: number | null = null;
	private consecutiveFailures = 0;

	private cancelFlushTimer: (() => void) | null = null;
	private cancelRetryTimer: (() => void) | null = null;
	private cancelPersistTimer: (() => void) | null = null;
	/** At most one drain runs; it loops until the queue is empty, so later flushes join it. */
	private draining = false;
	private drainRun: Promise<void> = Promise.resolve();
	private disposed = false;
	private statusSnapshot: OtlpSinkStatus;

	constructor(options: OtlpSinkOptions) {
		this.identity = options.identity;
		this.getSecret = options.getSecret;
		this.getRedactOptions = options.getRedactOptions ?? (() => ({}));
		this.now = options.now;
		this.transport = options.transport ?? requestUrlTransport;
		this.schedule = options.schedule ?? defaultSchedule;
		this.batchSize = Math.max(1, options.batchSize ?? DEFAULT_OTLP_BATCH_SIZE);
		this.flushIntervalMs = Math.max(1, options.flushIntervalMs ?? DEFAULT_OTLP_FLUSH_INTERVAL_MS);
		this.maxQueueSize = Math.max(1, options.maxQueueSize ?? DEFAULT_OTLP_MAX_QUEUE_SIZE);
		this.retryBaseMs = Math.max(1, options.retryBaseMs ?? DEFAULT_OTLP_RETRY_BASE_MS);
		this.retryMaxMs = Math.max(this.retryBaseMs, options.retryMaxMs ?? DEFAULT_OTLP_RETRY_MAX_MS);
		this.queueScope = `${QUEUE_SCOPE_PREFIX}:${options.vaultScope || "default"}`;
		this.kv = new LocalKV({
			namespace: options.namespace,
			schema: PersistedQueueSchema,
			...(options.backend ? { backend: options.backend } : {}),
		});

		this.hydrateQueue();
		this.statusSnapshot = this.buildStatus();
	}

	getStatus = (): OtlpSinkStatus => {
		return this.statusSnapshot;
	};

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
			this.validatedBaseUrl = null;
			this.endpointError = null;
			this.clearTimers();
			this.consecutiveFailures = 0;
			this.publishStatus();
			return;
		}

		const validation = validateOtlpEndpoint(config.endpoint);
		if (!validation.valid) {
			this.validatedBaseUrl = null;
			this.endpointError = validation.reason;
			this.clearTimers();
			this.publishStatus();
			return;
		}

		this.validatedBaseUrl = validation.baseUrl;
		this.endpointError = null;
		this.publishStatus();

		this.armFlushTimerIfIdle();
	}

	write(entry: LogEntry): void {
		if (!this.canAccept() || !this.config) return;
		if (entry.scope === OTLP_INTERNAL_SCOPE) return;
		if (this.config.include === "traces") return;
		if (!isAtLeast(entry.level, this.config.minLevel)) return;

		const redacted = redactLogEntry(entry, {
			...this.getRedactOptions(),
			fullDetail: this.config.fullDetail,
		});
		this.logQueue.push(redacted);
		this.enforceQueueCap();
		this.schedulePersist();
		this.onEnqueued();
	}

	writeSpan(span: SpanRecord): void {
		if (!this.canAccept() || !this.config) return;
		if (span.scope === OTLP_INTERNAL_SCOPE) return;
		if (this.config.include === "logs") return;

		const redacted = redactSpanRecord(span, {
			...this.getRedactOptions(),
			fullDetail: this.config.fullDetail,
		});
		this.spanQueue.push(redacted);
		this.enforceQueueCap();
		this.schedulePersist();
		this.onEnqueued();
	}

	flush(): Promise<void> {
		this.storePendingWrites();
		if (this.draining) return this.drainRun;

		this.clearTimers();
		this.draining = true;
		this.drainRun = Promise.resolve().then(() => this.drain());
		return this.drainRun;
	}

	async dispose(): Promise<void> {
		if (this.disposed) return;
		this.storePendingWrites();
		this.clearTimers();
		if (this.canAccept() && this.pendingCount > 0) {
			await this.flush();
		} else {
			await this.drainRun;
		}
		this.disposed = true;
		this.clearTimers();
		this.listeners.clear();
	}

	async testConnection(overrideConfig?: OtlpRuntimeConfig): Promise<OtlpTestResult> {
		const cfg = overrideConfig ?? this.config;
		if (!cfg) {
			return { ok: false, message: "OTLP configuration is not loaded yet." };
		}

		const validation = validateOtlpEndpoint(cfg.endpoint);
		if (!validation.valid) {
			return { ok: false, message: validation.reason };
		}

		const secret = this.resolveSecret(cfg.secretName);
		const headers = {
			"Content-Type": "application/json",
			...parseOtlpHeaders(cfg.headers, secret),
		};
		const identity = this.buildIdentity(cfg);
		const ts = this.now();

		try {
			const sendLogs = cfg.include !== "traces";
			const path = sendLogs ? "/v1/logs" : "/v1/traces";
			const payload = sendLogs
				? encodeOtlpLogsPayload(
						[
							{
								seq: 0,
								ts,
								level: "info",
								scope: OTLP_INTERNAL_SCOPE,
								message: `OTLP connection test from ${identity.deviceName}`,
								data: { test: true },
							},
						],
						identity
					)
				: encodeOtlpTracesPayload(
						[
							{
								traceId: "0".repeat(31) + "1",
								spanId: "0".repeat(15) + "1",
								scope: OTLP_INTERNAL_SCOPE,
								name: "otlp.connection.test",
								kind: "client",
								startTs: ts,
								endTs: ts + 1,
								attributes: { test: true },
								status: { code: "ok" },
							},
						],
						identity
					);

			const response = await this.transport({
				url: `${validation.baseUrl}${path}`,
				method: "POST",
				headers,
				body: JSON.stringify(payload),
			});

			if (response.status >= 200 && response.status < 300) {
				return {
					ok: true,
					status: response.status,
					message: `Connected — test ${sendLogs ? "log" : "trace"} accepted (HTTP ${response.status}).`,
				};
			}

			const detail = response.body ? `: ${sanitizeErrorText(response.body.slice(0, 140), secret)}` : "";
			return {
				ok: false,
				status: response.status,
				message: `Collector returned HTTP ${response.status}${detail}`,
			};
		} catch (error) {
			return {
				ok: false,
				message: `Connection failed: ${sanitizeErrorText(describeError(error), secret)}`,
			};
		}
	}

	private get pendingCount(): number {
		return this.logQueue.length + this.spanQueue.length;
	}

	private canAccept(): boolean {
		return !this.disposed && this.config !== null && this.config.enabled && this.validatedBaseUrl !== null;
	}

	private onEnqueued(): void {
		this.publishStatus();
		// A running drain picks the record up, and a pending retry must not be cut
		// short: offline, every further record would otherwise send at once.
		if (this.draining || this.cancelRetryTimer !== null) return;
		if (this.pendingCount >= this.batchSize) {
			void this.flush();
			return;
		}
		if (this.cancelFlushTimer === null) this.armFlushTimer();
	}

	private schedulePersist(): void {
		this.cancelPersistTimer ??= this.schedule(() => {
			this.persistQueue();
			this.publishStatus();
		}, DEFAULT_OTLP_PERSIST_DELAY_MS);
	}

	private storePendingWrites(): void {
		if (this.cancelPersistTimer !== null) this.persistQueue();
	}

	/** Queued records always have a timer or a running drain behind them. */
	private armFlushTimerIfIdle(): void {
		if (!this.canAccept() || this.pendingCount === 0 || this.draining) return;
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
		while (this.canAccept() && this.pendingCount > 0) {
			if (this.logQueue.length > 0) {
				const batch = this.logQueue.slice(0, this.batchSize);
				const outcome = await this.sendBatch("/v1/logs", (identity) => encodeOtlpLogsPayload(batch, identity));
				if (outcome === "retry") return;
				const sentSet = new Set(batch);
				this.logQueue = this.logQueue.filter((item) => !sentSet.has(item));
				if (outcome === "ok") {
					this.sentCount += batch.length;
				} else {
					this.droppedCount += batch.length;
				}
				this.persistQueue();
				this.publishStatus();
				continue;
			}

			if (this.spanQueue.length > 0) {
				const batch = this.spanQueue.slice(0, this.batchSize);
				const outcome = await this.sendBatch("/v1/traces", (identity) => encodeOtlpTracesPayload(batch, identity));
				if (outcome === "retry") return;
				const sentSet = new Set(batch);
				this.spanQueue = this.spanQueue.filter((item) => !sentSet.has(item));
				if (outcome === "ok") {
					this.sentCount += batch.length;
				} else {
					this.droppedCount += batch.length;
				}
				this.persistQueue();
				this.publishStatus();
			}
		}
	}

	private async sendBatch(
		path: "/v1/logs" | "/v1/traces",
		buildPayload: (identity: OtlpResourceIdentity) => OtlpLogsPayload | OtlpTracesPayload
	): Promise<"ok" | "retry" | "drop"> {
		if (!this.config || !this.validatedBaseUrl) return "retry";
		const secret = this.resolveSecret(this.config.secretName);
		const headers = {
			"Content-Type": "application/json",
			...parseOtlpHeaders(this.config.headers, secret),
		};
		const body = JSON.stringify(buildPayload(this.buildIdentity(this.config)));

		try {
			const response = await this.transport({
				url: `${this.validatedBaseUrl}${path}`,
				method: "POST",
				headers,
				body,
			});

			if (response.status >= 200 && response.status < 300) {
				this.consecutiveFailures = 0;
				this.lastError = null;
				this.lastSuccessAt = this.now();
				return "ok";
			}

			if (RETRYABLE_STATUSES.has(response.status)) {
				this.scheduleBackoff(`HTTP ${response.status}`, parseRetryAfterMs(response.headers));
				return "retry";
			}

			this.consecutiveFailures = 0;
			this.lastError = `Dropped batch after HTTP ${response.status}`;
			return "drop";
		} catch (error) {
			const message = sanitizeErrorText(describeError(error), secret);
			this.scheduleBackoff(message, null);
			return "retry";
		}
	}

	private scheduleBackoff(reason: string, retryAfterMs: number | null): void {
		this.consecutiveFailures += 1;
		this.lastError = reason;
		const expDelay = Math.min(this.retryMaxMs, this.retryBaseMs * 2 ** (this.consecutiveFailures - 1));
		const delay = retryAfterMs !== null ? Math.min(this.retryMaxMs, Math.max(expDelay, retryAfterMs)) : expDelay;
		this.armRetryTimer(delay);
		this.publishStatus();
	}

	private resolveSecret(secretName: string): string {
		const trimmed = secretName.trim();
		if (!trimmed) return "";
		try {
			return this.getSecret(trimmed) || "";
		} catch {
			return "";
		}
	}

	private buildIdentity(cfg: OtlpRuntimeConfig): OtlpResourceIdentity {
		return {
			pluginId: this.identity.pluginId,
			pluginVersion: this.identity.pluginVersion,
			...(this.identity.buildCommit ? { buildCommit: this.identity.buildCommit } : {}),
			environment: cfg.environment,
			deviceId: cfg.device.deviceId,
			deviceName: cfg.device.resolvedDeviceName,
			platform: this.identity.platform,
			obsidianVersion: this.identity.obsidianVersion,
		};
	}

	private enforceQueueCap(): void {
		while (this.pendingCount > this.maxQueueSize) {
			if (this.logQueue.length > 0 && this.spanQueue.length > 0) {
				if (this.logQueue[0].ts <= this.spanQueue[0].startTs) {
					this.logQueue.shift();
				} else {
					this.spanQueue.shift();
				}
			} else if (this.logQueue.length > 0) {
				this.logQueue.shift();
			} else {
				this.spanQueue.shift();
			}
			this.droppedCount += 1;
		}
	}

	private hydrateQueue(): void {
		const stored = this.kv.get(this.queueScope);
		if (!stored) return;
		this.logQueue = stored.logs.filter(isPersistedLogEntry);
		this.spanQueue = stored.spans.filter(isPersistedSpanRecord);
		this.droppedCount += stored.logs.length + stored.spans.length - this.pendingCount;
		this.enforceQueueCap();
	}

	private persistQueue(): void {
		this.cancelPersistTimer?.();
		this.cancelPersistTimer = null;
		for (let attempt = 0; attempt < 4; attempt++) {
			try {
				if (this.pendingCount === 0) {
					this.kv.delete(this.queueScope);
				} else {
					this.kv.set(this.queueScope, { logs: this.logQueue, spans: this.spanQueue });
				}
				return;
			} catch {
				// Storage quota exhausted — evict oldest half and retry.
				if (this.pendingCount === 0) return;
				const toDrop = Math.max(1, Math.floor(this.pendingCount / 2));
				for (let i = 0; i < toDrop && this.pendingCount > 0; i++) {
					if (this.logQueue.length >= this.spanQueue.length && this.logQueue.length > 0) {
						this.logQueue.shift();
					} else if (this.spanQueue.length > 0) {
						this.spanQueue.shift();
					}
					this.droppedCount += 1;
				}
			}
		}
	}

	private buildStatus(): OtlpSinkStatus {
		return {
			enabled: this.config?.enabled ?? false,
			validEndpoint: this.validatedBaseUrl !== null,
			endpointError: this.endpointError,
			queuedLogs: this.logQueue.length,
			queuedSpans: this.spanQueue.length,
			droppedCount: this.droppedCount,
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
