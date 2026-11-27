import { DOCTOR_COPY, showDoctorReactModal } from "@real1ty/obsidian-plugins-react";
import { Notice } from "obsidian";

import { CSS_PREFIX, settingsDocUrl } from "../../../constants";
import { openPrismaBugReport } from "../../../core/api/feedback";
import { buildPrismaDebugText, createPrismaHealthChecks, savePrismaDebugFile } from "../../../core/diagnostics";
import { prismaLogsViewerProps } from "../../../core/logs-view";
import type CustomCalendarPlugin from "../../../main";

const PRIVACY_DOCS_URL = settingsDocUrl("/privacy", "doctor_privacy");

/**
 * Opens the Doctor over the plugin's own check registry. The registry is built
 * per open, so a calendar added since the last visit is included; the checks
 * themselves re-read state on every run.
 */
export function openPrismaDoctor(plugin: CustomCalendarPlugin): void {
	const registry = createPrismaHealthChecks(plugin);

	showDoctorReactModal(plugin.app, {
		cssPrefix: CSS_PREFIX,
		privacyDocsUrl: PRIVACY_DOCS_URL,
		runChecks: () => registry.run(),
		buildDebugText: (fullDetail) => buildPrismaDebugText(plugin, registry.run(), fullDetail),
		saveDebugFile: (text) => savePrismaDebugFile(plugin, text),
		logs: prismaLogsViewerProps(plugin),
		// The report re-runs the checks itself rather than being handed this
		// registry's rows: the two surfaces are opened seconds apart, and a report
		// that quietly carries a stale diagnosis is worse than one that has none.
		onCreateBugReport: () => openPrismaBugReport(plugin),
	});
}

/**
 * Puts the Doctor's redacted debug bundle (health checks plus recent logs) on the
 * clipboard in one step, so a phone user can paste it without opening anything.
 * Same text as the Doctor's Copy debug, built at the moment the command runs.
 */
export async function copyPrismaDebugBundle(plugin: CustomCalendarPlugin): Promise<void> {
	try {
		const text = buildPrismaDebugText(plugin, createPrismaHealthChecks(plugin).run(), false);
		await navigator.clipboard.writeText(text);
		new Notice(DOCTOR_COPY.copySuccess);
	} catch {
		new Notice(DOCTOR_COPY.copyFailure);
	}
}
