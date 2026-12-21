import {
	createVaultLogFileSystem,
	FileSink,
	getPlatformId,
	LoggingController,
	LogService,
	OtlpDeviceStore,
	OtlpSink,
	PluginLog,
	type FlushScheduler,
	type KVBackend,
} from "@real1ty/obsidian-plugins";
import type { HttpTransport } from "@real1ty/obsidian-plugins/billing-api";
import { apiVersion, type Plugin } from "obsidian";

import { sensitiveKeys, vaultPath, type SensitiveKeysHost } from "./diagnostics";

/** Sub-folder of the plugin directory the file sink writes into. */
export const LOG_DIR_NAME = "logs";
const DEVICE_ID_NAMESPACE = "prisma-calendar:logging";

/**
 * Log fields that carry an event title, a bare note name or a calendar name.
 * Nothing in the text marks it as the user's, so the redactor has to be told.
 * Only for OTLP: a debug bundle's health checks use `label` for their own text.
 */
const USER_TEXT_LOG_FIELDS = ["title", "label", "summary", "basename", "calendar", "subscription"] as const;

/**
 * The plugin-wide logger every module writes to: `log.warn("recurring", …)`
 * in place of `console.warn`. Bound to the plugin's `LogService` in `onload`
 * and unbound in `onunload`; a no-op in between sessions and under unit tests.
 * Scope vocabulary: [[decision-logging-full-local-detail-redacted-on-export]].
 */
export const log = new PluginLog();

export interface PrismaLogging {
	service: LogService;
	controller: LoggingController;
	otlpDeviceStore: OtlpDeviceStore;
}

export interface PrismaLoggingOptions {
	now?: () => number;
	/** Injected under test so file flushes do not depend on a real timer. */
	schedule?: FlushScheduler;
	/** Injected under test so log file names do not depend on a minted id. */
	deviceId?: string;
	/** Injected under test so OTLP device/queue state avoids `window.localStorage`. */
	kvBackend?: KVBackend;
	/** Injected under test so OTLP sends hit a stub instead of `requestUrl`. */
	otlpTransport?: HttpTransport;
	/** Optional build commit stamped at build time when available. */
	buildCommit?: string;
}

type LoggingHost = Pick<Plugin, "app" | "manifest"> & Partial<SensitiveKeysHost>;

/** Where the file sink writes and the logs viewer reads back from. */
export function logDirectory(plugin: LoggingHost): string {
	const pluginDir = plugin.manifest.dir ?? `${plugin.app.vault.configDir}/plugins/${plugin.manifest.id}`;
	return `${pluginDir}/${LOG_DIR_NAME}`;
}

function readOptionalBuildCommit(): string | undefined {
	if (typeof window === "undefined") return undefined;
	const injected = (window as unknown as { __PRISMA_BUILD_COMMIT__?: unknown }).__PRISMA_BUILD_COMMIT__;
	return typeof injected === "string" && injected.trim().length > 0 ? injected.trim() : undefined;
}

/**
 * Builds the service + controller pair and teaches the controller how to make
 * a file sink over the vault adapter and an OTLP sink over `requestUrl`.
 * Settings are applied by the caller (the plugin watches its `logging` key),
 * so this stays free of settings-store coupling and is constructible before
 * settings have loaded.
 */
export function createPrismaLogging(plugin: LoggingHost, options: PrismaLoggingOptions = {}): PrismaLogging {
	const now = options.now ?? (() => Date.now());
	const service = new LogService({ now });
	const dir = logDirectory(plugin);
	const pinnedDeviceId = options.deviceId;
	const otlpDeviceStore = new OtlpDeviceStore({
		namespace: DEVICE_ID_NAMESPACE,
		...(options.kvBackend !== undefined ? { backend: options.kvBackend } : {}),
		...(pinnedDeviceId !== undefined ? { mintDeviceId: () => pinnedDeviceId } : {}),
	});
	const deviceId = otlpDeviceStore.deviceId;
	const vaultScope =
		typeof (plugin.app.vault as { getName?: unknown }).getName === "function" ? plugin.app.vault.getName() : "default";
	const buildCommit = options.buildCommit ?? readOptionalBuildCommit();

	const controller = new LoggingController({
		service,
		otlpDeviceStore,
		createFileSink: (settings, onError) =>
			new FileSink({
				fs: createVaultLogFileSystem(plugin.app.vault.adapter),
				now,
				dir,
				maxFileSizeKb: settings.maxFileSizeKb,
				maxFiles: settings.maxFiles,
				maxAgeDays: settings.maxAgeDays,
				deviceId,
				onError,
				...(options.schedule !== undefined ? { schedule: options.schedule } : {}),
			}),
		createOtlpSink: () =>
			new OtlpSink({
				namespace: DEVICE_ID_NAMESPACE,
				vaultScope,
				identity: {
					pluginId: plugin.manifest.id,
					pluginVersion: plugin.manifest.version,
					...(buildCommit !== undefined ? { buildCommit } : {}),
					platform: getPlatformId(),
					obsidianVersion: apiVersion,
				},
				getSecret: (secretName) => {
					const storage = (plugin.app as { secretStorage?: { getSecret?: (name: string) => string | null } })
						.secretStorage;
					return storage?.getSecret?.(secretName) ?? "";
				},
				getRedactOptions: () => {
					const base = vaultPath(plugin.app);
					return {
						...(base !== undefined ? { vaultPath: base } : {}),
						sensitiveKeys: [
							...USER_TEXT_LOG_FIELDS,
							...(plugin.calendarBundles ? sensitiveKeys({ calendarBundles: plugin.calendarBundles }) : []),
						],
					};
				},
				now,
				...(options.otlpTransport !== undefined ? { transport: options.otlpTransport } : {}),
				...(options.kvBackend !== undefined ? { backend: options.kvBackend } : {}),
				...(options.schedule !== undefined ? { schedule: options.schedule } : {}),
			}),
	});
	return { service, controller, otlpDeviceStore };
}
