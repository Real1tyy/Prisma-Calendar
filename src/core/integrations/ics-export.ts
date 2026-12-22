import {
	extractContentAfterFrontmatter,
	getFilenameFromPath,
	serializeFrontmatterValue,
	toUnicodeSlug,
} from "@real1ty/obsidian-plugins";
import ICAL from "ical.js";
import { Notice, TFile, type App } from "obsidian";

import { isAllDayEvent, type CalendarEvent } from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import { allDayEnd } from "../../utils/dates/all-day";
import { appendZ } from "../../utils/dates/iso";
import { extractZettelId, PHYSICAL_INSTANCE_PATTERN, removeZettelId } from "../../utils/events/zettel-id";
import { compileFrontmatterFilter, InvalidFilterExpressionError } from "../../utils/filters/logic";
import { log } from "../logging";
import {
	EXPORT_TIME_RANGES,
	getCustomDateRangeBounds,
	getEventsDateAxisBounds,
	getExportTimeRangeBounds,
	getPresetInclusiveDateSpan,
	InvalidExportDateRangeError,
	isEventInExportTimeRange,
	type ExportTimeRange,
} from "./ics-export-range";

export {
	EXPORT_TIME_RANGES,
	getCustomDateRangeBounds,
	getEventsDateAxisBounds,
	getExportTimeRangeBounds,
	getPresetInclusiveDateSpan,
	InvalidExportDateRangeError,
	isEventInExportTimeRange,
	type ExportTimeRange,
};

interface NotificationSettings {
	minutesBeforeProp?: string | undefined;
	defaultMinutesBefore?: number | undefined;
	daysBeforeProp?: string | undefined;
	defaultDaysBefore?: number | undefined;
}

export interface ICSExportOptions {
	calendarName: string;
	vaultName: string;
	timezone: string;
	noteContents: Map<string, string>;
	categoryProp: string;
	locationProp: string;
	participantsProp: string;
	notifications: NotificationSettings;
	/** Property names that are already exported via standard ICS fields and should be excluded from X-PRISMA-FM-* */
	excludeProps: {
		startDateProp: string;
		endDateProp: string;
		startDayProp: string;
		endDayProp: string;
		allDayProp: string;
		titleProp?: string | undefined;
		calendarTitleProp?: string | undefined;
	};
}

interface ICSExportResult {
	success: boolean;
	content?: string;
	error?: Error;
}

/**
 * Derive the ICAL.Time used ONLY for the event's record-metadata fields:
 * DTSTAMP, CREATED, LAST-MODIFIED. Per RFC 5545 those describe *the iCal record*
 * (when it was generated / first created / last revised) — they are NOT the
 * event's actual time. The event's real hour/minute is in DTSTART / DTEND,
 * which come from `event.start` / `event.end` and are untouched by this code.
 *
 * Why derive it from the filename at all? Stability across re-exports. The
 * zettel-id timestamp gives us a deterministic value, so re-exporting the same
 * calendar produces byte-identical ICS — external tools (and `git diff`) treat
 * unchanged DTSTAMP as "nothing to re-sync." `ICAL.Time.now()` would shift on
 * every export and force unnecessary churn downstream.
 *
 * Two filename shapes show up here:
 *  - `Title-YYYYMMDDHHMMSS.md` (regular events) — trailing 14 digits are a real
 *    timestamp from `generateZettelId()`. Parse it.
 *  - `Title YYYY-MM-DD-HASH.md` (physical recurring instances) — trailing 14
 *    digits are a deterministic *hash* from `hashRRuleIdToZettelFormat()`, NOT
 *    a timestamp. Parsing it as one can produce year=0 etc., which
 *    `ICAL.Time.toString()` doesn't zero-pad → malformed `DTSTAMP:0-04-27T...Z`
 *    lines that crash every downstream parser (including ours on re-import).
 *
 * For the physical-instance case we use the embedded `YYYY-MM-DD` (the
 * occurrence date) at midnight UTC. It's stable across re-exports and tied to
 * the occurrence, which is the closest meaningful value we have. Using
 * `ICAL.Time.now()` would also be correct — just less stable.
 */
