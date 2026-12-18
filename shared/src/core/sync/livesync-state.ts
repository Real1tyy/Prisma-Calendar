import type { App } from "obsidian";

/**
 * `settled`: everything the remote had is in the vault. `busy`: it is not, or
 * not known to be. `unknown`: the tool gives no answer this code understands.
 */
export type SyncToolState = "settled" | "busy" | "unknown";

const LIVESYNC_ID = "obsidian-livesync";
const COUCHDB_REMOTE = "";

interface Reactive<T> {
	value: T;
}

/**
 * The undocumented members read below, as of LiveSync 1.0.51. Continuous sync
 * publishes `catch-up`, pulls everything pending to the end, and only then
 * publishes `continuous` — on start and on every reconnect.
 */
interface LiveSyncServices {
	setting: { currentSettings(): { isConfigured?: boolean; liveSync?: boolean; remoteType?: string } };
	replicator: { replicationStatics: Reactive<{ syncStatus: string; couchDB?: { phase: string } }> };
	replication: Record<"replicationResultCount" | "databaseQueueCount" | "storageApplyingCount", Reactive<number>>;
}

interface PluginHost {
	plugins?: {
		enabledPlugins?: Set<string>;
		plugins?: Record<string, { core?: { services?: LiveSyncServices } } | undefined>;
	};
}

export function isLiveSyncEnabled(app: App): boolean {
	return (app as unknown as PluginHost).plugins?.enabledPlugins?.has(LIVESYNC_ID) ?? false;
}

export function readLiveSyncState(app: App): SyncToolState {
	try {
		const services = (app as unknown as PluginHost).plugins?.plugins?.[LIVESYNC_ID]?.core?.services;
		if (!services) return "unknown";

		const settings = services.setting.currentSettings();
		if (!settings.isConfigured) return "settled";

		const { replicationResultCount, databaseQueueCount, storageApplyingCount } = services.replication;
		const unwritten = replicationResultCount.value + databaseQueueCount.value + storageApplyingCount.value;
		if (unwritten > 0) return "busy";

		const { syncStatus, couchDB } = services.replicator.replicationStatics.value;
		if (settings.liveSync && (settings.remoteType ?? COUCHDB_REMOTE) === COUCHDB_REMOTE) {
			// Versions without phases only tell "live and idle" apart from the rest.
			const caughtUp = couchDB ? couchDB.phase === "continuous" : syncStatus === "PAUSED";
			return caughtUp ? "settled" : "busy";
		}
		// Manual, periodic and on-event modes may not sync for hours, so "has not
		// synced yet" is not a reason to keep waiting.
		return syncStatus === "COMPLETED" ? "settled" : "unknown";
	} catch {
		// `services` throws until LiveSync has initialised, and after a release
		// that moved a member.
		return "unknown";
	}
}
