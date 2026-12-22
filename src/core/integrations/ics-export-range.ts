import { toLocalISOString } from "@real1ty/obsidian-plugins";
import { z } from "zod";

import { isTimedEvent, type CalendarEvent } from "../../types/calendar";
import { allDayEnd } from "../../utils/dates/all-day";
import { stripZ } from "../../utils/dates/iso";

export const EXPORT_TIME_RANGES = ["all", "today", "this-week", "this-month", "next-7-days", "next-30-days"] as const;

export type ExportTimeRange = (typeof EXPORT_TIME_RANGES)[number];

export const ExportTimeRangeSchema = z.enum(EXPORT_TIME_RANGES);

export const EXPORT_TIME_RANGE_LABELS: Record<ExportTimeRange, string> = {
	all: "All events",
	today: "Today",
	"this-week": "This week",
	"this-month": "This month",
	"next-7-days": "Next 7 days",
	"next-30-days": "Next 30 days",
};

export interface DateBounds {
	start: Date;
	end: Date;
}

function startOfLocalDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Computes half-open `[start, end)` local calendar bounds for an export time
 * range preset, or `null` for `"all"`. `this-week` aligns to `firstDayOfWeek`
 * (0 = Sunday .. 6 = Saturday) to match the calendar view.
 */
export function getExportTimeRangeBounds(
	timeRange: ExportTimeRange,
	now: Date = new Date(),
	firstDayOfWeek = 1
): DateBounds | null {
	const todayStart = startOfLocalDay(now);

	switch (timeRange) {
		case "all":
			return null;
		case "today":
			return { start: todayStart, end: addDays(todayStart, 1) };
		case "this-week": {
			const normalizedFirstDay = ((firstDayOfWeek % 7) + 7) % 7;
			const offset = (now.getDay() - normalizedFirstDay + 7) % 7;
			const start = addDays(todayStart, -offset);
			return { start, end: addDays(start, 7) };
		}
		case "this-month": {
			const start = new Date(now.getFullYear(), now.getMonth(), 1);
			const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
			return { start, end };
		}
		case "next-7-days":
			return { start: todayStart, end: addDays(todayStart, 7) };
		case "next-30-days":
			return { start: todayStart, end: addDays(todayStart, 30) };
	}
}

function normIso(iso: string): string {
	const stripped = stripZ(iso);
	if (stripped.length === 19) return stripped;
	if (stripped.length === 10) return `${stripped}T00:00:00`;
	return stripped.slice(0, 19);
}

/**
 * Checks whether an event overlaps `[bounds.start, bounds.end)` using the same
 * wall-clock normalization and exclusive all-day end rules as `EventStore`.
 */
export function isEventInExportTimeRange(event: CalendarEvent, bounds: DateBounds | null): boolean {
	if (!bounds) return true;

	const rangeStart = normIso(toLocalISOString(bounds.start));
	const rangeEnd = normIso(toLocalISOString(bounds.end));
	const start = normIso(event.start);

	if (isTimedEvent(event)) {
		const end = normIso(event.end);
		return start < rangeEnd && (end > rangeStart || start === rangeStart);
	}

	const end = normIso(allDayEnd(event.start, event.end));
	return start < rangeEnd && end > rangeStart;
}
