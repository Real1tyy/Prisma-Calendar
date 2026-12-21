import { describeError } from "@real1ty/obsidian-plugins";
import { TFile } from "obsidian";

import type CustomCalendarPlugin from "../../main";
import { writeCalendarICS } from "../integrations/ics-export";
import {
	filterImportedEvents,
	importEventsToCalendar,
	parseICSContent,
	type ImportedEvent,
} from "../integrations/ics-import";
import { resolveBundle } from "./bundle-resolver";
import type {
	PrismaExportCalendarICSInput,
	PrismaExportCalendarICSResult,
	PrismaImportCalendarICSInput,
	PrismaImportCalendarICSResult,
} from "./types";

// The headless twins of the import/export windows: same defaults, same core, no UI.

const DEFAULT_TIMEZONE = "UTC";
const PLANNING_SYSTEM_NOT_FOUND = "Planning system not found";

export async function exportCalendarICS(
	plugin: CustomCalendarPlugin,
	input: PrismaExportCalendarICSInput = {}
): Promise<PrismaExportCalendarICSResult> {
	const bundle = resolveBundle(plugin, input.calendarId);
	if (!bundle) {
		return { success: false, filePath: null, eventCount: 0, error: PLANNING_SYSTEM_NOT_FOUND };
	}

	return writeCalendarICS(plugin.app, {
		bundle,
		timezone: input.timezone ?? DEFAULT_TIMEZONE,
		excludeSkipped: input.excludeSkipped ?? true,
		filterExpression: input.filterExpression ?? "",
	});
}

function importFailure(error: string): PrismaImportCalendarICSResult {
	return { success: false, imported: 0, failed: 0, skipped: 0, error };
}

async function readICSSource(
	plugin: CustomCalendarPlugin,
	input: PrismaImportCalendarICSInput
): Promise<{ content: string } | { error: string }> {
	const { filePath, content } = input;
	if ((filePath === undefined) === (content === undefined)) {
		return { error: "Pass exactly one of filePath or content" };
	}
	if (content !== undefined) return { content };
	if (filePath === undefined) return { error: "Pass exactly one of filePath or content" };

	const file = plugin.app.vault.getAbstractFileByPath(filePath);
	if (!(file instanceof TFile)) return { error: `File not found: ${filePath}` };
	return { content: await plugin.app.vault.cachedRead(file) };
}

export async function importCalendarICS(
	plugin: CustomCalendarPlugin,
	input: PrismaImportCalendarICSInput
): Promise<PrismaImportCalendarICSResult> {
	const bundle = resolveBundle(plugin, input.calendarId);
	if (!bundle) return importFailure(PLANNING_SYSTEM_NOT_FOUND);

	const source = await readICSSource(plugin, input);
	if ("error" in source) return importFailure(source.error);

	const parsed = parseICSContent(source.content);
	if (!parsed.success) return importFailure(parsed.error?.message ?? "Failed to parse ICS file");

	const timezone = input.timezone ?? DEFAULT_TIMEZONE;
	let events: ImportedEvent[];
	try {
		events = filterImportedEvents(
			parsed.events,
			input.filterExpression ?? "",
			bundle.settingsStore.currentSettings,
			timezone
		);
	} catch (error) {
		return importFailure(describeError(error));
	}
	if (events.length === 0) return importFailure("No events match the filter");

	const { successCount, errorCount, skippedCount } = await importEventsToCalendar(plugin.app, bundle, events, timezone);
	return {
		success: errorCount === 0,
		imported: successCount,
		failed: errorCount,
		skipped: skippedCount,
		error: errorCount === 0 ? null : `${errorCount} event(s) failed to import — see the console`,
	};
}
