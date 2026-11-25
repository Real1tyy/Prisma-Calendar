import {
	calculateDuration,
	formatDurationHumanReadable,
	formatLocaleMonthDay,
	formatLocaleShortDate,
	formatLocaleShortDateTime,
	formatLocaleTimeHm,
	intoDate,
	isNotEmpty,
	toDisplayLink,
} from "@real1ty/obsidian-plugins";
import { DateTime } from "luxon";

import type { Frontmatter } from "../types";
import { isAllDayEvent, isTimedEvent, type CalendarEvent, type CalendarEventData } from "../types/calendar";
import type { SingleCalendarConfig } from "../types/settings";
import { lastAllDayDate } from "./dates/all-day";
import { stripZ } from "./dates/iso";
import { cleanupTitle } from "./events/naming";
import { extractPropertyText, getDisplayProperties } from "./frontmatter/display";
import { getInternalProperties } from "./frontmatter/props";

export function formatAllDayDateRange(start: Date, end: Date | null, formatDate: (date: Date) => string): string {
	const first = formatDate(start);
	if (!end) return first;
	const last = lastAllDayDate(end);
	return last > start ? `${first} – ${formatDate(last)}` : first;
}

export function formatEventTimeInfo(event: CalendarEvent): string {
	const startTime = DateTime.fromISO(event.start);
	if (isAllDayEvent(event)) {
		return `All Day - ${formatAllDayDateRange(startTime.toJSDate(), event.end ? DateTime.fromISO(event.end).toJSDate() : null, (date) => DateTime.fromJSDate(date).toFormat("MMM d, yyyy"))}`;
	}
	const endTime = isTimedEvent(event) ? DateTime.fromISO(event.end) : null;
	if (endTime && endTime > startTime) {
		const durationText = formatDurationHumanReadable(startTime, endTime);
		return `${startTime.toFormat("MMM d, yyyy - h:mm a")} (${durationText})`;
	}
	return startTime.toFormat("MMM d, yyyy - h:mm a");
}

/**
 * Formats a date/datetime for HTML datetime-local input fields.
 * Includes seconds so stopwatch saves preserve full precision.
 * NOTE: This version accepts string | Date (unlike the shared version which is string-only).
 */
export function formatDateTimeForInput(dateInput: string | Date): string {
	const dateStr = typeof dateInput === "string" ? stripZ(dateInput) : dateInput;
	const date = intoDate(dateStr);
	if (!date) throw new Error("Invalid date input");

	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	const hours = String(date.getHours()).padStart(2, "0");
	const minutes = String(date.getMinutes()).padStart(2, "0");
	const seconds = String(date.getSeconds()).padStart(2, "0");
	return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

/**
 * Formats a date for HTML date input fields.
 * Strips Z suffix to treat as local time and returns YYYY-MM-DD format.
 */
export function formatDateOnly(dateInput: string | Date): string {
	const dateStr = typeof dateInput === "string" ? stripZ(dateInput) : dateInput;
	const date = intoDate(dateStr);
	if (!date) throw new Error("Invalid date input");

	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function formatDateTimeDisplay(dateInput: string | Date): string {
	const dateStr = typeof dateInput === "string" ? stripZ(dateInput) : dateInput;
	const date = intoDate(dateStr);
	if (!date) return typeof dateInput === "string" ? dateInput : "";
	return formatLocaleShortDateTime(date);
}

export function formatDateOnlyDisplay(dateInput: string | Date): string {
	const dateStr = typeof dateInput === "string" ? stripZ(dateInput) : dateInput;
	const date = intoDate(dateStr);
	if (!date) return typeof dateInput === "string" ? dateInput : "";
	return formatLocaleShortDate(date);
}

function formatEventDateSuffix(start: Date, end: Date | null, allDay: boolean, locale: string): string {
	if (allDay) {
		return ` - ${formatAllDayDateRange(start, end, (date) =>
			date.toLocaleDateString(locale, {
				weekday: "short",
				month: "short",
				day: "numeric",
				year: "numeric",
			})
		)}`;
	}

	const startStr = formatLocaleTimeHm(start, locale);
	if (end) {
		const endStr = formatLocaleTimeHm(end, locale);
		const duration = calculateDuration(start, end);
		return ` - ${startStr} - ${endStr} (${duration})`;
	}
	return ` - ${startStr}`;
}

export function buildEventTooltip(
	event: CalendarEvent | CalendarEventData,
	settings: Pick<SingleCalendarConfig, "frontmatterDisplayProperties" | "frontmatterDisplayPropertiesAllDay" | "locale">
): string {
	const title = event.title;
	const meta = "meta" in event ? event.meta : (event.extendedProps.frontmatterDisplayData ?? {});
	const start = "ref" in event ? new Date(event.start) : event.start;
	const end = "ref" in event ? (event.end ? new Date(event.end) : null) : event.end;
	const allDay = "ref" in event ? event.type === "allDay" : event.allDay;

	if (!start) return cleanupTitle(title);

	const tooltipParts: string[] = [cleanupTitle(title) + formatEventDateSuffix(start, end, allDay, settings.locale)];
	const displayProps = allDay ? settings.frontmatterDisplayPropertiesAllDay : settings.frontmatterDisplayProperties;
	for (const [prop, value] of getDisplayProperties(meta, displayProps)) {
		tooltipParts.push(`${prop}: ${extractPropertyText(value)}`);
	}
	return tooltipParts.join("\n");
}

export function categorizeProperties(
	frontmatter: Frontmatter,
	settings: SingleCalendarConfig,
	allDay?: boolean
): {
	displayProperties: [string, unknown][];
	otherProperties: [string, unknown][];
} {
	const displayPropertiesList = allDay
		? settings.frontmatterDisplayPropertiesAllDay
		: settings.frontmatterDisplayProperties;
	// Exactly what the calendar tile shows: the configured list, in its order,
	// including a property Prisma also manages (Location, Participants…).
	const displayProperties = getDisplayProperties(frontmatter, displayPropertiesList);
	const displayPropertyKeys = new Set(displayPropertiesList);
	const internalProperties = getInternalProperties(settings);

	const otherProperties: [string, unknown][] = [];
	for (const [key, value] of Object.entries(frontmatter)) {
		if (displayPropertyKeys.has(key) || internalProperties.has(key) || !isNotEmpty(value)) continue;
		if (settings.skipUnderscoreProperties && key.startsWith("_")) continue;
		otherProperties.push([key, value]);
	}

	return { displayProperties, otherProperties };
}

export interface EventDisplayItem {
	name: string;
	displayName: string;
	color: string;
	rightLabel: string;
	tooltip: string;
}

export function formatEventDateLabel(event: CalendarEvent): string {
	const startDate = new Date(event.start);
	const date = formatLocaleMonthDay(startDate);
	return isTimedEvent(event)
		? `${date} ${formatLocaleTimeHm(startDate, undefined, { hour12: false })}`
		: `${date} · all-day`;
}

export function mapEventsToDisplayItems(events: CalendarEvent[], defaultColor: string): EventDisplayItem[] {
	return events.map((event) => ({
		name: toDisplayLink(event.ref.filePath),
		displayName: cleanupTitle(event.title),
		color: event.color ?? defaultColor,
		rightLabel: formatEventDateLabel(event),
		tooltip: event.ref.filePath,
	}));
}
