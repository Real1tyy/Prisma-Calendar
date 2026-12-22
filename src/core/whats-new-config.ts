import { buildUtmUrl, FULL_CHANGELOG_FROM_VERSION } from "@real1ty/obsidian-plugins";
import { showWhatsNewReactModal, type WhatsNewModalConfig } from "@real1ty/obsidian-plugins-react";

import { docsUrl } from "../constants";
import type CustomCalendarPlugin from "../main";

const GITHUB_URL = "https://github.com/Real1tyy/Prisma-Calendar";
const PRODUCT_PAGE_URL = "https://matejvavroproductivity.com/tools/prisma-calendar/";
const SUPPORT_URL = docsUrl("/support");
const CHANGELOG_URL = docsUrl("/changelog");
const DOCS_URL = docsUrl("/");

/** `isPro` drops the "Unlock the full experience with Pro" pitch for people who already have it. */
export function buildWhatsNewConfig(changelogContent: string, utmSection: string, isPro: boolean): WhatsNewModalConfig {
	const buildUrl = (baseUrl: string, campaignContent: string) =>
		buildUtmUrl(baseUrl, "prisma-calendar", "plugin", utmSection, campaignContent);
	return {
		cssPrefix: "prisma-",
		pluginName: "Prisma Calendar",
		slug: "prisma-calendar",
		changelogContent,
		links: {
			github: GITHUB_URL,
			productPage: buildUrl(PRODUCT_PAGE_URL, "product_page"),
			support: buildUrl(SUPPORT_URL, "support"),
			changelog: buildUrl(CHANGELOG_URL, "changelog"),
			documentation: buildUrl(DOCS_URL, "documentation"),
		},
		supportSection: {
			heading: "Unlock the full experience with Pro",
			description:
				"For more connected, advanced workflows, Prisma Pro unlocks external calendar synchronization, advanced visualizations, database integration, and other power-user capabilities built for serious planning inside Obsidian.",
			cta: {
				text: "Start your 30-day free trial — cancel anytime",
				href: buildUrl(PRODUCT_PAGE_URL, "pro"),
			},
		},
		showSupportSection: !isPro,
	};
}

/** The full changelog, from the first release to the running version — what settings, the version label and the command open. */
export function openPrismaChangelog(plugin: CustomCalendarPlugin, utmSection: string): void {
	const config = buildWhatsNewConfig(plugin.changelogContent, utmSection, plugin.licenseManager.isPro);
	showWhatsNewReactModal(plugin.app, plugin, config, FULL_CHANGELOG_FROM_VERSION, plugin.manifest.version);
}
