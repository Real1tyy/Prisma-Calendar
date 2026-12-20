import type { LogEntry, LogLevel, SpanEvent, SpanKind, SpanRecord, SpanStatusCode } from "./types";

/**
 * The OpenTelemetry severity number at the bottom of each level's range
 * (DEBUG 5–8, INFO 9–12, WARN 13–16, ERROR 17–20), so a record lines up with
 * any OTLP backend's level buckets.
 */
export const OTLP_SEVERITY_NUMBER: Record<LogLevel, number> = {
	debug: 5,
	info: 9,
	warn: 13,
	error: 17,
};

/** OTLP `Span.SpanKind` enum encoded as integers per the OTLP/HTTP JSON spec. */
export const OTLP_SPAN_KIND: Record<SpanKind, number> = {
	internal: 1,
	client: 3,
};

/** OTLP `Status.StatusCode` enum encoded as integers per the OTLP/HTTP JSON spec. */
export const OTLP_STATUS_CODE: Record<SpanStatusCode, number> = {
	unset: 0,
	ok: 1,
	error: 2,
};

export type OtlpSeverityText = "DEBUG" | "INFO" | "WARN" | "ERROR";

export interface OtlpLogRecord {
	/** Epoch milliseconds. */
	timestamp: number;
	severityText: OtlpSeverityText;
	severityNumber: number;
	body: string;
	attributes: Readonly<Record<string, unknown>>;
	instrumentationScope: { name: string };
	traceId?: string;
	spanId?: string;
}

export interface OtlpResourceIdentity {
	pluginId: string;
	pluginVersion: string;
	buildCommit?: string;
	environment: string;
	deviceId: string;
	deviceName: string;
	platform: string;
	obsidianVersion: string;
}

export type OtlpAnyValue =
	| { stringValue: string }
	| { boolValue: boolean }
	| { intValue: string }
	| { doubleValue: number }
	| { arrayValue: { values: OtlpAnyValue[] } }
	| { kvlistValue: { values: OtlpKeyValue[] } };

export interface OtlpKeyValue {
	key: string;
	value: OtlpAnyValue;
}

export interface OtlpWireLogRecord {
	timeUnixNano: string;
	observedTimeUnixNano: string;
	severityNumber: number;
	severityText: OtlpSeverityText;
	body: { stringValue: string };
	attributes: OtlpKeyValue[];
	traceId?: string;
	spanId?: string;
}

export interface OtlpLogsPayload {
	resourceLogs: [
		{
			resource: { attributes: OtlpKeyValue[] };
			scopeLogs: Array<{
				scope: { name: string };
				logRecords: OtlpWireLogRecord[];
			}>;
		},
	];
}

export interface OtlpWireSpanEvent {
	timeUnixNano: string;
	name: string;
	attributes: OtlpKeyValue[];
}

export interface OtlpWireSpan {
	traceId: string;
	spanId: string;
	parentSpanId?: string;
	name: string;
	kind: number;
	startTimeUnixNano: string;
	endTimeUnixNano: string;
	attributes: OtlpKeyValue[];
	events?: OtlpWireSpanEvent[];
	status: {
		code: number;
		message?: string;
	};
}

export interface OtlpTracesPayload {
	resourceSpans: [
		{
			resource: { attributes: OtlpKeyValue[] };
			scopeSpans: Array<{
				scope: { name: string };
				spans: OtlpWireSpan[];
			}>;
		},
	];
}

const NS_PER_MS = 1_000_000n;
const INT64_MIN = -(1n << 63n);
const INT64_MAX = (1n << 63n) - 1n;

/**
 * Converts epoch milliseconds to a 64-bit unsigned nanosecond decimal string
 * using BigInt so timestamps never lose precision past `Number.MAX_SAFE_INTEGER`.
 */
export function msToUnixNanoString(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0";
	const wholeMs = Math.trunc(ms);
	const subMsNs = Math.round((ms - wholeMs) * 1_000_000);
	const total = BigInt(wholeMs) * NS_PER_MS + BigInt(subMsNs);
	return total > 0n ? total.toString() : "0";
}

function toAttributes(data: unknown): Readonly<Record<string, unknown>> {
	if (data === undefined) return {};
	if (typeof data === "object" && data !== null && !Array.isArray(data) && !(data instanceof Error)) {
		return data as Record<string, unknown>;
	}
	// OTLP attributes are a key–value map; a scalar, array or Error payload gets a key of its own.
	return { value: data };
}

/** The single place a `LogEntry` becomes an OTLP-shaped record. */
export function toOtlpLogRecord(entry: LogEntry): OtlpLogRecord {
	return {
		timestamp: entry.ts,
		severityText: entry.level.toUpperCase() as OtlpSeverityText,
		severityNumber: OTLP_SEVERITY_NUMBER[entry.level],
		body: entry.message,
		attributes: toAttributes(entry.data),
		instrumentationScope: { name: entry.scope },
		...(entry.traceId ? { traceId: entry.traceId } : {}),
		...(entry.spanId ? { spanId: entry.spanId } : {}),
	};
}