function deriveCreatedICALTime(filePath: string): ICAL.Time {
	const basename = getFilenameFromPath(filePath).replace(/\.md$/, "");

	const physicalInstanceMatch = basename.match(PHYSICAL_INSTANCE_PATTERN);
	if (physicalInstanceMatch) {
		const [, , instanceDate] = physicalInstanceMatch;
		const [y, m, d] = instanceDate.split("-").map((s) => Number.parseInt(s, 10));
		return new ICAL.Time(
			{ year: y, month: m, day: d, hour: 0, minute: 0, second: 0, isDate: false },
			ICAL.Timezone.utcTimezone
		);
	}

	return zettelIdToICALTime(extractZettelId(basename));
}

/**
 * Parse a 14-digit YYYYMMDDHHMMSS zettelId into an ICAL.Time. Only meaningful
 * for real timestamp zettels (those produced by `generateZettelId()`) — callers
 * must filter out hashed zettels first (see `deriveCreatedICALTime`).
 */
function zettelIdToICALTime(zettelId: string | null): ICAL.Time {
	if (!zettelId || zettelId.length !== 14) {
		return ICAL.Time.now();
	}

	const year = Number.parseInt(zettelId.slice(0, 4), 10);
	const month = Number.parseInt(zettelId.slice(4, 6), 10);
	const day = Number.parseInt(zettelId.slice(6, 8), 10);
	const hour = Number.parseInt(zettelId.slice(8, 10), 10);
	const minute = Number.parseInt(zettelId.slice(10, 12), 10);
	const second = Number.parseInt(zettelId.slice(12, 14), 10);

	if ([year, month, day, hour, minute, second].some(Number.isNaN)) {
		return ICAL.Time.now();
	}

	return new ICAL.Time({ year, month, day, hour, minute, second, isDate: false }, ICAL.Timezone.utcTimezone);
}

function dateToICALTime(date: Date, allDay: boolean, timezone?: ICAL.Timezone): ICAL.Time {
	if (allDay) {
		return new ICAL.Time(
			{
				year: date.getUTCFullYear(),
				month: date.getUTCMonth() + 1,
				day: date.getUTCDate(),
				isDate: true,
			},
			ICAL.Timezone.utcTimezone
		);
	}

	const time = ICAL.Time.fromJSDate(date, true);
	if (timezone && timezone !== ICAL.Timezone.utcTimezone) {
		time.zone = timezone;
	}
	return time;
}

function generateObsidianURI(vaultName: string, filePath: string): string {
	const encodedVault = encodeURIComponent(vaultName);
	const encodedFile = encodeURIComponent(filePath.replace(/\.md$/, ""));
	return `obsidian://open?vault=${encodedVault}&file=${encodedFile}`;
}

function createVAlarm(triggerMinutes: number): ICAL.Component {
	const valarm = new ICAL.Component("valarm");
	valarm.addPropertyWithValue("action", "DISPLAY");
	valarm.addPropertyWithValue("description", "Reminder");

	const roundedMinutes = Math.round(triggerMinutes);
	const duration = new ICAL.Duration({ minutes: roundedMinutes, isNegative: true });
	valarm.addPropertyWithValue("trigger", duration);

	return valarm;
}

function getNotificationMinutes(event: CalendarEvent, notifications?: NotificationSettings): number | null {
	if (!notifications) return null;

	if (isAllDayEvent(event)) {
		if (event.metadata.daysBefore !== undefined) {
			return Math.round(event.metadata.daysBefore * 24 * 60);
		}
		if (notifications.defaultDaysBefore !== undefined) {
			return Math.round(notifications.defaultDaysBefore * 24 * 60);
		}
	} else {
		if (event.metadata.minutesBefore !== undefined) {
			return Math.round(event.metadata.minutesBefore);
		}
		if (notifications.defaultMinutesBefore !== undefined) {
			return Math.round(notifications.defaultMinutesBefore);
		}
	}

	return null;
}

