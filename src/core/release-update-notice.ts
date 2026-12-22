import {
	buildReleaseUpdateNotice,
	changelogSectionUrl,
	openPluginUpdatePage,
	type ReleaseCheckService,
	type ShowLinkNotice,
} from "@real1ty/obsidian-plugins";
import { createLinkNoticeRenderer } from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";

import { CSS_PREFIX, PRISMA_CALENDAR_PLUGIN_ID, settingsDocUrl } from "../constants";
import { log } from "./logging";

/**
 * The startup half of the release check: run the (daily, rate-limited) check,
 * then tell the user about a newer version once. Update opens Obsidian's own
 * plugin page, where its Update button installs it.
 */
export async function announceReleaseUpdate(
	app: App,
	service: ReleaseCheckService,
	show: ShowLinkNotice = createLinkNoticeRenderer(CSS_PREFIX)
): Promise<void> {
	await log.withSpan("release-check", "prisma.release-check.startup", async (span) => {
		await service.checkForUpdates();
		const notice = service.claimAnnouncement();
		if (!notice) return;
		span.logger("release-check").info("Announcing release update", { version: notice.version });
		show(
			buildReleaseUpdateNotice({
				pluginName: "Prisma Calendar",
				notice,
				releaseNotesHref: changelogSectionUrl(settingsDocUrl("/changelog", "update_notice"), notice.version),
				openUpdate: () => openPluginUpdatePage(app, PRISMA_CALENDAR_PLUGIN_ID),
			})
		);
	});
}
