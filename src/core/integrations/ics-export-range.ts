import {
	addCalendarDays,
	calendarDayIndex,
	defineEnum,
	formatDateInputValue,
	parseDateInputValue,
	toLocalISOString,
	type EnumValue,
} from "@real1ty/obsidian-plugins";

import { isTimedEvent, type CalendarEvent } from "../../types/calendar";
import { allDayEnd } from "../../utils/dates/all-day";
import { stripZ } from "../../utils/dates/iso";

export interface DateBounds {
	start: Date | null;
	end: Date | null;
}

export interface InclusiveDateSpan {
	startDate: string;
	endDate: string;
}

export class InvalidExportDateRangeError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidExportDateRangeError";
	}
}

function startOfLocalDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export const EXPORT_TIME_RANGES = defineEnum({
	all: {
		label: "All events",
		bounds: (): DateBounds | null => null,
	},
	today: {
		label: "Today",
		bounds: (todayStart: Date): DateBounds => ({ start: todayStart, end: addDays(todayStart, 1) }),
	},
	"this-week": {
		label: "This week",
		bounds: (todayStart: Date, now: Date, firstDayOfWeek: number): DateBounds => {
			const normalizedFirstDay = ((firstDayOfWeek % 7) + 7) % 7;
			const offset = (now.getDay() - normalizedFirstDay + 7) % 7;
			const start = addDays(todayStart, -offset);
			return { start, end: addDays(start, 7) };
		},
	},
	"this-month": {
		label: "This month",
		bounds: (_todayStart: Date, now: Date): DateBounds => ({
			start: new Date(now.getFullYear(), now.getMonth(), 1),
			end: new Date(now.getFullYear(), now.getMonth() + 1, 1),
		}),
	},
	"next-7-days": {
		label: "Next 7 days",
		bounds: (todayStart: Date): DateBounds => ({ start: todayStart, end: addDays(todayStart, 7) }),
	},
	"next-30-days": {
		label: "Next 30 days",
		bounds: (todayStart: Date): DateBounds => ({ start: todayStart, end: addDays(todayStart, 30) }),
	},
});

export type ExportTimeRange = EnumValue<typeof EXPORT_TIME_RANGES>;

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
	return EXPORT_TIME_RANGES.entries[timeRange].bounds(startOfLocalDay(now), now, firstDayOfWeek);
}

/**
 * Converts a preset into inclusive `YYYY-MM-DD` start/end dates for UI date
 * pickers, or `null` for `"all"`.
 */
export function getPresetInclusiveDateSpan(
	timeRange: ExportTimeRange,
	now: Date = new Date(),
	firstDayOfWeek = 1
): InclusiveDateSpan | null {
	const bounds = getExportTimeRangeBounds(timeRange, now, firstDayOfWeek);
	if (!bounds?.start || !bounds.end) return null;
	return {
		startDate: formatDateInputValue(bounds.start),
		endDate: formatDateInputValue(addDays(bounds.end, -1)),
	};
}

/**
 * Converts optional inclusive `YYYY-MM-DD` custom bounds into half-open
 * `[start, end)` local calendar bounds. Throws `InvalidExportDateRangeError`
 * when a non-empty bound is malformed or `startDate > endDate`.
 */
export function getCustomDateRangeBounds(startDate?: string, endDate?: string): DateBounds | null {
	const trimmedStart = startDate?.trim() ?? "";
	const trimmedEnd = endDate?.trim() ?? "";
	if (!trimmedStart && !trimmedEnd) return null;

	const start = trimmedStart ? parseDateInputValue(trimmedStart) : null;
	if (trimmedStart && !start) {
		throw new InvalidExportDateRangeError(`Invalid startDate "${trimmedStart}" — expected YYYY-MM-DD`);
	}

	const endDay = trimmedEnd ? parseDateInputValue(trimmedEnd) : null;
	if (trimmedEnd && !endDay) {
		throw new InvalidExportDateRangeError(`Invalid endDate "${trimmedEnd}" — expected YYYY-MM-DD`);
	}

	if (start && endDay && start > endDay) {
		throw new InvalidExportDateRangeError("startDate must be on or before endDate");
	}

	return {
		start,
		end: endDay ? addDays(endDay, 1) : null,
	};
}

function normIso(iso: string): string {
	const stripped = stripZ(iso);
	if (stripped.length === 19) return stripped;
	if (stripped.length === 10) return `${stripped}T00:00:00`;
	return stripped.slice(0, 19);
}

function getEventInclusiveDateSpan(event: CalendarEvent): { minDate: string; maxDate: string } | null {
	const startNorm = normIso(event.start);
	const startDay = startNorm.slice(0, 10);
	if (calendarDayIndex(startDay) === null) return null;

	if (isTimedEvent(event)) {
		const endNorm = normIso(event.end);
		const rawEndDay = endNorm.slice(0, 10);
		if (calendarDayIndex(rawEndDay) === null) return { minDate: startDay, maxDate: startDay };
		const endsAtMidnight = endNorm.slice(11, 19) === "00:00:00" && rawEndDay > startDay;
		const lastDay = endsAtMidnight ? (addCalendarDays(rawEndDay, -1) ?? rawEndDay) : rawEndDay;
		return { minDate: startDay, maxDate: lastDay < startDay ? startDay : lastDay };
	}

	const exclusiveEndDay = normIso(allDayEnd(event.start, event.end)).slice(0, 10);
	const lastDay = addCalendarDays(exclusiveEndDay, -1) ?? startDay;
	return { minDate: startDay, maxDate: lastDay < startDay ? startDay : lastDay };
}

/**
 * Computes the earliest start day and latest inclusive end day across `events`,
 * or `null` when no valid dated events are present.
 */
export function getEventsDateAxisBounds(events: readonly CalendarEvent[]): { minDate: string; maxDate: string } | null {
	let minDate: string | null = null;
	let maxDate: string | null = null;

	for (const event of events) {
		const span = getEventInclusiveDateSpan(event);
		if (!span) continue;
		if (minDate === null || span.minDate < minDate) minDate = span.minDate;
		if (maxDate === null || span.maxDate > maxDate) maxDate = span.maxDate;
	}

	return minDate !== null && maxDate !== null ? { minDate, maxDate } : null;
}

/**
 * Checks whether an event overlaps `[bounds.start, bounds.end)` using the same
 * wall-clock normalization and exclusive all-day end rules as `EventStore`.
 */
export function isEventInExportTimeRange(event: CalendarEvent, bounds: DateBounds | null): boolean {
	if (!bounds || (!bounds.start && !bounds.end)) return true;

	const rangeStart = bounds.start ? normIso(toLocalISOString(bounds.start)) : null;
	const rangeEnd = bounds.end ? normIso(toLocalISOString(bounds.end)) : null;
	const start = normIso(event.start);

	if (rangeEnd && start >= rangeEnd) return false;
	if (!rangeStart) return true;

	if (isTimedEvent(event)) {
		const end = normIso(event.end);
		return end > rangeStart || start === rangeStart;
	}

	const end = normIso(allDayEnd(event.start, event.end));
	return end > rangeStart;
}
