export {
	abbreviatePath,
	isSecretKey,
	REDACTED_SECRET,
	redact,
	redactLogEntries,
	redactLogEntry,
	redactSpanRecord,
	type RedactOptions,
	redactText,
	scrubSecrets,
	serializeForExport,
} from "./redact";
export { ConsoleSink, DEFAULT_CONSOLE_MIRROR_LEVEL, type ConsoleLike, type ConsoleSinkOptions } from "./console-sink";
export {
	buildDebugBundle,
	DEBUG_BUNDLE_MAX_ENTRIES,
	DEBUG_BUNDLE_WINDOW_MS,
	type DebugBundle,
	type DebugBundleInput,
	type DebugEnvironment,
} from "./debug-bundle";
export { describeDebugEnvironment } from "./debug-environment";
export { DEVICE_ID_LENGTH, resolveDeviceLogId, type DeviceLogIdOptions } from "./device-id";
export {
	FileSink,
	parseActiveLogName,
	parseRotatedLogName,
	type FileSinkOptions,
	type FlushScheduler,
	type RotatedLogFile,
} from "./file-sink";
export { filterLogEntries, logSearchText, matchesLogFilter, MAX_SEARCHABLE_DATA_CHARS } from "./filter";
export {
	buildLogExportFilename,
	formatLogEntriesForExport,
	type LogExportFormat,
	type LogExportOptions,
} from "./log-export";
export {
	createLogFileSource,
	parseLogFileLine,
	type LogFileInfo,
	type LogFilePage,
	type LogFileSource,
} from "./log-file-reader";
export { createVaultLogFileSystem, type LogFileSystem } from "./log-file-system";
export { LogService, type LogServiceOptions } from "./log-service";
export {
	LOGGING_SCOPE,
	LoggingController,
	type FileSinkFactory,
	type FileSinkLike,
	type LoggingControllerOptions,
	type OtlpSinkFactory,
} from "./logging-controller";
export { DEFAULT_DEBUG_LOG_CAPACITY, DEFAULT_LOG_CAPACITY, MemorySink, type MemorySinkOptions } from "./memory-sink";
export { OtlpClient } from "./otlp-client";
export {
	DEFAULT_OTLP_BATCH_SIZE,
	DEFAULT_OTLP_FLUSH_INTERVAL_MS,
	DEFAULT_OTLP_MAX_QUEUE_SIZE,
	DEFAULT_OTLP_PERSIST_DELAY_MS,
	DEFAULT_OTLP_RETRY_BASE_MS,
	DEFAULT_OTLP_RETRY_MAX_MS,
	OTLP_INTERNAL_SCOPE,
	type OtlpClientOptions,
	type OtlpEndpointPath,
	type OtlpPayload,
	type OtlpRuntimeConfig,
	type OtlpSendOutcome,
	type OtlpSendResult,
	type OtlpSinkOptions,
	OtlpSinkStatusSchema,
	type OtlpSinkStatus,
	type OtlpStaticIdentity,
	type OtlpTestResult,
} from "./otlp-contracts";
export { OtlpDeviceStore, type OtlpDeviceSnapshot, type OtlpDeviceStoreOptions } from "./otlp-device";
export { parseOtlpHeaders, validateOtlpEndpoint, type OtlpEndpointValidation } from "./otlp-endpoint";
export { OtlpQueue, type OtlpQueueOptions, type OtlpQueuedBatch } from "./otlp-queue";
export { OtlpSink } from "./otlp-sink";
export {
	buildOtlpResourceIdentity,
	buildOtlpTestProbe,
	computeBackoffDelayMs,
	defaultOtlpSchedule,
	isPersistedLogEntry,
	isPersistedSpanRecord,
	parseRetryAfterMs,
	resolveOtlpSecret,
	sanitizeOtlpErrorText,
} from "./otlp-utils";
export {
	buildOtlpResourceAttributes,
	encodeOtlpLogsPayload,
	encodeOtlpTracesPayload,
	msToUnixNanoString,
	OTLP_SEVERITY_NUMBER,
	OTLP_SPAN_KIND,
	OTLP_STATUS_CODE,
	toOtlpAttributes,
	toOtlpLogRecord,
	type OtlpAnyValue,
	type OtlpKeyValue,
	type OtlpLogRecord,
	type OtlpLogsPayload,
	type OtlpResourceIdentity,
	type OtlpSeverityText,
	type OtlpTracesPayload,
	type OtlpWireLogRecord,
	type OtlpWireSpan,
	type OtlpWireSpanEvent,
} from "./otlp";
export { PluginLog } from "./plugin-log";
export {
	defaultMintSpanId,
	defaultMintTraceId,
	NOOP_SPAN,
	type ScopedLogger,
	type SpanHandle,
	type StartSpanOptions,
} from "./trace";
export {
	createLogJsonReplacer,
	formatLogLine,
	stringifyLogData,
	toLogExportRecord,
	type LogExportRecord,
} from "./serialize";
export {
	DEFAULT_FILE_LOG_LEVEL,
	DEFAULT_OTLP_LOG_LEVEL,
	LOGGING_ADVANCED_FIELDS,
	LOGGING_BASIC_FIELDS,
	LOGGING_OTLP_FIELDS,
	LoggingSettingsSchema,
	migrateLegacyLoggingLevel,
	OTLP_INCLUDE_OPTIONS,
	type LoggingSettings,
	type OtlpIncludeMode,
} from "./settings";
export { isAtLeast, LOG_LEVEL_SEVERITY, LOG_LEVELS } from "./types";
export type {
	LogChange,
	LogEntry,
	LogFilter,
	LogLevel,
	LogSink,
	SpanEvent,
	SpanKind,
	SpanRecord,
	SpanStatusCode,
	TraceContext,
	TraceSink,
} from "./types";
