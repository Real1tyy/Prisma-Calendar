import type { App } from "obsidian";

import type { LinkNoticeOptions } from "../../utils/notice";
import type { ReleaseUpdateNotice } from "./types";

/** Long enough to read and act on: it appears while the vault is still loading. */
export const RELEASE_UPDATE_NOTICE_MS = 20_000;

export interface ReleaseUpdateNoticeInput {
	pluginName: string;
	notice: ReleaseUpdateNotice;
	/** Where "What's new" leads: the version's changelog section, UTM-tagged by the caller. */
	releaseNotesHref: string;
	openUpdate: () => void;
}

export function buildReleaseUpdateNotice({
	pluginName,
	notice,
	releaseNotesHref,
	openUpdate,
}: ReleaseUpdateNoticeInput): LinkNoticeOptions {
	return {
		message: `${pluginName} ${notice.version} is available.`,
		actions: [{ label: "Update", run: openUpdate }],
		links: [{ label: "What's new", href: releaseNotesHref }],
		durationMs: RELEASE_UPDATE_NOTICE_MS,
	};
}

interface ObsidianInternals {
	workspace: { protocolHandler?: { dispatch?: (params: Record<string, string>) => void } };
	setting?: { open(): void; openTabById(id: string): void };
}

/**
 * Open Obsidian's own community-plugin page for `pluginId`, whose Update button
 * installs the new version. Goes through the internal handler behind the
 * documented `obsidian://show-plugin?id=…` URI (read from the 1.15 asar): it
 * works on desktop and mobile without leaving the app. Unofficial, so when it is
 * missing fall back to the Community plugins tab, one tap from "Check for updates".
 */
export function openPluginUpdatePage(app: App, pluginId: string): void {
	const internals = app as unknown as ObsidianInternals;
	const dispatch = internals.workspace.protocolHandler?.dispatch;
	if (typeof dispatch === "function") {
		dispatch.call(internals.workspace.protocolHandler, { action: "show-plugin", id: pluginId });
		return;
	}
	internals.setting?.open();
	internals.setting?.openTabById("community-plugins");
}
