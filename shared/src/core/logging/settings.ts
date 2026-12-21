import { z } from "zod";

import { zSecret } from "../../utils/zod/validation";
import { DEFAULT_CONSOLE_MIRROR_LEVEL } from "./console-sink";
import { LOG_LEVELS } from "./types";

/** What the log file receives by default — debug stays in memory unless the user asks for it on disk. */
export const DEFAULT_FILE_LOG_LEVEL = "info" as const;
/** Everything: whoever sets up a collector is debugging, and the sink drops debug records first when its queue fills. */
export const DEFAULT_OTLP_LOG_LEVEL = "debug" as const;

export const OTLP_INCLUDE_OPTIONS = ["logs-and-traces", "logs", "traces"] as const;
export type OtlpIncludeMode = (typeof OTLP_INCLUDE_OPTIONS)[number];

const LEVEL_LABELS: Record<(typeof LOG_LEVELS)[number], string> = {
	debug: "Debug (everything)",
	info: "Info",
	warn: "Warnings",
	error: "Errors only",
};

const OTLP_INCLUDE_LABELS: Record<OtlpIncludeMode, string> = {
	"logs-and-traces": "Logs and traces",
	logs: "Logs only",
	traces: "Traces only",
};

/**
 * The universal Logging settings every plugin carries under a `logging` key.
 * Defaults are the privacy-preserving ones: nothing touches disk and the
 * console only sees warnings, so a user who never opens the section pays
 * nothing. Memory keeps every level regardless, so there is no setting for it
 * ([[decision-debug-logs-are-always-retained-in-memory-and-hidden-by-default]]).
 * See [[spec-logging-config-sinks-and-instrumentation]].
 */
export const LoggingSettingsSchema = z.object({
	consoleMirror: z
		.boolean()
		.catch(true)
		.describe("Also print entries to the developer console (Ctrl/Cmd+Shift+I).")
		.meta({ title: "Mirror to developer console" }),
	consoleMirrorLevel: z
		.enum(LOG_LEVELS)
		.catch(DEFAULT_CONSOLE_MIRROR_LEVEL)
		.describe("Lowest level mirrored to the developer console.")
		.meta({ title: "Console level", enumLabels: LEVEL_LABELS }),
	fileLogging: z
		.boolean()
		.catch(false)
		.describe(
			"Write entries to a log file inside the plugin folder so they survive a restart. Off by default — the file can contain note paths and property values."
		)
		.meta({ title: "Write log files" }),
	fileLevel: z
		.enum(LOG_LEVELS)
		.catch(DEFAULT_FILE_LOG_LEVEL)
		.describe(
			"Lowest level written to the log file. Debug entries are always kept in memory and shown in the logs window on request; pick Debug here only to keep them across restarts."
		)
		.meta({ title: "File level", enumLabels: LEVEL_LABELS }),
	maxFileSizeKb: z
		.number()
		.int()
		.min(64)
		.max(10240)
		.catch(512)
		.describe("When the current log file grows past this size it is rotated into a dated file.")
		.meta({ title: "Rotate after (KB)", widget: "number" }),
	maxFiles: z
		.number()
		.int()
		.min(0)
		.max(50)
		.catch(5)
		.describe("How many rotated files to keep. Older ones are deleted automatically.")
		.meta({ title: "Keep rotated files", widget: "number" }),
	maxAgeDays: z
		.number()
		.int()
		.min(1)
		.max(365)
		.catch(30)
		.describe("Rotated files older than this are deleted automatically.")
		.meta({ title: "Delete rotated files after (days)", widget: "number" }),
	otlpEndpoint: z
		.string()
		.catch("")
		.describe(
			"Base URL of your OpenTelemetry (OTLP/HTTP JSON) collector, such as https://otel.example.com. Syncs with the vault; plain http:// is allowed only for localhost and private network addresses."
		)
		.meta({ title: "Endpoint URL", placeholder: "https://otel.example.com" }),
	otlpSecretName: zSecret
		.catch("")
		.describe(
			"Credential stored in Obsidian's SecretStorage (never saved in data.json). Sent as the Authorization header unless placed with ${secret} in Headers."
		)
		.meta({ title: "Secret key" }),
	otlpHeaders: z
		.string()
		.catch("")
		.describe(
			"Optional extra HTTP headers (Name: value, one per line). Use ${secret} to insert your SecretStorage key into a custom header such as signoz-ingestion-key: ${secret}."
		)
		.meta({ title: "Headers", widget: "textarea", placeholder: "signoz-ingestion-key: ${secret}" }),
	otlpEnvironment: z
		.string()
		.catch("prod")
		.describe("Deployment environment label attached to every record (for example prod, local, or dev).")
		.meta({ title: "Environment", placeholder: "prod" }),
	otlpLevel: z
		.enum(LOG_LEVELS)
		.catch(DEFAULT_OTLP_LOG_LEVEL)
		.describe("Lowest log level sent to your OTLP endpoint.")
		.meta({ title: "Lowest level", enumLabels: LEVEL_LABELS }),
	otlpInclude: z
		.enum(OTLP_INCLUDE_OPTIONS)
		.catch("logs-and-traces")
		.describe("Which telemetry signals to send to your OTLP endpoint.")
		.meta({ title: "What to include", enumLabels: OTLP_INCLUDE_LABELS }),
	otlpFullDetail: z
		.boolean()
		.catch(false)
		.describe(
			"Include real note paths, note names, and property values when exporting to your own server. Secrets are still removed."
		)
		.meta({ title: "Include full detail" }),
});

export type LoggingSettings = z.infer<typeof LoggingSettingsSchema>;

/** The primary fields a user reaches for; the rest are rotation/retention tuning behind "advanced". */
export const LOGGING_BASIC_FIELDS = ["consoleMirror", "consoleMirrorLevel", "fileLogging", "fileLevel"] as const;
export const LOGGING_ADVANCED_FIELDS = ["maxFileSizeKb", "maxFiles", "maxAgeDays"] as const;
/** Vault-synced OTLP fields rendered inside the Send to OpenTelemetry section (full detail stays bound to PrivacyDisclaimer). */
export const LOGGING_OTLP_FIELDS = [
	"otlpEndpoint",
	"otlpSecretName",
	"otlpHeaders",
	"otlpEnvironment",
	"otlpLevel",
	"otlpInclude",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/**
 * Persisted settings carried `minLevel`, a threshold for memory and every sink.
 * Memory now keeps every level, so the one choice left for the user to have
 * made is what reached the file. Runs on the raw `logging` object before the
 * schema parse, which would otherwise drop the old key. Returns whether it
 * changed anything, so the caller saves only then.
 */
export function migrateLegacyLoggingLevel(logging: unknown): boolean {
	if (!isRecord(logging) || !("minLevel" in logging)) return false;
	if (!("fileLevel" in logging)) logging["fileLevel"] = logging["minLevel"];
	delete logging["minLevel"];
	return true;
}
