import { DateTime } from "luxon";

// ─── Value Conversion ────────────────────────────────────────

export function toSafeString(value: unknown): string | null {
	if (value == null) return null;
	if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	return null;
}

export function intoDate(input: unknown): Date | null {
	if (input === null || input === undefined) return null;
	const date = typeof input === "string" ? new Date(input) : input instanceof Date ? input : null;
	if (date === null || Number.isNaN(date.getTime())) return null;
	return date;
}

// ─── Date Formatting for Inputs ──────────────────────────────

interface DateParts {
	year: number;
	month: string;
	day: string;
	hours: string;
	minutes: string;
	seconds: string;
	ms: string;
}

function formatDateParts(date: Date): DateParts {
	return {
		year: date.getFullYear(),
		month: String(date.getMonth() + 1).padStart(2, "0"),
		day: String(date.getDate()).padStart(2, "0"),
		hours: String(date.getHours()).padStart(2, "0"),
		minutes: String(date.getMinutes()).padStart(2, "0"),
		seconds: String(date.getSeconds()).padStart(2, "0"),
		ms: String(date.getMilliseconds()).padStart(3, "0"),
	};
}

export const formatDateTimeForInput = (dateString: string): string => {
	if (!dateString) return "";

	try {
		const p = formatDateParts(new Date(dateString));
		return `${p.year}-${p.month}-${p.day}T${p.hours}:${p.minutes}`;
	} catch {
		return "";
	}
};

export const formatDateForInput = (dateString: string): string => {
	if (!dateString) return "";

	try {
		const p = formatDateParts(new Date(dateString));
		return `${p.year}-${p.month}-${p.day}`;
	} catch {
		return "";
	}
};

/** A `Date` → the `YYYY-MM-DD` an `<input type="date">` expects, read off local components. */
export function formatDateInputValue(date: Date): string {
	const p = formatDateParts(date);
	return `${p.year}-${p.month}-${p.day}`;
}

/**
 * The `YYYY-MM-DD` an `<input type="date">` yields → local midnight.
 *
 * `new Date("2026-10-14")` parses the bare date form as *UTC* midnight, which
 * renders as the previous day at any negative offset — a jump the user never
 * asked for. Building from Y/M/D components keeps the calendar day intact.
 * Returns `null` for anything malformed or out-of-range (`2026-02-31` would
 * otherwise silently roll forward into March).
 */
export function parseDateInputValue(value: string): Date | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	if (!match) return null;

	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(year, month - 1, day);

	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
	return date;
}

const MS_PER_CALENDAR_DAY = 86_400_000;

/** Maps a `YYYY-MM-DD` local calendar date to an integer UTC day index (DST-safe). */
export function calendarDayIndex(value: string): number | null {
	const parsed = parseDateInputValue(value);
	if (!parsed) return null;
	return Math.floor(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) / MS_PER_CALENDAR_DAY);
}

/** Inverse of `calendarDayIndex`: integer UTC day index → `YYYY-MM-DD`. */
export function fromCalendarDayIndex(dayIndex: number): string {
	const utc = new Date(Math.trunc(dayIndex) * MS_PER_CALENDAR_DAY);
	return formatDateInputValue(new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()));
}

/** Adds `deltaDays` whole calendar days to a `YYYY-MM-DD` string without DST drift. */
export function addCalendarDays(value: string, deltaDays: number): string | null {
	const index = calendarDayIndex(value);
	if (index === null) return null;
	return fromCalendarDayIndex(index + Math.trunc(deltaDays));
}

/** Inclusive day span (`start === end` → `1`) between two `YYYY-MM-DD` dates, or `null` when invalid. */
export function countInclusiveCalendarDays(startDate: string, endDate: string): number | null {
	const start = calendarDayIndex(startDate);
	const end = calendarDayIndex(endDate);
	if (start === null || end === null) return null;
	return end - start + 1;
}