function parsedEventToVEvent(
	event: CalendarEvent,
	options: ICSExportOptions,
	timezone?: ICAL.Timezone
): ICAL.Component {
	const vevent = new ICAL.Component("vevent");

	const createdTime = deriveCreatedICALTime(event.ref.filePath);
	const strippedTitle = removeZettelId(event.title);

	vevent.addPropertyWithValue("uid", event.id);
	vevent.addPropertyWithValue("dtstamp", createdTime);
	vevent.addPropertyWithValue("created", createdTime);
	vevent.addPropertyWithValue("last-modified", createdTime);
	vevent.addPropertyWithValue("summary", strippedTitle);

	// Internal ISO strings have no Z suffix (local-time-as-UTC convention).
	// Append Z so `new Date()` interprets them as UTC, not browser-local time.
	const startDate = new Date(appendZ(event.start));
	const dtstart = dateToICALTime(startDate, event.allDay, timezone);
	vevent.addPropertyWithValue("dtstart", dtstart);

	// Every exported event gets an explicit DTEND; a single-day all-day event resolves to the next day.
	const end = isAllDayEvent(event) ? allDayEnd(event.start, event.end) : event.end;
	const dtend = dateToICALTime(new Date(appendZ(end)), event.allDay, timezone);
	vevent.addPropertyWithValue("dtend", dtend);

	const noteContent = options.noteContents.get(event.ref.filePath);
	if (noteContent) {
		vevent.addPropertyWithValue("description", noteContent);
	}

	const categories = event.metadata.categories ?? [];
	if (categories.length > 0) {
		vevent.addPropertyWithValue("categories", categories.join(","));
	}

	if (event.metadata.location && event.metadata.location.trim()) {
		vevent.addPropertyWithValue("location", event.metadata.location);
	}

	if (event.metadata.participants && event.metadata.participants.length > 0) {
		for (const participant of event.metadata.participants) {
			const attendeeProp = new ICAL.Property("attendee");
			attendeeProp.setValue(`mailto:${participant}`);
			attendeeProp.setParameter("cn", participant);
			attendeeProp.setParameter("role", "REQ-PARTICIPANT");
			vevent.addProperty(attendeeProp);
		}
	}

	const notificationMinutes = getNotificationMinutes(event, options.notifications);
	if (notificationMinutes !== null) {
		const valarm = createVAlarm(notificationMinutes);
		vevent.addSubcomponent(valarm);
	}

	vevent.addPropertyWithValue("url", generateObsidianURI(options.vaultName, event.ref.filePath));
	vevent.addPropertyWithValue("x-prisma-file", event.ref.filePath);
	vevent.addPropertyWithValue("x-prisma-vault", options.vaultName);

	// Export additional frontmatter as X-PRISMA-FM-* properties for round-trip preservation
	// Excludes: standard ICS fields, empty arrays, and internal parser metadata
	{
		const excludedProps = new Set<string>([
			// Standard ICS field properties
			options.excludeProps.startDateProp,
			options.excludeProps.endDateProp,
			options.excludeProps.startDayProp,
			options.excludeProps.allDayProp,
			options.categoryProp,
			options.locationProp,
			options.participantsProp,
			// Internal parser metadata (added by event-schemas, not user frontmatter).
			// originalStart/End/Date are legacy parser shadow copies — kept here so
			// any older frontmatter that still carries them stays excluded.
			"folder",
			"isAllDay",
			"originalStart",
			"originalEnd",
			"originalDate",
		]);

		if (options.excludeProps.titleProp) excludedProps.add(options.excludeProps.titleProp);
		if (options.excludeProps.calendarTitleProp) excludedProps.add(options.excludeProps.calendarTitleProp);
		if (options.notifications.minutesBeforeProp) excludedProps.add(options.notifications.minutesBeforeProp);
		if (options.notifications.daysBeforeProp) excludedProps.add(options.notifications.daysBeforeProp);

		for (const [key, value] of Object.entries(event.meta)) {
			if (value === undefined || value === null) continue;
			if (excludedProps.has(key)) continue;
			if (Array.isArray(value) && value.length === 0) continue;

			const sanitizedKey = key.toLowerCase().replace(/[^a-z0-9-]/g, "-");
			const propName = `x-prisma-fm-${sanitizedKey}`;
			const serialized = serializeFrontmatterValue(value);

			const prop = new ICAL.Property(propName);
			prop.setParameter("original", key);
			prop.setValue(serialized);
			vevent.addProperty(prop);
		}
	}

	return vevent;
}

