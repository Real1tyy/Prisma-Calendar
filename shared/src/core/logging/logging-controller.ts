import { describeError } from "../../utils/errors";
import { ConsoleSink } from "./console-sink";
import type { LogService } from "./log-service";
import type { OtlpRuntimeConfig, OtlpTestResult } from "./otlp-contracts";
import type { OtlpDeviceStore } from "./otlp-device";
import type { OtlpSink } from "./otlp-sink";
import { DEFAULT_FILE_LOG_LEVEL, type LoggingSettings } from "./settings";
import { isAtLeast, type LogLevel, type LogSink } from "./types";

/** What the controller needs from a file sink — `FileSink` in production, a fake under test. */
export interface FileSinkLike extends LogSink {
	start(): Promise<void>;
	dispose(): Promise<void>;
}

export type FileSinkFactory = (settings: LoggingSettings, onError: (error: unknown) => void) => FileSinkLike;
export type OtlpSinkFactory = () => OtlpSink;

export interface LoggingControllerOptions {
	service: LogService;
	createFileSink: FileSinkFactory;
	/** Injected for tests; defaults to a sink over the global console. */
	consoleSink?: ConsoleSink;
	/** Optional OTLP sink factory; omitted in tests/plugins that don't configure OTLP. */
	createOtlpSink?: OtlpSinkFactory;
	/** Per-device OTLP activation + device name store (`LocalKV`). */
	otlpDeviceStore?: OtlpDeviceStore;
}

/** Scope the controller logs its own lifecycle under. */
export const LOGGING_SCOPE = "logging";

function fileConfigChanged(previous: LoggingSettings | null, next: LoggingSettings): boolean {
	if (previous === null) return true;
	return (
		previous.fileLogging !== next.fileLogging ||
		previous.maxFileSizeKb !== next.maxFileSizeKb ||
		previous.maxFiles !== next.maxFiles ||
		previous.maxAgeDays !== next.maxAgeDays
	);
}

/**
 * Reconciles a `LogService`'s sinks and their levels with a `LoggingSettings`
 * snapshot, so a settings change re-configures logging live without a
 * reload. The plugin owns the settings watch and the file sink factory (that
 * is where the vault adapter and the plugin directory live); the controller
 * owns which sinks are registered at any moment.
 */
export class LoggingController {
	private readonly service: LogService;
	private readonly createFileSink: FileSinkFactory;
	private readonly consoleSink: ConsoleSink;
	private readonly otlpDeviceStore: OtlpDeviceStore | null;
	private readonly otlpSinkInstance: OtlpSink | null;
	private removeConsoleSink: (() => void) | null = null;
	private fileSink: FileSinkLike | null = null;
	private removeFileSink: (() => void) | null = null;
	private removeOtlpLogSink: (() => void) | null = null;
	private removeOtlpTraceSink: (() => void) | null = null;
	private unsubscribeOtlpDevice: (() => void) | null = null;
	/** Every replaced sink's flush, chained so `dispose` can wait for all of them. */
	private pendingTeardown: Promise<void> = Promise.resolve();
	private applied: LoggingSettings | null = null;
	private currentFileLevel: LogLevel = DEFAULT_FILE_LOG_LEVEL;

	constructor(options: LoggingControllerOptions) {
		this.service = options.service;
		this.createFileSink = options.createFileSink;
		this.consoleSink = options.consoleSink ?? new ConsoleSink();
		this.otlpDeviceStore = options.otlpDeviceStore ?? null;
		this.otlpSinkInstance = options.createOtlpSink ? options.createOtlpSink() : null;
		if (this.otlpSinkInstance) {
			this.removeOtlpLogSink = this.service.addSink(this.otlpSinkInstance);
			this.removeOtlpTraceSink = this.service.addTraceSink(this.otlpSinkInstance);
			if (this.otlpDeviceStore) {
				this.unsubscribeOtlpDevice = this.otlpDeviceStore.subscribe(() => {
					if (this.applied) this.syncOtlpConfig(this.applied);
				});
			}
		}
	}

	get hasFileSink(): boolean {
		return this.fileSink !== null;
	}

	get fileLevel(): LogLevel {
		return this.currentFileLevel;
	}

	get hasConsoleSink(): boolean {
		return this.removeConsoleSink !== null;
	}

	get hasOtlpSink(): boolean {
		return this.otlpSinkInstance !== null;
	}