/**
 * Converts input value to ISO string, handling edge cases where
 * browser datetime-local inputs behave differently across platforms.
 * Returns null for invalid dates to prevent silent failures.
 */
export const inputValueToISOString = (inputValue: string): string | null => {
	try {
		const date = new Date(inputValue);
		if (Number.isNaN(date.getTime())) return null;
		return toLocalISOString(date);
	} catch {
		return null;
	}
};

export const formatDuration = (minutes: number): string => {
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`;
};

/**
 * How every stored datetime is read: keep the value's own offset when it has
 * one (`setZone`), and anchor it in UTC when it has none (`zone`).
 *
 * The `zone` half is what makes an automatic write converge. A frontmatter
 * value with no offset has no zone of its own, so luxon would otherwise anchor
 * it in the *device's* — and a device zone has DST. Ask it for a wall clock its
 * zone skips (02:30 on a spring-forward morning) and luxon advances the hour,
 * so a UTC−8 device derives `03:30` from the same note a UTC+2 device derives
 * `02:30` from. UTC has no transitions, so the digits survive the round trip
 * everywhere. Nothing writes the anchor back — every serializer here emits the
 * digits without an offset ([[decision-deterministic-automatic-writes-across-synced-devices]]).
 */
export const WALL_CLOCK_PARSE_OPTS = { setZone: true, zone: "utc" } as const;

/**
 * Parse time string from datetime value - returns DateTime object
 * Rejects plain HH:mm format, requires full datetime
 */
export const parseTimeString = (value: string | null): DateTime | undefined => {
	if (value === null) return undefined;

	const v = value.trim();

	// Reject plain HH:mm format - require full datetime
	if (/^\d{2}:\d{2}$/.test(v)) {
		return undefined; // Reject plain time format
	}

	// Try ISO format first (most common) - EXACT same logic as recurring events
	let dt = DateTime.fromISO(v, WALL_CLOCK_PARSE_OPTS); // ISO: with/without seconds, Z/offset, T
	if (!dt.isValid) dt = DateTime.fromSQL(v, WALL_CLOCK_PARSE_OPTS); // "YYYY-MM-DD HH:mm[:ss]" etc.
	if (!dt.isValid) dt = DateTime.fromFormat(v, "yyyy-MM-dd HH:mm", WALL_CLOCK_PARSE_OPTS);

	return dt.isValid ? dt : undefined;
};

/**
 * Parse and validate datetime strings for event parsing
 * Supports multiple formats including date-only and datetime formats
 */
export const parseDateTimeString = (value: string | null): DateTime | undefined => {
	if (value === null) return undefined;

	const v = value.trim();
	if (!v) return undefined;

	// Try multiple datetime formats in order of preference
	let dt: DateTime;

	// 1. Try ISO format first (most common)
	dt = DateTime.fromISO(v, WALL_CLOCK_PARSE_OPTS);
	if (dt.isValid) return dt;

	// 2. Try SQL format (YYYY-MM-DD HH:mm:ss)
	dt = DateTime.fromSQL(v, WALL_CLOCK_PARSE_OPTS);
	if (dt.isValid) return dt;

	// 3. Try common format with space (YYYY-MM-DD HH:mm)
	dt = DateTime.fromFormat(v, "yyyy-MM-dd HH:mm", WALL_CLOCK_PARSE_OPTS);
	if (dt.isValid) return dt;

	// 4. Try date-only format (YYYY-MM-DD) - treat as start of day
	dt = DateTime.fromFormat(v, "yyyy-MM-dd", WALL_CLOCK_PARSE_OPTS);
	if (dt.isValid) return dt;

	return undefined;
};

// ─── ISO String Manipulation ─────────────────────────────────

export function ensureISOSuffix(datetime: string): string {
	if (!datetime.includes("T")) return datetime;
	if (datetime.endsWith(".000Z")) return datetime;

	// Strip trailing timezone info: Z, +HH:MM, -HH:MM, +HHMM, -HHMM
	const withoutTz = datetime.replace(/([+-]\d{2}:?\d{2}|Z)$/, "");
	const timePart = withoutTz.split("T")[1];
	const parts = timePart.split(":");
	if (parts.length === 2) return `${withoutTz}:00.000Z`;
	const base = withoutTz.includes(".") ? withoutTz.split(".")[0] : withoutTz;
	return `${base}.000Z`;
}

export function toLocalISOString(date: Date): string {
	const p = formatDateParts(date);
	return `${p.year}-${p.month}-${p.day}T${p.hours}:${p.minutes}:${p.seconds}`;
}

export function getISODatePart(iso: string): string {
	const idx = iso.indexOf("T");
	return idx === -1 ? iso : iso.slice(0, idx);
}

export function getISOTimePart(iso: string): string {
	const idx = iso.indexOf("T");
	return idx === -1 ? "" : iso.slice(idx);
}

export function replaceISOTime(iso: string, newTimePart: string): string {
	return `${getISODatePart(iso)}${newTimePart}`;
}

export function parseTimeToMins(isoStr: string): number {
	const tIdx = isoStr.indexOf("T");
	if (tIdx === -1) return NaN;
	const timePart = isoStr.slice(tIdx + 1, tIdx + 6);
	const [hours, minutes] = timePart.split(":").map(Number);
	return hours * 60 + minutes;
}

export function minsToTimeStr(mins: number): string {
	const h = Math.floor(mins / 60)
		.toString()
		.padStart(2, "0");
	const m = (mins % 60).toString().padStart(2, "0");
	return `${h}:${m}`;
}

// ─── Duration Calculation ────────────────────────────────────

export function calculateDuration(start: Date, end: Date): string {
	const durationMs = end.getTime() - start.getTime();
	const hours = Math.floor(durationMs / (1000 * 60 * 60));
	const minutes = Math.floor((durationMs % (1000 * 60 * 60)) / (1000 * 60));
	if (hours === 0) return `${minutes}m`;
	if (minutes === 0) return `${hours}h`;
	return `${hours}h ${minutes}m`;
}

export function calculateDurationMinutes(start: string | Date, end: string | Date): number {
	const startDate = intoDate(start);
	const endDate = intoDate(end);
	if (!startDate || !endDate) return 0;
	return Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60));
}

export function formatDurationHumanReadable(start: DateTime, end: DateTime): string {
	const durationMs = end.diff(start).toMillis();
	const hours = Math.floor(durationMs / (1000 * 60 * 60));
	const minutes = Math.floor((durationMs % (1000 * 60 * 60)) / (1000 * 60));
	if (hours === 0) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
	if (minutes === 0) return `${hours} hour${hours === 1 ? "" : "s"}`;
	return `${hours} hour${hours === 1 ? "" : "s"} ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

// ─── Date Arithmetic ─────────────────────────────────────────

export function roundToNearestHour(date: Date): Date {
	const rounded = new Date(date);
	if (rounded.getMinutes() >= 30) rounded.setHours(rounded.getHours() + 1);
	rounded.setMinutes(0);
	rounded.setSeconds(0);
	rounded.setMilliseconds(0);
	return rounded;
}

export function calculateEndTime(startTime: string, durationMinutes: number): string {
	const timePart = startTime.split(".")[0];
	const [hours, minutes] = timePart.split(":").map(Number);
	const endMinutes = minutes + durationMinutes;
	const endHours = (hours + Math.floor(endMinutes / 60)) % 24;
	const finalMinutes = endMinutes % 60;
	return `${String(endHours).padStart(2, "0")}:${String(finalMinutes).padStart(2, "0")}:00.000Z`;
}

/**
 * The same wall-clock digits, re-anchored to a zone that has no DST.
 *
 * A value stored without an offset has no zone of its own, so luxon anchors it
 * in the *device's* — and then every derivation from it inherits that zone's
 * transitions. `.set({hour: 2})` and `.plus({minutes: 60})` across a
 * spring-forward boundary ask for a wall clock the local zone does not have, so
 * luxon silently advances the hour: a UTC−8 device writes `03:30` where a UTC+2
 * device writes `02:30`, and the two rewrite the note at each other forever.
 *
 * Re-anchor before deriving anything that gets *stored*. This introduces no
 * offset into the value — the digits are untouched and every serializer here
 * writes them without one ([[decision-deterministic-automatic-writes-across-synced-devices]]).
 * Comparisons against "now" keep their own anchor; only derivation moves.
 */
export function anchorWallClock(dateTime: DateTime): DateTime {
	return dateTime.setZone("utc", { keepLocalTime: true });
}

export function applySourceTimeToInstanceDate(instanceDate: DateTime, sourceDateTime: DateTime): DateTime {
	return anchorWallClock(instanceDate).set({
		hour: sourceDateTime.hour,
		minute: sourceDateTime.minute,
		second: sourceDateTime.second,
		millisecond: sourceDateTime.millisecond,
	});
}

// ─── Locale-Aware Display Formatting ─────────────────────────

const dateTimeFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getDateTimeFormatter(locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = `${locale ?? ""}|${JSON.stringify(options)}`;
	let formatter = dateTimeFormatterCache.get(key);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(locale, options);
		dateTimeFormatterCache.set(key, formatter);
	}
	return formatter;
}