export function createICSFromEvents(events: CalendarEvent[], options: ICSExportOptions): ICSExportResult {
	if (events.length === 0) {
		return {
			success: false,
			error: new Error("No events to export"),
		};
	}

	try {
		const vcalendar = new ICAL.Component("vcalendar");
		vcalendar.addPropertyWithValue("version", "2.0");
		vcalendar.addPropertyWithValue("prodid", `-//${options.calendarName}//Prisma Calendar//EN`);
		vcalendar.addPropertyWithValue("calscale", "GREGORIAN");
		vcalendar.addPropertyWithValue("method", "PUBLISH");
		vcalendar.addPropertyWithValue("x-wr-calname", options.calendarName);

		let timezone: ICAL.Timezone | undefined;
		if (options.timezone && options.timezone !== "UTC") {
			vcalendar.addPropertyWithValue("x-wr-timezone", options.timezone);
			timezone = new ICAL.Timezone({ tzid: options.timezone });
		}

		for (const event of events) {
			const vevent = parsedEventToVEvent(event, options, timezone);
			vcalendar.addSubcomponent(vevent);
		}

		return {
			success: true,
			content: vcalendar.toString(),
		};
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error : new Error(String(error)),
		};
	}
}

export function generateICSFilename(calendarName: string): string {
	const sanitizedName = toUnicodeSlug(calendarName) || "calendar";
	const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
	return `${sanitizedName}-export-${timestamp}.ics`;
}

interface TimezoneInfo {
	id: string;
	label: string;
}

/**
 * Common timezones for use in ICS export and CalDAV sync settings.
 *
 * Covers every standard UTC offset from UTC-12 to UTC+14 (including the
 * half-hour and 45-minute zones) via a representative IANA zone, so a user in
 * any region can pick an accurate zone. The `(UTC±N)` label shows each zone's
 * standard-time offset; the IANA id is what drives conversion, so DST is
 * resolved correctly per zone. "UTC" stays pinned first as the neutral default.
 */
