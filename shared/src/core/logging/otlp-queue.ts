import { z } from "zod";

import type { KVBackend } from "../storage/kv-backend";
import { LocalKV } from "../storage/local-kv";
import type { FlushScheduler } from "./file-sink";
import { encodeOtlpLogsPayload, encodeOtlpTracesPayload, type OtlpResourceIdentity } from "./otlp";
import { DEFAULT_OTLP_PERSIST_DELAY_MS, type OtlpEndpointPath, type OtlpPayload } from "./otlp-contracts";
import { defaultOtlpSchedule, isPersistedLogEntry, isPersistedSpanRecord } from "./otlp-utils";
import type { LogEntry, SpanRecord } from "./types";

const QUEUE_SCOPE_PREFIX = "otlp-queue";
const MAX_PERSIST_RETRIES = 4;

const PersistedQueueSchema = z.object({
	logs: z.array(z.unknown()).catch([]),
	spans: z.array(z.unknown()).catch([]),
});

export interface OtlpQueuedBatch {
	readonly count: number;
	readonly path: OtlpEndpointPath;
	buildPayload: (identity: OtlpResourceIdentity) => OtlpPayload;
	/** Finalizes the batch after transport completes (`dropped` increments droppedCount). */
	ack: (dropped: boolean) => void;
}

export interface OtlpQueueOptions {
	namespace: string;
	vaultScope: string;
	maxQueueSize: number;
	backend?: KVBackend;
	schedule?: FlushScheduler;
	persistDelayMs?: number;
	onPersisted?: () => void;
}

/**
 * Bounded, device-local `LocalKV`-backed queue storing unsent logs and spans.
 * Coalesces burst writes via a short debounce timer, drops `debug` logs before warnings
 * or spans when full, and removes answered records strictly on acknowledgment.
 */
export class OtlpQueue {
	private readonly kv: LocalKV<z.infer<typeof PersistedQueueSchema>>;
	private readonly queueScope: string;
	private readonly maxQueueSize: number;
	private readonly schedule: FlushScheduler;
	private readonly persistDelayMs: number;
	private readonly onPersisted: (() => void) | undefined;

	private logQueue: LogEntry[] = [];
	private spanQueue: SpanRecord[] = [];
	private dropped = 0;
	private cancelPersistTimer: (() => void) | null = null;

	constructor(options: OtlpQueueOptions) {
		this.maxQueueSize = Math.max(1, options.maxQueueSize);
		this.queueScope = `${QUEUE_SCOPE_PREFIX}:${options.vaultScope || "default"}`;
		this.schedule = options.schedule ?? defaultOtlpSchedule;
		this.persistDelayMs = Math.max(1, options.persistDelayMs ?? DEFAULT_OTLP_PERSIST_DELAY_MS);
		this.onPersisted = options.onPersisted;
		this.kv = new LocalKV({
			namespace: options.namespace,
			schema: PersistedQueueSchema,
			...(options.backend ? { backend: options.backend } : {}),
		});
		this.hydrate();
	}

	get queuedLogs(): number {
		return this.logQueue.length;
	}

	get queuedSpans(): number {
		return this.spanQueue.length;
	}

	get droppedCount(): number {
		return this.dropped;
	}

	get pendingCount(): number {
		return this.logQueue.length + this.spanQueue.length;
	}

	enqueueLog(entry: LogEntry): void {
		this.logQueue.push(entry);
		this.enforceCap();
		this.schedulePersist();
	}

	enqueueSpan(span: SpanRecord): void {
		this.spanQueue.push(span);
		this.enforceCap();
		this.schedulePersist();
	}

	/** Synchronously flushes any scheduled queue persistence before drain or dispose. */
	flushPendingPersist(): void {
		if (this.cancelPersistTimer !== null) {
			this.persistNow();
		}
	}

	clearPersistTimer(): void {
		this.cancelPersistTimer?.();
		this.cancelPersistTimer = null;
	}

	/** Returns the next pending log or span batch up to `batchSize`, or `null` when empty. */
	nextBatch(batchSize: number): OtlpQueuedBatch | null {
		if (this.logQueue.length > 0) {
			return this.takeBatch(this.logQueue, batchSize, "/v1/logs", encodeOtlpLogsPayload);
		}
		if (this.spanQueue.length > 0) {
			return this.takeBatch(this.spanQueue, batchSize, "/v1/traces", encodeOtlpTracesPayload);
		}
		return null;
	}

	private takeBatch<T>(
		queue: T[],
		batchSize: number,
		path: OtlpEndpointPath,
		encode: (items: readonly T[], identity: OtlpResourceIdentity) => OtlpPayload
	): OtlpQueuedBatch {
		const batch = queue.slice(0, batchSize);
		return {
			count: batch.length,
			path,
			buildPayload: (identity) => encode(batch, identity),
			ack: (dropped) => {
				// Evictions during an in-flight request may have shifted older items off the head.
				const answered = new Set(batch);
				let head = queue.at(0);
				while (head !== undefined && answered.has(head)) {
					queue.shift();
					head = queue.at(0);
				}
				if (dropped) this.dropped += batch.length;
				this.persistNow();
			},
		};
	}

	private schedulePersist(): void {
		this.cancelPersistTimer ??= this.schedule(() => {
			this.persistNow();
			this.onPersisted?.();
		}, this.persistDelayMs);
	}

	private hydrate(): void {
		const stored = this.kv.get(this.queueScope);
		if (!stored) return;
		this.logQueue = stored.logs.filter(isPersistedLogEntry);
		this.spanQueue = stored.spans.filter(isPersistedSpanRecord);
		this.dropped += stored.logs.length + stored.spans.length - this.pendingCount;
		this.enforceCap();
	}

	private enforceCap(): void {
		while (this.pendingCount > this.maxQueueSize) {
			this.dropLeastUseful();
		}
	}

	/** Debug records go first so a burst never costs a warning; then whatever is oldest. */
	private dropLeastUseful(): void {
		const oldestDebug = this.logQueue.findIndex((entry) => entry.level === "debug");
		if (oldestDebug !== -1) {
			this.logQueue.splice(oldestDebug, 1);
			this.dropped += 1;
			return;
		}
		const headLog = this.logQueue.at(0);
		const headSpan = this.spanQueue.at(0);
		if (headLog && (!headSpan || headLog.ts <= headSpan.startTs)) {
			this.logQueue.shift();
			this.dropped += 1;
			return;
		}
		if (headSpan) {
			this.spanQueue.shift();
			this.dropped += 1;
		}
	}

	private persistNow(): void {
		this.clearPersistTimer();
		for (let attempt = 0; attempt < MAX_PERSIST_RETRIES; attempt++) {
			if (this.pendingCount === 0) {
				this.kv.delete(this.queueScope);
				return;
			}
			if (this.kv.set(this.queueScope, { logs: this.logQueue, spans: this.spanQueue })) return;
			// Storage quota exhausted — evict oldest half before retrying.
			const half = Math.max(1, Math.floor(this.pendingCount / 2));
			for (let i = 0; i < half && this.pendingCount > 0; i++) {
				this.dropLeastUseful();
			}
		}
	}
}