	get otlpSink(): OtlpSink | null {
		return this.otlpSinkInstance;
	}

	apply(settings: LoggingSettings): void {
		this.currentFileLevel = settings.fileLevel;
		this.consoleSink.setMinLevel(settings.consoleMirrorLevel);

		if (settings.consoleMirror && this.removeConsoleSink === null) {
			this.removeConsoleSink = this.service.addSink(this.consoleSink);
		} else if (!settings.consoleMirror && this.removeConsoleSink !== null) {
			this.removeConsoleSink();
			this.removeConsoleSink = null;
		}

		if (fileConfigChanged(this.applied, settings)) {
			void this.teardownFileSink();
			if (settings.fileLogging) this.startFileSink(settings);
		}

		this.applied = settings;
		this.syncOtlpConfig(settings);
	}

	async flushOtlp(): Promise<void> {
		if (this.otlpSinkInstance) {
			await this.otlpSinkInstance.flush();
		}
	}

	async testOtlpConnection(): Promise<OtlpTestResult> {
		if (!this.otlpSinkInstance) {
			return { ok: false, message: "OTLP export is not configured for this plugin." };
		}
		const settings = this.applied;
		if (!settings) {
			return { ok: false, message: "Settings have not finished loading." };
		}
		return this.otlpSinkInstance.testConnection(this.buildOtlpRuntimeConfig(settings));
	}

	/** Flush all sinks and unregister everything; the service itself is left to its owner. */
	async dispose(): Promise<void> {
		this.removeConsoleSink?.();
		this.removeConsoleSink = null;
		this.unsubscribeOtlpDevice?.();
		this.unsubscribeOtlpDevice = null;
		this.removeOtlpLogSink?.();
		this.removeOtlpLogSink = null;
		this.removeOtlpTraceSink?.();
		this.removeOtlpTraceSink = null;
		await Promise.all([this.teardownFileSink(), this.otlpSinkInstance?.dispose() ?? Promise.resolve()]);
		this.applied = null;
	}

	private buildOtlpRuntimeConfig(settings: LoggingSettings): OtlpRuntimeConfig {
		const device = this.otlpDeviceStore?.getSnapshot() ?? {
			enabled: false,
			deviceName: "",
			resolvedDeviceName: "Unknown",
			deviceId: "00000000",
		};
		return {
			enabled: device.enabled,
			endpoint: settings.otlpEndpoint,
			headers: settings.otlpHeaders,
			secretName: settings.otlpSecretName,
			environment: settings.otlpEnvironment,
			minLevel: settings.otlpLevel,
			include: settings.otlpInclude,
			fullDetail: settings.otlpFullDetail,
			device,
		};
	}

	private syncOtlpConfig(settings: LoggingSettings): void {
		this.otlpSinkInstance?.applyConfig(this.buildOtlpRuntimeConfig(settings));
	}

	private startFileSink(settings: LoggingSettings): void {
		const sink = this.createFileSink(settings, (error) => this.disableFileSink(sink, error));
		this.fileSink = sink;
		// Gated here rather than inside the sink so a level change applies live
		// without rotating or re-opening the file.
		this.removeFileSink = this.service.addSink({
			write: (entry) => {
				if (isAtLeast(entry.level, this.currentFileLevel)) sink.write(entry);
			},
		});
		this.service.info(LOGGING_SCOPE, "File logging enabled", {
			maxFileSizeKb: settings.maxFileSizeKb,
			maxFiles: settings.maxFiles,
			maxAgeDays: settings.maxAgeDays,
		});
		void sink.start();
	}

	private disableFileSink(sink: FileSinkLike, error: unknown): void {
		if (this.fileSink !== sink) return;
		this.removeFileSink?.();
		this.removeFileSink = null;
		this.fileSink = null;
		this.service.error(LOGGING_SCOPE, "File logging disabled after a write failure", {
			error: describeError(error),
		});
	}

	private teardownFileSink(): Promise<void> {
		const sink = this.fileSink;
		if (sink === null) return this.pendingTeardown;
		this.removeFileSink?.();
		this.removeFileSink = null;
		this.fileSink = null;
		const disposal = sink.dispose().catch((error: unknown) => {
			this.service.warn(LOGGING_SCOPE, "File sink did not flush cleanly", { error: describeError(error) });
		});
		this.pendingTeardown = this.pendingTeardown.then(() => disposal);
		return this.pendingTeardown;
	}
}
