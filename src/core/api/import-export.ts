import type CustomCalendarPlugin from "../../main";
import { writeCalendarICS } from "../integrations/ics-export";
import { resolveBundle } from "./bundle-resolver";
import type { PrismaExportCalendarICSInput, PrismaExportCalendarICSResult } from "./types";

// The headless twins of the import/export windows: same defaults, same core, no UI.

const DEFAULT_TIMEZONE = "UTC";

export async function exportCalendarICS(
	plugin: CustomCalendarPlugin,
	input: PrismaExportCalendarICSInput = {}
): Promise<PrismaExportCalendarICSResult> {
	const bundle = resolveBundle(plugin, input.calendarId);
	if (!bundle) {
		return { success: false, filePath: null, eventCount: 0, error: "Planning system not found" };
	}

	return writeCalendarICS(plugin.app, {
		bundle,
		timezone: input.timezone ?? DEFAULT_TIMEZONE,
		excludeSkipped: input.excludeSkipped ?? true,
		filterExpression: input.filterExpression ?? "",
	});
}
