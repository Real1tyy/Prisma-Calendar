import type { Frontmatter } from "../types";
import { autoAssignCategories } from "../utils/events/matching";
import { assignListToFrontmatter } from "../utils/frontmatter/props";
import type { CalendarBundle } from "./calendar-bundle";

type AutoCategoryBundle = Pick<CalendarBundle, "settingsStore" | "categoryTracker"> & {
	plugin: Pick<CalendarBundle["plugin"], "isProEnabled">;
};

/**
 * The categories a title earns when the user types it into an event form or
 * the active-session name — one rule for both, gated on the name-match toggle
 * or a configured assignment preset (substring matching alone only refines
 * how those match).
 */
export function autoCategoriesForTitle(bundle: AutoCategoryBundle, title: string): string[] {
	const trimmed = title.trim();
	if (!trimmed) return [];
	const settings = bundle.settingsStore.currentSettings;
	if (!settings.autoAssignCategoryByName && settings.categoryAssignmentPresets.length === 0) return [];
	return autoAssignCategories(trimmed, settings, bundle.categoryTracker.getCategories(), bundle.plugin.isProEnabled);
}

function hasListValue(value: unknown): boolean {
	if (Array.isArray(value)) return value.length > 0;
	return typeof value === "string" ? value.trim() !== "" : value !== undefined && value !== null;
}

/**
 * Writes `categories` only when the note carries none — auto-assignment fills
 * a blank, it never overrides a choice the user already made.
 */
export function fillEmptyCategories(fm: Frontmatter, categoryProp: string, categories: string[]): boolean {
	if (!categoryProp || categories.length === 0 || hasListValue(fm[categoryProp])) return false;
	assignListToFrontmatter(fm, categoryProp, categories);
	return true;
}
