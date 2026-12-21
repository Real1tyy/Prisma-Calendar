import type { FlushScheduler } from "./file-sink";
import { encodeOtlpLogsPayload, encodeOtlpTracesPayload, type OtlpResourceIdentity } from "./otlp";
import {
	OTLP_INTERNAL_SCOPE,
	type OtlpEndpointPath,
	type OtlpPayload,
	type OtlpRuntimeConfig,
	type OtlpStaticIdentity,
} from "./otlp-contracts";
import type { OtlpIncludeMode } from "./settings";
import { LOG_LEVELS, type LogEntry, type SpanRecord } from "./types";

/** Default browser/Electron flush timer backed by `window.setTimeout`. */
export const defaultOtlpSchedule: FlushScheduler = (callback, delayMs) => {
	const handle = window.setTimeout(callback, delayMs);
	return () => window.clearTimeout(handle);
};

/** Reads a SecretStorage entry defensively so throws or missing keys yield `""`. */
export function resolveOtlpSecret(getSecret: (secretName: string) => string, secretName: string): string {
	const trimmed = secretName.trim();
	if (!trimmed) return "";
	try {
		return getSecret(trimmed) || "";
	} catch {
		return "";
	}
}

/** Strips any secret substring (>= 4 chars) before exposing HTTP/transport error text. */
export function sanitizeOtlpErrorText(text: string, secret: string): string {
	const trimmed = secret.trim();
	if (trimmed.length >= 4 && text.includes(trimmed)) {
		return text.replaceAll(trimmed, "[redacted]");
	}
	return text;
}

/** Parses numeric `Retry-After` seconds from HTTP headers into milliseconds. */
export function parseRetryAfterMs(headers: Record<string, string> | undefined): number | null {
	if (!headers) return null;
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() !== "retry-after") continue;
		const seconds = Number(value.trim());
		if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
	}
	return null;
}

/** Computes capped exponential backoff honoring a server `Retry-After` floor when provided. */
export function computeBackoffDelayMs(
	consecutiveFailures: number,
	retryBaseMs: number,
	retryMaxMs: number,
	retryAfterMs: number | null
): number {
	const expDelay = Math.min(retryMaxMs, retryBaseMs * 2 ** Math.max(0, consecutiveFailures - 1));
	if (retryAfterMs === null) return expDelay;
	return Math.min(retryMaxMs, Math.max(expDelay, retryAfterMs));
}

/** Runtime guard for persisted `LogEntry` items hydrated from device-local storage. */
export function isPersistedLogEntry(value: unknown): value is LogEntry {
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

/** Runtime guard for persisted `SpanRecord` items hydrated from device-local storage. */
export function isPersistedSpanRecord(value: unknown): value is SpanRecord {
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

/** Combines static plugin identity with per-device & vault-configured resource fields. */
export function buildOtlpResourceIdentity(
	staticIdentity: OtlpStaticIdentity,
	cfg: Pick<OtlpRuntimeConfig, "environment" | "device">
): OtlpResourceIdentity {
	return {
		pluginId: staticIdentity.pluginId,
		pluginVersion: staticIdentity.pluginVersion,
		...(staticIdentity.buildCommit ? { buildCommit: staticIdentity.buildCommit } : {}),
		environment: cfg.environment,
		deviceId: cfg.device.deviceId,
		deviceName: cfg.device.resolvedDeviceName,
		platform: staticIdentity.platform,
		obsidianVersion: staticIdentity.obsidianVersion,
	};
}

/** Builds the single-record payload and target path for `Test connection`. */
export function buildOtlpTestProbe(
	include: OtlpIncludeMode,
	identity: OtlpResourceIdentity,
	ts: number
): { path: OtlpEndpointPath; kindLabel: "log" | "trace"; payload: OtlpPayload } {
	if (include !== "traces") {
		return {
			path: "/v1/logs",
			kindLabel: "log",
			payload: encodeOtlpLogsPayload(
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
			),
		};
	}

	return {
		path: "/v1/traces",
		kindLabel: "trace",
		payload: encodeOtlpTracesPayload(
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
		),
	};
}
