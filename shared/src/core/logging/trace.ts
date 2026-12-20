import { describeError } from "../../utils/errors";
import { redactText, scrubSecrets } from "./redact";
import type { LogLevel, SpanEvent, SpanKind, SpanRecord, SpanStatusCode, TraceContext } from "./types";

export interface ScopedLogger {
	debug(message: string, data?: unknown): void;
	info(message: string, data?: unknown): void;
	warn(message: string, data?: unknown): void;
	error(message: string, data?: unknown): void;
	log(level: LogLevel, message: string, data?: unknown): void;
}

export interface StartSpanOptions {
	kind?: SpanKind;
	attributes?: Readonly<Record<string, unknown>>;
	/** Explicit parent context; falls back to the service's active synchronous span when omitted. */
	parent?: TraceContext;
}

export interface SpanHandle extends ScopedLogger {
	readonly traceId: string;
	readonly spanId: string;
	readonly parentSpanId?: string;
	readonly scope: string;
	readonly name: string;
	readonly context: TraceContext;
	readonly isEnded: boolean;
	setAttribute(key: string, value: unknown): this;
	setAttributes(attributes: Readonly<Record<string, unknown>>): this;
	addEvent(name: string, attributes?: Readonly<Record<string, unknown>>): this;
	recordException(error: unknown): this;
	setStatus(code: SpanStatusCode, message?: string): this;
	end(endTs?: number): void;
	startChild(name: string, options?: Omit<StartSpanOptions, "parent"> & { scope?: string }): SpanHandle;
	withChild<T>(
		name: string,
		fn: (child: SpanHandle) => T,
		options?: Omit<StartSpanOptions, "parent"> & { scope?: string }
	): T;
	run<T>(fn: () => T): T;
	logger(scope?: string): ScopedLogger;
}

export interface SpanHost {
	now(): number;
	mintTraceId(): string;
	mintSpanId(): string;
	currentContext(): TraceContext | undefined;
	runWithContext<T>(context: TraceContext, fn: () => T): T;
	logWithContext(level: LogLevel, scope: string, message: string, data: unknown, context: TraceContext): void;
	emitSpan(span: SpanRecord): void;
}

