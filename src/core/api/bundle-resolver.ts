import { Notice } from "obsidian";

import type CustomCalendarPlugin from "../../main";
import type { CalendarBundle } from "../calendar-bundle";

// The only places that decide which bundle owns an id or a Prisma.md file; everything else
// goes through these (or the plugin's `getBundleById` / `getBundleForDataFile`, which delegate).

export function findBundleById(bundles: readonly CalendarBundle[], calendarId: string): CalendarBundle | null {
	return bundles.find((bundle) => bundle.calendarId === calendarId) ?? null;
}

/**
 * The bundle whose planning folder holds this `Prisma.md`. Calendars sharing a folder share
 * the file, and any of them can act on it, so the first match is as good as any; with no
 * match (a stray copy elsewhere) the first bundle is used.
 */
export function findBundleForDataFile(bundles: readonly CalendarBundle[], filePath: string): CalendarBundle | null {
	return bundles.find((bundle) => bundle.virtualEventStore.getFilePath() === filePath) ?? bundles.at(0) ?? null;
}

export function resolveBundle(plugin: CustomCalendarPlugin, calendarId?: string): CalendarBundle | null {
	if (plugin.calendarBundles.length === 0) {
		return null;
	}

	if (calendarId) {
		return plugin.getBundleById(calendarId);
	}

	const lastUsedCalendarId = plugin.lastUsedCalendarId;
	const lastUsedBundle = lastUsedCalendarId ? plugin.getBundleById(lastUsedCalendarId) : null;
	return lastUsedBundle ?? plugin.calendarBundles.at(0) ?? null;
}

export function resolveBundleOrNotice(plugin: CustomCalendarPlugin, calendarId?: string): CalendarBundle | null {
	const bundle = resolveBundle(plugin, calendarId);
	if (!bundle) {
		new Notice("No planning systems available");
		return null;
	}
	return bundle;
}

export async function withBundle<T>(
	plugin: CustomCalendarPlugin,
	calendarId: string | undefined,
	fallback: T,
	fn: (bundle: CalendarBundle) => Promise<T>
): Promise<T> {
	const bundle = resolveBundleOrNotice(plugin, calendarId);
	if (!bundle) return fallback;
	return fn(bundle);
}

export function isCalendarViewFocused(plugin: CustomCalendarPlugin): boolean {
	return plugin.calendarBundles.some((bundle) => bundle.viewRef.calendarComponent !== null);
}
