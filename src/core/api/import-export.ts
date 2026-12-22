import { describeError } from "@real1ty/obsidian-plugins";
import { Notice, TFile } from "obsidian";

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

/**
 * A failure is also shown, not only returned: the `obsidian://` gateway drops the result, so
 * without this a link-driven run that did nothing would be invisible. Success stays quiet so a
 * scheduled script does not pop a notice on every run.
 */
function showFailure<T extends { success: boolean; error: string | null }>(operation: string, result: T): T {
	if (!result.success && result.error) new Notice(`Prisma Calendar: ${operation} failed — ${result.error}`);
	return result;
}

export async function exportCalendarICS(
	plugin: CustomCalendarPlugin,
	input: PrismaExportCalendarICSInput = {}
): Promise<PrismaExportCalendarICSResult> {
	return showFailure("export", await runExport(plugin, input));
}

async function runExport(
	plugin: CustomCalendarPlugin,
	input: PrismaExportCalendarICSInput
): Promise<PrismaExportCalendarICSResult> {
	const bundle = resolveBundle(plugin, input.calendarId);
	if (!bundle) {
		return { success: false, filePath: null, eventCount: 0, error: PLANNING_SYSTEM_NOT_FOUND };
	}

	return writeCalendarICS(plugin.app, {
		bundle,
		timezone: input.timezone ?? DEFAULT_TIMEZONE,
		excludeSkipped: input.excludeSkipped ?? true,
		timeRange: input.timeRange ?? "all",
		...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
		...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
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
	return showFailure("import", await runImport(plugin, input));
}

async function runImport(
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