function toOtlpAnyValueInternal(value: unknown, seen: WeakSet<object>): OtlpAnyValue {
	if (typeof value === "string") return { stringValue: value };
	if (typeof value === "boolean") return { boolValue: value };
	if (typeof value === "bigint") {
		return value >= INT64_MIN && value <= INT64_MAX
			? { intValue: value.toString() }
			: { stringValue: value.toString() };
	}
	if (typeof value === "number") {
		if (!Number.isFinite(value)) return { stringValue: String(value) };
		if (Number.isInteger(value) && Number.isSafeInteger(value)) return { intValue: String(value) };
		return { doubleValue: value };
	}
	if (typeof value === "symbol") return { stringValue: value.toString() };
	if (typeof value === "function") return { stringValue: `[function ${value.name || "anonymous"}]` };
	if (value instanceof Date) {
		return { stringValue: Number.isNaN(value.getTime()) ? "[invalid date]" : value.toISOString() };
	}
	if (typeof value === "object" && value !== null) {
		if (seen.has(value)) return { stringValue: "[circular]" };
		seen.add(value);
		try {
			if (Array.isArray(value)) {
				return {
					arrayValue: {
						values: value
							.filter((item) => item !== undefined && item !== null)
							.map((item) => toOtlpAnyValueInternal(item, seen)),
					},
				};
			}
			if (value instanceof Error) {
				const errRecord: Record<string, unknown> = {
					name: value.name,
					message: value.message,
					...(value.stack === undefined ? {} : { stack: value.stack }),
				};
				return { kvlistValue: { values: recordToKeyValues(errRecord, seen) } };
			}
			return { kvlistValue: { values: recordToKeyValues(value as Record<string, unknown>, seen) } };
		} finally {
			seen.delete(value);
		}
	}
	return { stringValue: "" };
}

function recordToKeyValues(record: Readonly<Record<string, unknown>>, seen: WeakSet<object>): OtlpKeyValue[] {
	const out: OtlpKeyValue[] = [];
	for (const [key, value] of Object.entries(record)) {
		if (value === undefined || value === null) continue;
		out.push({ key, value: toOtlpAnyValueInternal(value, seen) });
	}
	return out;
}

export function toOtlpAttributes(record: Readonly<Record<string, unknown>> | undefined): OtlpKeyValue[] {
	if (!record) return [];
	return recordToKeyValues(record, new WeakSet());
}

export function buildOtlpResourceAttributes(identity: OtlpResourceIdentity): OtlpKeyValue[] {
	const attributes: Record<string, string> = {
		"service.name": identity.pluginId,
		"service.version": identity.pluginVersion,
		"service.instance.id": identity.deviceId,
		"device.name": identity.deviceName,
		"os.type": identity.platform,
		"obsidian.version": identity.obsidianVersion,
	};
	if (identity.environment.trim()) {
		attributes["deployment.environment.name"] = identity.environment.trim();
	}
	if (identity.buildCommit?.trim()) {
		attributes["vcs.ref.head.revision"] = identity.buildCommit.trim();
	}
	return toOtlpAttributes(attributes);
}

function groupByScope<T extends { scope: string }>(items: readonly T[]): Array<[string, T[]]> {
	const grouped = new Map<string, T[]>();
	for (const item of items) {
		const bucket = grouped.get(item.scope);
		if (bucket) {
			bucket.push(item);
		} else {
			grouped.set(item.scope, [item]);
		}
	}
	return Array.from(grouped.entries());
}

export function encodeOtlpLogsPayload(entries: readonly LogEntry[], identity: OtlpResourceIdentity): OtlpLogsPayload {
	const scopeLogs = groupByScope(entries).map(([scopeName, bucket]) => ({
		scope: { name: scopeName },
		logRecords: bucket.map((entry): OtlpWireLogRecord => {
			const mapped = toOtlpLogRecord(entry);
			const nano = msToUnixNanoString(mapped.timestamp);
			return {
				timeUnixNano: nano,
				observedTimeUnixNano: nano,
				severityNumber: mapped.severityNumber,
				severityText: mapped.severityText,
				body: { stringValue: mapped.body },
				attributes: toOtlpAttributes(mapped.attributes),
				...(mapped.traceId ? { traceId: mapped.traceId.toLowerCase() } : {}),
				...(mapped.spanId ? { spanId: mapped.spanId.toLowerCase() } : {}),
			};
		}),
	}));

	return {
		resourceLogs: [
			{
				resource: { attributes: buildOtlpResourceAttributes(identity) },
				scopeLogs,
			},
		],
	};
}

function encodeSpanEvent(event: SpanEvent): OtlpWireSpanEvent {
	return {
		timeUnixNano: msToUnixNanoString(event.ts),
		name: event.name,
		attributes: toOtlpAttributes(event.attributes),
	};
}

export function encodeOtlpTracesPayload(
	spans: readonly SpanRecord[],
	identity: OtlpResourceIdentity
): OtlpTracesPayload {
	const scopeSpans = groupByScope(spans).map(([scopeName, bucket]) => ({
		scope: { name: scopeName },
		spans: bucket.map(
			(span): OtlpWireSpan => ({
				traceId: span.traceId.toLowerCase(),
				spanId: span.spanId.toLowerCase(),
				...(span.parentSpanId ? { parentSpanId: span.parentSpanId.toLowerCase() } : {}),
				name: span.name,
				kind: OTLP_SPAN_KIND[span.kind],
				startTimeUnixNano: msToUnixNanoString(span.startTs),
				endTimeUnixNano: msToUnixNanoString(span.endTs),
				attributes: toOtlpAttributes(span.attributes),
				...(span.events && span.events.length > 0 ? { events: span.events.map(encodeSpanEvent) } : {}),
				status: {
					code: OTLP_STATUS_CODE[span.status.code],
					...(span.status.message !== undefined ? { message: span.status.message } : {}),
				},
			})
		),
	}));

	return {
		resourceSpans: [
			{
				resource: { attributes: buildOtlpResourceAttributes(identity) },
				scopeSpans,
			},
		],
	};
}
