import type CustomCalendarPlugin from "../../main";
import { findBundleById } from "../api/bundle-resolver";
import { log } from "../logging";
import { MinimizedModalManager } from "../minimized-modal-manager";
import { loadTimeTrackerDeviceId } from "./device-id";
import { TimeTrackerSync } from "./time-tracker-sync";

export { TimeTrackerSync } from "./time-tracker-sync";

/** Binds the session block to the plugin's one tracking session and follows the sync setting. */
export function createTimeTrackerSync(plugin: CustomCalendarPlugin): TimeTrackerSync {
	const sync = new TimeTrackerSync({
		app: plugin.app,
		deviceId: loadTimeTrackerDeviceId(),
		isEnabled: () => plugin.settingsStore.currentSettings.syncTimeTracker,
		dataFilePath: (calendarId) => {
			const bundle = findBundleById(plugin.calendarBundles, calendarId);
			return bundle ? bundle.virtualEventStore.getFilePath() : "Prisma.md";
		},
		target: {
			adopt: (session) => MinimizedModalManager.adoptSyncedSession(plugin.app, plugin.calendarBundles, session),
			release: (calendarId, filePath) => MinimizedModalManager.releaseSyncedSession(calendarId, filePath),
		},
		onLog: (level, message, data) => {
			if (level === "debug") log.debug("time-tracker", message, data);
			else log.info("time-tracker", message, data);
		},
		onError: (message, error) => log.error("time-tracker", message, { error }),
	});
	MinimizedModalManager.setSessionSync(sync);
	plugin.register(() => {
		MinimizedModalManager.setSessionSync(null);
		sync.destroy();
	});

	plugin.settingsStore.watch(
		(settings) => settings.syncTimeTracker,
		() => {
			void sync.start(plugin.calendarBundles.map((bundle) => bundle.calendarId)).then(() => {
				// Turning sync on mid-session shares the session already running here.
				MinimizedModalManager.publishCurrent();
			});
		}
	);
	return sync;
}
