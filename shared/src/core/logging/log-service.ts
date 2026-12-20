import { Subject, type Observable } from "rxjs";

import { MemorySink } from "./memory-sink";
import { redactText, scrubSecrets } from "./redact";
import {
	defaultMintSpanId,
	defaultMintTraceId,
	executeWithSpan,
	startSpanOnHost,
	type SpanHandle,
	type SpanHost,
	type StartSpanOptions,
} from "./trace";
import type { LogChange, LogEntry, LogFilter, LogLevel, LogSink, SpanRecord, TraceContext, TraceSink } from "./types";

export interface LogServiceOptions {
	/**
	 * Required, not defaulted: keeping `Date.now()` out of this module is what
	 * makes the buffer deterministic under test. Plugins pass `() => Date.now()`
	 * at their boundary.
	 */
	now: () => number;
	/** Capacity of the info-and-above tier. */
	capacity?: number;
	/** Capacity of the debug tier. */
	debugCapacity?: number;
	/** Injected under test for deterministic 32-hex trace IDs. */
	mintTraceId?: () => string;
	/** Injected under test for deterministic 16-hex span IDs. */
	mintSpanId?: () => string;
}

/**
 * Leveled, structured log service — one instance per plugin.
 *
 * The write side is the whole codebase (`log.warn("indexer", …)` in place of
 * `console.warn`); the read side is the logs viewer, Doctor, and debug export,
 * all served from the always-present `MemorySink`. Every entry, `debug`
 * included, is kept in memory and fanned out to the registered sinks (console
 * mirror, file); each sink applies its own level. There is no service-wide
 * threshold: the detail that explains a problem must already be in memory when
 * the problem happens
 * ([[decision-debug-logs-are-always-retained-in-memory-and-hidden-by-default]]).
 */
export class LogService {
	readonly memory: MemorySink;
	private readonly sinks: LogSink[] = [];
	private readonly traceSinks: TraceSink[] = [];
	private readonly activeContexts: TraceContext[] = [];
	private readonly now: () => number;
	private readonly mintTraceIdFn: () => string;
	private readonly mintSpanIdFn: () => string;
	private readonly changes = new Subject<LogChange>();
	private readonly spanHost: SpanHost;
	private seq = 0;

	/** Emits per append and per `clear`, so consumers update without polling. */
	readonly changes$: Observable<LogChange> = this.changes.asObservable();

	constructor(options: LogServiceOptions) {
		this.now = options.now;
		this.mintTraceIdFn = options.mintTraceId ?? defaultMintTraceId;
		this.mintSpanIdFn = options.mintSpanId ?? defaultMintSpanId;
		this.memory = new MemorySink({ capacity: options.capacity, debugCapacity: options.debugCapacity });
		this.spanHost = {
			now: () => this.now(),
			mintTraceId: () => this.mintTraceIdFn(),
			mintSpanId: () => this.mintSpanIdFn(),
			currentContext: () => this.activeContexts[this.activeContexts.length - 1],
			runWithContext: (context, fn) => {
				this.activeContexts.push(context);
				try {
					return fn();
				} finally {
					this.activeContexts.pop();
				}
			},
			logWithContext: (level, scope, message, data, context) => {
				this.log(level, scope, message, data, context);
			},
			emitSpan: (span) => {
				this.emitSpan(span);
			},
		};
	}

	get capacity(): number {
		return this.memory.capacity;
	}

	get debugCapacity(): number {
		return this.memory.debugCapacity;
	}

	get size(): number {
		return this.memory.size;
	}

	/** Register a sink; returns its unregister. Registering the same sink twice is a no-op. */
	addSink(sink: LogSink): () => void {
		if (!this.sinks.includes(sink)) this.sinks.push(sink);
		return () => this.removeSink(sink);
	}

	removeSink(sink: LogSink): void {
		const index = this.sinks.indexOf(sink);
		if (index !== -1) this.sinks.splice(index, 1);
	}

	get sinkCount(): number {
		return this.sinks.length;
	}

	/** Register a trace sink; returns its unregister. Registering the same sink twice is a no-op. */
	addTraceSink(sink: TraceSink): () => void {
		if (!this.traceSinks.includes(sink)) this.traceSinks.push(sink);
		return () => this.removeTraceSink(sink);
	}

	removeTraceSink(sink: TraceSink): void {
		const index = this.traceSinks.indexOf(sink);
		if (index !== -1) this.traceSinks.splice(index, 1);
	}

	get traceSinkCount(): number {
		return this.traceSinks.length;
	}

	startSpan(scope: string, name: string, options?: StartSpanOptions): SpanHandle {
		return startSpanOnHost(this.spanHost, scope, name, options);
	}

	withSpan<T>(scope: string, name: string, fn: (span: SpanHandle) => T, options?: StartSpanOptions): T {
		const span = this.startSpan(scope, name, options);
		return executeWithSpan(this.spanHost, span, fn);
	}

	debug(scope: string, message: string, data?: unknown): void {
		this.log("debug", scope, message, data);
	}

	info(scope: string, message: string, data?: unknown): void {
		this.log("info", scope, message, data);
	}

	warn(scope: string, message: string, data?: unknown): void {
		this.log("warn", scope, message, data);
	}

	error(scope: string, message: string, data?: unknown): void {
		this.log("error", scope, message, data);
	}

	log(level: LogLevel, scope: string, message: string, data?: unknown, traceContext?: TraceContext): void {
		try {
			const context = traceContext ?? this.activeContexts[this.activeContexts.length - 1];
			const entry: LogEntry = {
				seq: this.seq++,
				ts: this.now(),
				level,
				scope,
				message: redactText(message, { fullDetail: true }),
				// Never let a credential into the buffer — see [[decision-observability-privacy-posture]].
				...(data === undefined ? {} : { data: scrubSecrets(data) }),
				...(context && context.traceId ? { traceId: context.traceId, spanId: context.spanId } : {}),
			};
			this.memory.write(entry);
			for (const sink of this.sinks) {
				try {
					sink.write(entry);
				} catch {
					// One broken sink must not starve the others, and there is no
					// safe place to report it from inside the write path.
				}
			}
			this.changes.next({ type: "append", entry });
		} catch {
			// A logging failure must never break the feature being logged, and the
			// only place left to report it would be the buffer we just failed to
			// write to. Losing the entry is the lesser harm.
		}
	}

	private emitSpan(span: SpanRecord): void {
		for (const sink of this.traceSinks) {
			try {
				sink.writeSpan(span);
			} catch {
				// Telemetry sinks must never throw back into instrumented plugin code.
			}
		}
	}

	/** Full buffer, oldest-first. A fresh array each call — later appends can't mutate it. */
	snapshot(): LogEntry[] {
		return this.memory.snapshot();
	}

	entries(filter?: LogFilter): LogEntry[] {
		return this.memory.entries(filter);
	}

	clear(): void {
		this.memory.clear();
		this.changes.next({ type: "clear" });
	}

	/** Complete the change stream on plugin unload so subscribers tear down. */
	destroy(): void {
		this.sinks.length = 0;
		this.traceSinks.length = 0;
		this.activeContexts.length = 0;
		this.changes.complete();
	}
}
