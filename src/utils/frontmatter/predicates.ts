import { parseAsLocalDate, toSafeString } from "@real1ty/obsidian-plugins";

import type { Frontmatter, SingleCalendarConfig } from "../../types";
import { buildEventSchemaInput, resolveAllDaySpan, resolveTemporalKind } from "../../types/event-schemas";
import { allDayEnd } from "../dates/all-day";

/**
 * Decides whether a file-change observer should auto-mark an event as done.
 *
 * CRITICAL PROTECTION: Don't mark source recurring events as done.
 * Source recurring events (identified by the presence of rruleProp) are templates
 * that generate virtual and physical instances. Marking them as done would:
 * 1. Break the recurring event system
 * 2. Prevent generation of future instances
 * 3. Cause all instances to appear as "done" since they inherit from the source
 */
export const shouldEventBeMarkedAsDone = (frontmatter: Frontmatter, settings: SingleCalendarConfig): boolean => {
	if (!settings.markPastInstancesAsDone) return false;
	if (frontmatter[settings.rruleProp]) return false;
	if (frontmatter[settings.statusProperty] === settings.doneValue) return false;
	return isEventPastFromFrontmatter(frontmatter, settings);
};

const frontmatterValueAsLocalDate = (value: unknown): Date | null => {
	const raw = toSafeString(value);
	return raw ? parseAsLocalDate(raw) : null;
};

/** How the parser renders this frontmatter — the one rule every reader and writer must agree with. */
export const temporalKindOf = (
	frontmatter: Frontmatter,
	settings: SingleCalendarConfig
): ReturnType<typeof resolveTemporalKind> =>
	resolveTemporalKind(buildEventSchemaInput({ filePath: "", folder: "", frontmatter }, settings));

export const isAllDayFrontmatter = (frontmatter: Frontmatter, settings: SingleCalendarConfig): boolean =>
	temporalKindOf(frontmatter, settings) === "allDay";

/** The days the parser gives an all-day note, or null when it is not one. */
export const allDaySpanOf = (
	frontmatter: Frontmatter,
	settings: SingleCalendarConfig
): { start: string; end?: string } | null =>
	resolveAllDaySpan(buildEventSchemaInput({ filePath: "", folder: "", frontmatter }, settings));

/**
 * The property holding an all-day event's first day: Start Day, or Start Date
 * when the date pair stands in for an empty day pair — so writes move the
 * property the parser reads.
 */
export const allDayStartProp = (frontmatter: Frontmatter, settings: SingleCalendarConfig): string =>
	frontmatter[settings.startDayProp] ? settings.startDayProp : settings.startDateProp;

/**
 * Returns true when the event represented by the given frontmatter is entirely in the past.
 * All-day events use their exclusive end day; timed events use the End property.
 */
export const isEventPastFromFrontmatter = (frontmatter: Frontmatter, settings: SingleCalendarConfig): boolean => {
	const span = allDaySpanOf(frontmatter, settings);
	if (span) return (parseAsLocalDate(allDayEnd(span.start, span.end))?.getTime() ?? Infinity) <= Date.now();
	const end = frontmatterValueAsLocalDate(frontmatter[settings.endDateProp]);
	return end !== null && end < new Date();
};

/**
 * Checks if an event is a physical recurring event (has rruleId and instanceDate, but no rrule).
 */
export const isPhysicalRecurringEvent = (
	frontmatter: Frontmatter | undefined,
	rruleIdProp: string,
	rruleProp: string,
	instanceDateProp: string
): boolean => {
	if (!frontmatter) return false;
	return Boolean(frontmatter[rruleIdProp] && frontmatter[instanceDateProp] && !frontmatter[rruleProp]);
};