export const COMMON_TIMEZONES: TimezoneInfo[] = [
	{ id: "UTC", label: "UTC" },
	{ id: "Etc/GMT+12", label: "Baker Island (UTC-12)" },
	{ id: "Pacific/Pago_Pago", label: "Pacific/Pago_Pago (UTC-11)" },
	{ id: "Pacific/Honolulu", label: "Pacific/Honolulu (UTC-10)" },
	{ id: "Pacific/Marquesas", label: "Pacific/Marquesas (UTC-9:30)" },
	{ id: "America/Anchorage", label: "America/Anchorage (UTC-9)" },
	{ id: "America/Los_Angeles", label: "America/Los_Angeles (UTC-8)" },
	{ id: "America/Denver", label: "America/Denver (UTC-7)" },
	{ id: "America/Chicago", label: "America/Chicago (UTC-6)" },
	{ id: "America/New_York", label: "America/New_York (UTC-5)" },
	{ id: "America/Halifax", label: "America/Halifax (UTC-4)" },
	{ id: "America/St_Johns", label: "America/St. John's (UTC-3:30)" },
	{ id: "America/Sao_Paulo", label: "America/São Paulo (UTC-3)" },
	{ id: "Atlantic/South_Georgia", label: "Atlantic/South Georgia (UTC-2)" },
	{ id: "Atlantic/Azores", label: "Atlantic/Azores (UTC-1)" },
	{ id: "Europe/London", label: "Europe/London (UTC)" },
	{ id: "Europe/Paris", label: "Europe/Paris (UTC+1)" },
	{ id: "Europe/Berlin", label: "Europe/Berlin (UTC+1)" },
	{ id: "Europe/Prague", label: "Europe/Prague (UTC+1)" },
	{ id: "Europe/Athens", label: "Europe/Athens (UTC+2)" },
	{ id: "Europe/Moscow", label: "Europe/Moscow (UTC+3)" },
	{ id: "Asia/Tehran", label: "Asia/Tehran (UTC+3:30)" },
	{ id: "Asia/Dubai", label: "Asia/Dubai (UTC+4)" },
	{ id: "Asia/Kabul", label: "Asia/Kabul (UTC+4:30)" },
	{ id: "Asia/Karachi", label: "Asia/Karachi (UTC+5)" },
	{ id: "Asia/Kolkata", label: "Asia/Kolkata (UTC+5:30)" },
	{ id: "Asia/Kathmandu", label: "Asia/Kathmandu (UTC+5:45)" },
	{ id: "Asia/Dhaka", label: "Asia/Dhaka (UTC+6)" },
	{ id: "Asia/Yangon", label: "Asia/Yangon (UTC+6:30)" },
	{ id: "Asia/Bangkok", label: "Asia/Bangkok (UTC+7)" },
	{ id: "Asia/Shanghai", label: "Asia/Shanghai (UTC+8)" },
	{ id: "Asia/Singapore", label: "Asia/Singapore (UTC+8)" },
	{ id: "Australia/Eucla", label: "Australia/Eucla (UTC+8:45)" },
	{ id: "Asia/Tokyo", label: "Asia/Tokyo (UTC+9)" },
	{ id: "Australia/Adelaide", label: "Australia/Adelaide (UTC+9:30)" },
	{ id: "Australia/Sydney", label: "Australia/Sydney (UTC+10)" },
	{ id: "Australia/Lord_Howe", label: "Australia/Lord Howe (UTC+10:30)" },
	{ id: "Pacific/Guadalcanal", label: "Pacific/Guadalcanal (UTC+11)" },
	{ id: "Pacific/Auckland", label: "Pacific/Auckland (UTC+12)" },
	{ id: "Pacific/Chatham", label: "Pacific/Chatham (UTC+12:45)" },
	{ id: "Pacific/Tongatapu", label: "Pacific/Tongatapu (UTC+13)" },
	{ id: "Pacific/Kiritimati", label: "Pacific/Kiritimati (UTC+14)" },
];

interface ExportBundle {
	settingsStore: { currentSettings: SingleCalendarConfig };
	eventStore: { getAllEvents(): CalendarEvent[] };
}

export interface ExportOptions {
	bundle: ExportBundle;
	timezone: string;
	excludeSkipped: boolean;
	filterExpression: string;
	timeRange?: ExportTimeRange;
	startDate?: string;
	endDate?: string;
	now?: Date;
}

export interface ExportSelection {
	excludeSkipped: boolean;
	filterExpression: string;
	timeRange?: ExportTimeRange;
	startDate?: string;
	endDate?: string;
	firstDayOfWeek?: number;
	now?: Date;
}

/**
 * Narrows by time range (or custom inclusive `startDate`/`endDate`) and each note's frontmatter,
 * the same input the calendar view's expression filter sees. Throws `InvalidFilterExpressionError`
 * or `InvalidExportDateRangeError`.
 */
export function selectEventsForExport(events: CalendarEvent[], selection: ExportSelection): CalendarEvent[] {
	const matches = compileFrontmatterFilter(selection.filterExpression);
	const bounds =
		selection.startDate || selection.endDate
			? getCustomDateRangeBounds(selection.startDate, selection.endDate)
			: getExportTimeRangeBounds(
					selection.timeRange ?? "all",
					selection.now ?? new Date(),
					selection.firstDayOfWeek ?? 1
				);
	return events.filter(
		(e) => !(selection.excludeSkipped && e.skipped) && isEventInExportTimeRange(e, bounds) && matches(e.meta)
	);
}

