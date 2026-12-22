import {
	buildReleaseUpdateNotice,
	changelogSectionUrl,
	openPluginUpdatePage,
	type ReleaseCheckService,
	type ReleaseNoticeFrequency,
	type ShowLinkNotice,
} from "@real1ty/obsidian-plugins";
import { createLinkNoticeRenderer } from "@real1ty/obsidian-plugins-react";

import { CSS_PREFIX, PRISMA_CALENDAR_PLUGIN_ID, settingsDocUrl } from "../constants";
import { log } from "./logging";

/**
 * The startup half of the release check: run the rate-limited (4-hourly) check,
 * then announce a newer version as often as the user chose. Update opens
 * Obsidian's own plugin page, where its Update button installs it.
 */
export async function announceReleaseUpdate(
	service: ReleaseCheckService,
	frequency: ReleaseNoticeFrequency,
	show: ShowLinkNotice = createLinkNoticeRenderer(CSS_PREFIX)
): Promise<void> {
	await log.withSpan("release-check", "prisma.release-check.startup", async (span) => {
		await service.checkForUpdates();
		const notice = service.announcementFor(frequency);
		if (!notice) return;
		span.logger("release-check").info("Announcing release update", { version: notice.version, frequency });
		show(
			buildReleaseUpdateNotice({
				pluginName: "Prisma Calendar",
				notice,
				releaseNotesHref: changelogSectionUrl(settingsDocUrl("/changelog", "update_notice"), notice.version),
				openUpdate: () => openPluginUpdatePage(PRISMA_CALENDAR_PLUGIN_ID),
			})
		);
	});
}
