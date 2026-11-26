import { DateTime } from "luxon";
import { z } from "zod";

import type { CalendarEvent } from "../../types/calendar";

export const ReflectionScopeSchema = z.enum(["both", "timed", "allDay"]);
export type ReflectionScope = z.infer<typeof ReflectionScopeSchema>;

export const REFLECTION_SCOPE_LABELS: Record<ReflectionScope, string> = {
	both: "Both",
	timed: "Timed",
	allDay: "All-day",
};

/**
 * Where the cursor lands once the day's events are known: an explicit index, or
 * the first/last event when stepping into a day whose event count is not yet
 * loaded. Resolved against the live list on every render, so a list that
 * shrinks under the cursor clamps instead of pointing past the end.
 */
export type ReflectionTarget = number | "first" | "last";

export interface ReflectionCursor {
	/** Wall-clock calendar day, `yyyy-MM-dd`. */
	day: string;
	target: ReflectionTarget;
}

export type ReflectionDirection = "prev" | "next";

/**
 * Only notes the user wrote count: virtual occurrences (recurring instances,
 * holidays, manual virtual events) have no per-occurrence body to reflect on.
 */
export function filterReflectionEvents(events: readonly CalendarEvent[], scope: ReflectionScope): CalendarEvent[] {
	return events.filter((event) => {
		if (event.virtualKind !== "none" || event.skipped) return false;
		if (scope === "timed") return event.type === "timed";
		if (scope === "allDay") return event.type === "allDay";
		return true;
	});
}

/** Index into a list of `count` events, or -1 when the day is empty. */
export function resolveReflectionIndex(target: ReflectionTarget, count: number): number {
	if (count === 0) return -1;
	if (target === "first") return 0;
	if (target === "last") return count - 1;
	return Math.min(Math.max(target, 0), count - 1);
}

export function shiftDay(day: string, days: number): string {
	return DateTime.fromISO(day).plus({ days }).toISODate() ?? day;
}

/** Steps within the day, rolling into the adjacent day past either end. */
export function stepReflectionCursor(
	cursor: ReflectionCursor,
	direction: ReflectionDirection,
	count: number
): ReflectionCursor {
	const index = resolveReflectionIndex(cursor.target, count);
	if (direction === "next") {
		if (index !== -1 && index < count - 1) return { day: cursor.day, target: index + 1 };
		return { day: shiftDay(cursor.day, 1), target: "first" };
	}
	if (index > 0) return { day: cursor.day, target: index - 1 };
	return { day: shiftDay(cursor.day, -1), target: "last" };
}

/** Half-open wall-clock bounds of a day, in the shape `EventStore.getEvents` takes. */
export function reflectionDayRange(day: string): { start: string; end: string } {
	return { start: `${day}T00:00:00`, end: `${shiftDay(day, 1)}T00:00:00` };
}

/** The calendar's visible interval as wall-clock days, `end` exclusive. */
export interface ReflectionInterval {
	start: string;
	end: string;
}

export function reflectionIntervalRange(interval: ReflectionInterval): { start: string; end: string } {
	return { start: `${interval.start}T00:00:00`, end: `${interval.end}T00:00:00` };
}

export function intervalIncludes(interval: ReflectionInterval, day: string): boolean {
	return interval.start <= day && day < interval.end;
}

/**
 * The day Reflection opens on for a calendar interval that does not include
 * today (one that does opens on today): the day of its first event in scope,
 * or the interval's first day when it has none. An event that
 * began before the interval (a multi-day all-day event) counts from its start.
 */
export function firstReflectionDay(
	events: readonly CalendarEvent[],
	scope: ReflectionScope,
	interval: ReflectionInterval
): string {
	const days = filterReflectionEvents(events, scope)
		.map((event) => DateTime.fromISO(event.start).toISODate())
		.filter((day): day is string => day !== null)
		.sort();
	const first = days[0];
	return first && first > interval.start ? first : interval.start;
}
