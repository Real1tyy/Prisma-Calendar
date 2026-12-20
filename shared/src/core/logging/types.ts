export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

/** Ascending severity. Threshold gating and `minLevel` filtering compare these ordinals. */
export const LOG_LEVEL_SEVERITY: Record<LogLevel, number> = {
	debug: 0,
	info: 1,
	warn: 2,
	error: 3,
};

export function isAtLeast(level: LogLevel, threshold: LogLevel): boolean {
	return LOG_LEVEL_SEVERITY[level] >= LOG_LEVEL_SEVERITY[threshold];
}

export interface TraceContext {
	readonly traceId: string;
	readonly spanId: string;
}

export interface LogEntry {
	/** Monotonic per service instance — survives eviction, so it is a stable row key. */
	readonly seq: number;
	readonly ts: number;
	readonly level: LogLevel;
	readonly scope: string;
	readonly message: string;
	readonly data?: unknown;
	readonly traceId?: string;
	readonly spanId?: string;
}

export interface SpanEvent {
	readonly ts: number;
	readonly name: string;
	readonly attributes?: Readonly<Record<string, unknown>>;
}

export type SpanKind = "internal" | "client";
export type SpanStatusCode = "unset" | "ok" | "error";

export interface SpanRecord {
	readonly traceId: string;
	readonly spanId: string;
	readonly parentSpanId?: string;
	readonly scope: string;
	readonly name: string;
	readonly kind: SpanKind;
	readonly startTs: number;
	readonly endTs: number;
	readonly attributes?: Readonly<Record<string, unknown>>;
	readonly events?: readonly SpanEvent[];
	readonly status: {
		readonly code: SpanStatusCode;
		readonly message?: string;
	};
}

export interface TraceSink {
	writeSpan(span: SpanRecord): void;
	/** Push any buffered spans to their destination. */
	flush?(): Promise<void>;
	/** Flush and release resources; the sink receives no spans afterwards. */
	dispose?(): Promise<void> | void;
}

/**
 * Every provided field must match (AND). `level` and `minLevel` answer the two
 * different questions consumers ask: a viewer's level chips are a set membership
 * test, while "everything from warn up" is an ordinal comparison.
 */
export interface LogFilter {
	level?: LogLevel | readonly LogLevel[];
	minLevel?: LogLevel;
	scope?: string | readonly string[];
	/** Case-insensitive substring over the message, the scope and the serialized `data`. */
	query?: string;
	/** Inclusive `ts` bounds. */
	since?: number;
	until?: number;
}

export type LogChange = { readonly type: "append"; readonly entry: LogEntry } | { readonly type: "clear" };

/**
 * A destination `LogService` fans retained entries out to. The service's own
 * threshold runs first; a sink applies any further gating of its own (the
 * console sink mirrors only warn+ by default). `write` must never throw into
 * the caller — the service guards it, but a sink that throws is a bug.
 * See [[spec-logging-config-sinks-and-instrumentation]].
 */
export interface LogSink {
	write(entry: LogEntry): void;
	/** Push any buffered output to its destination. */
	flush?(): Promise<void>;
	/** Flush and release resources; the sink receives no writes afterwards. */
	dispose?(): Promise<void> | void;
}