export type ICSExportOutcome =
	| { success: true; filePath: string; eventCount: number; error: null }
	| { success: false; filePath: null; eventCount: number; error: string };

function exportFailure(error: string, eventCount = 0): ICSExportOutcome {
	return { success: false, filePath: null, eventCount, error };
}

/**
 * The export itself, with no UI: the window's submit and the `exportCalendarICS` API
 * action both land here, so a script gets exactly what the window writes. Every
 * failure comes back as a message rather than a notice.
 */
export async function writeCalendarICS(app: App, options: ExportOptions): Promise<ICSExportOutcome> {
	const { bundle, timezone } = options;
	const settings = bundle.settingsStore.currentSettings;
	const calendarName = settings.name;
	const vaultName = app.vault.getName();

	try {
		let events: CalendarEvent[];
		try {
			events = selectEventsForExport(bundle.eventStore.getAllEvents(), {
				...options,
				firstDayOfWeek: settings.firstDayOfWeek,
			});
		} catch (error) {
			if (!(error instanceof InvalidFilterExpressionError || error instanceof InvalidExportDateRangeError)) {
				throw error;
			}
			return exportFailure(error.message);
		}

		if (events.length === 0) {
			return exportFailure("No events to export");
		}

		const noteContents = new Map<string, string>();
		for (const event of events) {
			const file = app.vault.getAbstractFileByPath(event.ref.filePath);
			if (file instanceof TFile) {
				const fullContent = await app.vault.cachedRead(file);
				const content = extractContentAfterFrontmatter(fullContent);
				if (content) {
					noteContents.set(event.ref.filePath, content);
				}
			}
		}

		const result = createICSFromEvents(events, {
			calendarName,
			vaultName,
			timezone,
			noteContents,
			categoryProp: settings.categoryProp,
			locationProp: settings.locationProp,
			participantsProp: settings.participantsProp,
			notifications: {
				minutesBeforeProp: settings.minutesBeforeProp,
				defaultMinutesBefore: settings.defaultMinutesBefore,
				daysBeforeProp: settings.daysBeforeProp,
				defaultDaysBefore: settings.defaultDaysBefore,
			},
			excludeProps: {
				startDateProp: settings.startDateProp,
				endDateProp: settings.endDateProp,
				startDayProp: settings.startDayProp,
				endDayProp: settings.endDayProp,
				allDayProp: settings.allDayProp,
				titleProp: settings.titleProp,
				calendarTitleProp: settings.calendarTitleProp,
			},
		});

		if (!result.success || !result.content) {
			log.error("export", "ICS generation failed", { calendar: calendarName, error: result.error });
			return exportFailure(`Failed to generate ICS: ${result.error?.message || "Unknown error"}`, events.length);
		}

		const exportFolder = settings.exportFolder;
		const filename = generateICSFilename(calendarName);
		const filePath = `${exportFolder}/${filename}`;

		if (!app.vault.getAbstractFileByPath(exportFolder)) {
			await app.vault.createFolder(exportFolder);
		}

		await app.vault.create(filePath, result.content);
		log.info("export", "ICS export written", { calendar: calendarName, events: events.length, filePath });
		return { success: true, filePath, eventCount: events.length, error: null };
	} catch (error) {
		log.error("export", "ICS export failed", { calendar: calendarName, error });
		return exportFailure("Failed to export calendar. See console for details.");
	}
}

export async function exportCalendarAsICS(app: App, options: ExportOptions): Promise<void> {
	const outcome = await writeCalendarICS(app, options);
	new Notice(outcome.success ? `Exported ${outcome.eventCount} events to ${outcome.filePath}` : outcome.error);
}