export function defaultMintTraceId(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

export function defaultMintSpanId(): string {
	return crypto.randomUUID().replaceAll("-", "").slice(0, 16);
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
	return (
		(typeof value === "object" || typeof value === "function") &&
		value !== null &&
		"then" in value &&
		typeof (value as PromiseLike<T>).then === "function"
	);
}

class ActiveSpan implements SpanHandle {
	readonly traceId: string;
	readonly spanId: string;
	readonly parentSpanId?: string;
	readonly scope: string;
	readonly name: string;
	readonly context: TraceContext;

	private readonly host: SpanHost;
	private readonly kind: SpanKind;
	private readonly startTs: number;
	private readonly attributes: Record<string, unknown> = {};
	private readonly events: SpanEvent[] = [];
	private statusCode: SpanStatusCode = "unset";
	private statusMessage: string | undefined;
	private ended = false;

	constructor(host: SpanHost, scope: string, name: string, options: StartSpanOptions = {}) {
		this.host = host;
		this.scope = scope;
		this.name = name;
		this.kind = options.kind ?? "internal";
		this.startTs = host.now();

		const parent = options.parent ?? host.currentContext();
		this.traceId = parent?.traceId ?? host.mintTraceId();
		this.spanId = host.mintSpanId();
		if (parent?.spanId !== undefined) {
			this.parentSpanId = parent.spanId;
		}
		this.context = { traceId: this.traceId, spanId: this.spanId };

		if (options.attributes) this.setAttributes(options.attributes);
	}

	get isEnded(): boolean {
		return this.ended;
	}

	setAttribute(key: string, value: unknown): this {
		if (this.ended || value === undefined) return this;
		this.attributes[key] = scrubSecrets(value);
		return this;
	}

	setAttributes(attributes: Readonly<Record<string, unknown>>): this {
		if (this.ended) return this;
		for (const [key, value] of Object.entries(attributes)) {
			this.setAttribute(key, value);
		}
		return this;
	}

	addEvent(name: string, attributes?: Readonly<Record<string, unknown>>): this {
		if (this.ended) return this;
		const event: SpanEvent = {
			ts: this.host.now(),
			name: redactText(name, { fullDetail: true }),
			...(attributes === undefined ? {} : { attributes: scrubSecrets(attributes) }),
		};
		this.events.push(event);
		return this;
	}

	recordException(error: unknown): this {
		if (this.ended) return this;
		const message = redactText(describeError(error), { fullDetail: true });
		const type = error instanceof Error ? error.name : typeof error;
		const stack = error instanceof Error && error.stack ? redactText(error.stack, { fullDetail: true }) : undefined;
		this.addEvent("exception", {
			"exception.type": type,
			"exception.message": message,
			...(stack === undefined ? {} : { "exception.stacktrace": stack }),
		});
		if (this.statusCode !== "error") {
			this.setStatus("error", message);
		}
		return this;
	}

	setStatus(code: SpanStatusCode, message?: string): this {
		if (this.ended) return this;
		this.statusCode = code;
		this.statusMessage = message === undefined ? undefined : redactText(message, { fullDetail: true });
		return this;
	}

	end(endTs?: number): void {
		if (this.ended) return;
		this.ended = true;
		const resolvedEnd = endTs ?? this.host.now();
		const finalCode: SpanStatusCode = this.statusCode === "unset" ? "ok" : this.statusCode;
		const record: SpanRecord = {
			traceId: this.traceId,
			spanId: this.spanId,
			...(this.parentSpanId === undefined ? {} : { parentSpanId: this.parentSpanId }),
			scope: this.scope,
			name: this.name,
			kind: this.kind,
			startTs: this.startTs,
			endTs: Math.max(this.startTs, resolvedEnd),
			...(Object.keys(this.attributes).length > 0 ? { attributes: { ...this.attributes } } : {}),
			...(this.events.length > 0 ? { events: [...this.events] } : {}),
			status: {
				code: finalCode,
				...(this.statusMessage === undefined ? {} : { message: this.statusMessage }),
			},
		};
		this.host.emitSpan(record);
	}

	startChild(name: string, options: Omit<StartSpanOptions, "parent"> & { scope?: string } = {}): SpanHandle {
		const { scope = this.scope, ...rest } = options;
		return startSpanOnHost(this.host, scope, name, { ...rest, parent: this.context });
	}

	withChild<T>(
		name: string,
		fn: (child: SpanHandle) => T,
		options: Omit<StartSpanOptions, "parent"> & { scope?: string } = {}
	): T {
		const child = this.startChild(name, options);
		return executeWithSpan(this.host, child, fn);
	}

	run<T>(fn: () => T): T {
		return this.host.runWithContext(this.context, fn);
	}

	logger(scope = this.scope): ScopedLogger {
		return {
			debug: (message, data) => this.logWithScope(scope, "debug", message, data),
			info: (message, data) => this.logWithScope(scope, "info", message, data),
			warn: (message, data) => this.logWithScope(scope, "warn", message, data),
			error: (message, data) => this.logWithScope(scope, "error", message, data),
			log: (level, message, data) => this.logWithScope(scope, level, message, data),
		};
	}

	debug(message: string, data?: unknown): void {
		this.log("debug", message, data);
	}

	info(message: string, data?: unknown): void {
		this.log("info", message, data);
	}

	warn(message: string, data?: unknown): void {
		this.log("warn", message, data);
	}

	error(message: string, data?: unknown): void {
		this.log("error", message, data);
	}

	log(level: LogLevel, message: string, data?: unknown): void {
		this.logWithScope(this.scope, level, message, data);
	}

	private logWithScope(scope: string, level: LogLevel, message: string, data?: unknown): void {
		this.host.logWithContext(level, scope, message, data, this.context);
	}
}

export function startSpanOnHost(host: SpanHost, scope: string, name: string, options?: StartSpanOptions): SpanHandle {
	return new ActiveSpan(host, scope, name, options);
}

export function executeWithSpan<T>(host: SpanHost, span: SpanHandle, fn: (span: SpanHandle) => T): T {
	let result: T;
	try {
		result = host.runWithContext(span.context, () => fn(span));
	} catch (error) {
		span.recordException(error);
		span.end();
		throw error;
	}

	if (isPromiseLike<unknown>(result)) {
		return Promise.resolve(result).then(
			(resolved) => {
				span.end();
				return resolved;
			},
			(error: unknown) => {
				span.recordException(error);
				span.end();
				throw error;
			}
		) as unknown as T;
	}

	span.end();
	return result;
}

const NOOP_LOGGER: ScopedLogger = {
	debug: () => {},
	info: () => {},
	warn: () => {},
	error: () => {},
	log: () => {},
};

/** Safe fallback returned when `PluginLog` has no bound `LogService` (e.g. unit tests). */
export const NOOP_SPAN: SpanHandle = {
	traceId: "",
	spanId: "",
	scope: "",
	name: "",
	context: { traceId: "", spanId: "" },
	isEnded: true,
	setAttribute() {
		return this;
	},
	setAttributes() {
		return this;
	},
	addEvent() {
		return this;
	},
	recordException() {
		return this;
	},
	setStatus() {
		return this;
	},
	end() {},
	startChild() {
		return NOOP_SPAN;
	},
	withChild(_name, fn) {
		return fn(NOOP_SPAN);
	},
	run(fn) {
		return fn();
	},
	logger() {
		return NOOP_LOGGER;
	},
	debug() {},
	info() {},
	warn() {},
	error() {},
	log() {},
};
