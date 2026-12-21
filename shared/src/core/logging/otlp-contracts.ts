import { z } from "zod";

import type { HttpTransport } from "../../billing-api/transport";
import type { KVBackend } from "../storage/kv-backend";
import type { FlushScheduler } from "./file-sink";
import type { OtlpLogsPayload, OtlpTracesPayload } from "./otlp";
import type { OtlpDeviceSnapshot } from "./otlp-device";
import type { RedactOptions } from "./redact";
import type { OtlpIncludeMode } from "./settings";
import type { LogLevel } from "./types";

export const DEFAULT_OTLP_BATCH_SIZE = 200;
export const DEFAULT_OTLP_FLUSH_INTERVAL_MS = 10_000;
export const DEFAULT_OTLP_MAX_QUEUE_SIZE = 1_000;
export const DEFAULT_OTLP_RETRY_BASE_MS = 1_000;
export const DEFAULT_OTLP_RETRY_MAX_MS = 60_000;
/** Storing serializes the whole queue, so a burst of records shares one write. */
export const DEFAULT_OTLP_PERSIST_DELAY_MS = 1_000;

/** Scope reserved for OTLP self-diagnostics; `OtlpSink` always ignores it to avoid send loops. */
export const OTLP_INTERNAL_SCOPE = "logging.otlp";

export type OtlpEndpointPath = "/v1/logs" | "/v1/traces";
export type OtlpPayload = OtlpLogsPayload | OtlpTracesPayload;
export type OtlpSendOutcome = "ok" | "retry" | "drop";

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

export const OtlpSinkStatusSchema = z
	.object({
		enabled: z.boolean(),
		validEndpoint: z.boolean(),
		endpointError: z.string().nullable(),
		queuedLogs: z.number(),
		queuedSpans: z.number(),
		droppedCount: z.number(),
		sentCount: z.number(),
		lastError: z.string().nullable(),
		lastSuccessAt: z.number().nullable(),
	})
	.readonly();

export type OtlpSinkStatus = z.infer<typeof OtlpSinkStatusSchema>;

export interface OtlpTestResult {
	readonly ok: boolean;
	readonly status?: number;
	readonly message: string;
}

export interface OtlpSendResult {
	readonly outcome: OtlpSendOutcome;
	readonly status?: number;
	readonly reason?: string;
	readonly detail?: string;
	readonly retryAfterMs?: number | null;
}

export interface OtlpClientOptions {
	identity: OtlpStaticIdentity;
	getSecret: (secretName: string) => string;
	now: () => number;
	transport?: HttpTransport;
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
