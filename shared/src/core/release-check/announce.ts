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

export function pluginUpdateUri(pluginId: string): string {
	return `obsidian://show-plugin?id=${encodeURIComponent(pluginId)}`;
}

/**
 * Open Obsidian's own community-plugin page for `pluginId`, whose Update button
 * installs the new version. The documented `obsidian://show-plugin` URI, opened
 * the way Notebook Navigator does it: Obsidian routes it back to itself on
 * desktop and mobile, and in restricted mode it opens the Community plugins tab.
 */
export function openPluginUpdatePage(pluginId: string): void {
	window.open(pluginUpdateUri(pluginId));
}
