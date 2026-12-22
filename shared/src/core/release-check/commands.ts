import type { Plugin } from "obsidian";

import { openPluginUpdatePage } from "./announce";

export interface PluginCommandsOptions {
	pluginId: string;
	openChangelog: () => void;
	/** Read whenever the palette opens, so the Update command appears and goes with the release check. */
	updateAvailable: () => boolean;
}

/**
 * The commands every plugin offers about itself: its community plugins page,
 * an Update shortcut to the same page that is listed only while a newer version
 * is known, and its changelog.
 */
export function registerPluginCommands(
	plugin: Plugin,
	{ pluginId, openChangelog, updateAvailable }: PluginCommandsOptions
): void {
	plugin.addCommand({
		id: "open-plugin-page",
		name: "Open plugin page",
		callback: () => openPluginUpdatePage(pluginId),
	});
	plugin.addCommand({
		id: "update-plugin",
		name: "Update plugin",
		checkCallback: (checking) => {
			if (!updateAvailable()) return false;
			if (!checking) openPluginUpdatePage(pluginId);
			return true;
		},
	});
	plugin.addCommand({
		id: "show-changelog",
		name: "Show changelog",
		callback: openChangelog,
	});
}