export function formatLocaleShortDate(date: Date, locale?: string): string {
	return getDateTimeFormatter(locale, { year: "numeric", month: "short", day: "numeric" }).format(date);
}

export function formatLocaleLongDate(date: Date, locale?: string): string {
	return getDateTimeFormatter(locale, { year: "numeric", month: "long", day: "numeric" }).format(date);
}

export function formatLocaleMonthDay(date: Date, locale?: string, opts?: { withYear?: boolean }): string {
	const options: Intl.DateTimeFormatOptions = opts?.withYear
		? { month: "short", day: "numeric", year: "numeric" }
		: { month: "short", day: "numeric" };
	return getDateTimeFormatter(locale, options).format(date);
}

export function formatLocaleYearMonth(date: Date, locale?: string): string {
	return getDateTimeFormatter(locale, { month: "long", year: "numeric" }).format(date);
}

export function formatLocaleTimeHm(date: Date, locale?: string, opts?: { hour12?: boolean }): string {
	const options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
	if (opts?.hour12 !== undefined) options.hour12 = opts.hour12;
	return getDateTimeFormatter(locale, options).format(date);
}

export function formatLocaleShortDateTime(date: Date, locale?: string): string {
	return getDateTimeFormatter(locale, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(date);
}

export function formatLocaleLongDateTime(date: Date, locale?: string): string {
	return getDateTimeFormatter(locale, {
		year: "numeric",
		month: "long",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(date);
}

// ─── Time Formatting ─────────────────────────────────────────

export function formatMsToHHMMSS(ms: number): string {
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

export function formatMsToMMSS(ms: number): string {
	const totalSeconds = Math.floor(ms / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

export function parseAsLocalDate(dateString: string): Date | null {
	try {
		const localDateString = dateString.trim().replace(/([+-]\d{2}:?\d{2}|Z)$/i, "");
		const date = new Date(localDateString);
		if (Number.isNaN(date.getTime())) return null;
		return date;
	} catch {
		return null;
	}
}

// ─── Text Utilities ──────────────────────────────────────────

export function getNotePreviewLines(content: string, lineCount: number): string {
	const lines: string[] = [];
	for (const line of content.split("\n")) {
		if (lines.length >= lineCount) break;
		const trimmed = line.trim();
		if (trimmed) lines.push(trimmed);
	}
	return lines.join("\n");
}

// ─── Async DOM Utilities ─────────────────────────────────────

export function afterRender(): Promise<void> {
	return new Promise<void>((resolve) => {
		window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
	});
}
