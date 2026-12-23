import {
	classifyDateLikeString,
	optionalDateTimeTransform,
	optionalDateTransform,
	schemaDefaults,
	truncateText,
} from "@real1ty/obsidian-plugins";
import { z } from "zod";

import type { Frontmatter, SingleCalendarConfig } from "../types";
import { temporalKindOf } from "../utils/frontmatter/predicates";
import { yieldToMainThread } from "../utils/yield-to-main-thread";

/**
 * How a single indexed note resolved against the active property mapping.
 * `dropped` means the note *looks* like it wanted to be an event but couldn't
 * be read — the silent-drop case this module exists to make legible.
 */
export type IndexedRowKind = "timed" | "allDay" | "untracked" | "dropped";

const DropReasonCountsSchema = z.object({
	"unparseable-date": z.number(),
	"unmapped-date-prop": z.number(),
	"trailing-space-key": z.number(),
});

export type DropReasonCategory = keyof z.infer<typeof DropReasonCountsSchema>;

export interface RowClassification {
	kind: IndexedRowKind;
	/** Human-readable explanation, present only when `kind === "dropped"`. */
	reason?: string;
	reasonCategory?: DropReasonCategory;
}

export const IndexingTallySchema = z.object({
	total: z.number(),
	timed: z.number(),
	allDay: z.number(),
	untracked: z.number(),
	dropped: z.number(),
	dropReasons: DropReasonCountsSchema,
});
export type IndexingTally = z.infer<typeof IndexingTallySchema>;

const MAX_VALUE_PREVIEW = 40;

function isPresent(value: unknown): boolean {
	if (value == null) return false;
	if (typeof value === "string") return value.trim().length > 0;
	return true;
}

function parsesAsDateTime(value: unknown): boolean {
	const result = optionalDateTimeTransform.safeParse(value);
	return result.success && result.data !== undefined;
}

function parsesAsDate(value: unknown): boolean {
	const result = optionalDateTransform.safeParse(value);
	return result.success && result.data !== undefined;
}

function parsesAsAnyDate(value: unknown): boolean {
	return parsesAsDateTime(value) || parsesAsDate(value);
}

function previewValue(value: unknown): string {
	const str = String(value);
	return truncateText(str, MAX_VALUE_PREVIEW) === str ? str : truncateText(str, MAX_VALUE_PREVIEW - 1);
}

function dropped(reasonCategory: DropReasonCategory, reason: string): RowClassification {
	return { kind: "dropped", reason, reasonCategory };
}

/**
 * Classifies one note's frontmatter against the calendar's property mapping.
 * Pure — the same input always yields the same classification, so it drives both
 * the settings tally and the (future) Doctor without any I/O.
 */
export function classifyRow(frontmatter: Frontmatter, settings: SingleCalendarConfig): RowClassification {
	const { startDateProp, startDayProp } = settings;
	const startVal = frontmatter[startDateProp];
	const dateVal = frontmatter[startDayProp];

	if (isPresent(startVal)) {
		return parsesAsAnyDate(startVal)
			? { kind: temporalKindOf(frontmatter, settings) }
			: dropped(
					"unparseable-date",
					`\`${startDateProp}: ${previewValue(startVal)}\` isn't a recognised date format — expected YYYY-MM-DD or YYYY-MM-DDThh:mm.`
				);
	}

	if (isPresent(dateVal)) {
		return parsesAsAnyDate(dateVal)
			? { kind: temporalKindOf(frontmatter, settings) }
			: dropped(
					"unparseable-date",
					`\`${startDayProp}: ${previewValue(dateVal)}\` isn't a recognised date format — expected YYYY-MM-DD.`
				);
	}

	// Neither mapped property is set. Before calling the note "untracked", check
	// for the two near-miss shapes that read as silent drops to the user.
	const trailingSpaceKey = Object.entries(frontmatter).find(
		([key, value]) =>
			key !== key.trim() &&
			(key.trim() === startDateProp ||
				key.trim() === startDayProp ||
				(typeof value === "string" && classifyDateLikeString(value) !== null))
	);
	if (trailingSpaceKey) {
		return dropped("trailing-space-key", `Property name has a trailing space (\`${trailingSpaceKey[0]}\`).`);
	}

	const unmappedDateKey = Object.entries(frontmatter).find(
		([key, value]) =>
			key !== startDateProp &&
			key !== startDayProp &&
			typeof value === "string" &&
			classifyDateLikeString(value) !== null
	);
	if (unmappedDateKey) {
		return dropped(
			"unmapped-date-prop",
			`No \`${startDateProp}\` or \`${startDayProp}\` property found — your note uses \`${unmappedDateKey[0]}\`. Map it?`
		);
	}

	return { kind: "untracked" };
}

/**
 * The reason a note silently dropped, or `null` if it resolved fine (including
 * legitimately untracked notes). Convenience wrapper over {@link classifyRow}.
 */
export function classifyDropReason(frontmatter: Frontmatter, settings: SingleCalendarConfig): string | null {
	return classifyRow(frontmatter, settings).reason ?? null;
}

type IndexedRows = ReadonlyArray<{ data: Frontmatter }>;

function emptyTally(total: number): IndexingTally {
	return { ...schemaDefaults(IndexingTallySchema), total };
}

function addToTally(tally: IndexingTally, classification: RowClassification): void {
	if (classification.kind === "dropped") {
		tally.dropped += 1;
		if (classification.reasonCategory) tally.dropReasons[classification.reasonCategory] += 1;
	} else {
		tally[classification.kind] += 1;
	}
}

/**
 * Tallies how a set of indexed rows resolved, synchronously. Every string value of
 * every untracked note goes through the date parser, so on a large folder this is
 * hundreds of milliseconds — never call it from a render or an input handler; use
 * {@link tallyIndexedRowsAsync} there.
 */
export function tallyIndexedRows(rows: IndexedRows, settings: SingleCalendarConfig): IndexingTally {
	const tally = emptyTally(rows.length);
	for (const row of rows) addToTally(tally, classifyRow(row.data, settings));
	return tally;
}

export interface TimeSlicedTallyOptions {
	signal?: AbortSignal | undefined;
	/** Longest a slice may run before the main thread gets a turn. */
	budgetMs?: number;
	/** Rows classified between clock reads, so the clock itself stays cheap. */
	checkEvery?: number;
	now?: () => number;
	yieldToMain?: () => Promise<void>;
}

export interface TimeSlicedTally {
	tally: IndexingTally;
	slices: number;
}

const DEFAULT_SLICE_BUDGET_MS = 8;
const DEFAULT_CHECK_EVERY = 32;

/**
 * {@link tallyIndexedRows}, cut into slices of at most `budgetMs` so the UI keeps
 * painting and taking input while a large folder is classified. Resolves `null`
 * once `signal` aborts — the caller has moved on and the partial tally is wrong.
 */
export async function tallyIndexedRowsAsync(
	rows: IndexedRows,
	settings: SingleCalendarConfig,
	{
		signal,
		budgetMs = DEFAULT_SLICE_BUDGET_MS,
		checkEvery = DEFAULT_CHECK_EVERY,
		now = () => performance.now(),
		yieldToMain = yieldToMainThread,
	}: TimeSlicedTallyOptions = {}
): Promise<TimeSlicedTally | null> {
	if (signal?.aborted) return null;

	const tally = emptyTally(rows.length);
	const last = rows.length - 1;
	let slices = 1;
	let sliceStart = now();

	for (let i = 0; i < rows.length; i++) {
		addToTally(tally, classifyRow(rows[i].data, settings));

		if (i === last || (i + 1) % checkEvery !== 0) continue;
		if (now() - sliceStart < budgetMs) continue;

		slices += 1;
		await yieldToMain();
		if (signal?.aborted) return null;
		sliceStart = now();
	}

	return { tally, slices };
}

/** Compact settings line: `9 timed · 14 all-day · 3 untracked · 3 couldn't be read`. */
export function formatIndexingTally(tally: IndexingTally): string {
	const parts = [`${tally.timed} timed`, `${tally.allDay} all-day`, `${tally.untracked} untracked`];
	if (tally.dropped > 0) parts.push(`${tally.dropped} couldn't be read`);
	return parts.join(" · ");
}

/** Dev-console summary emitted on every (re)index. */
export function formatIndexingSummary(planningSystemName: string, tally: IndexingTally): string {
	const noteWord = tally.total === 1 ? "note" : "notes";
	let line = `[Prisma Calendar] Indexed "${planningSystemName}": ${tally.total} ${noteWord} · ${formatIndexingTally(tally)}`;
	if (tally.dropped > 0) {
		const breakdown = (Object.entries(tally.dropReasons) as [DropReasonCategory, number][])
			.filter(([, count]) => count > 0)
			.map(([category, count]) => `${category}: ${count}`)
			.join(", ");
		line += ` (${breakdown})`;
	}
	return line;
}

/** One-shot first-index notice: `12 notes in Calendar/ · 9 on the calendar · 3 couldn't be read`. */
export function formatFirstIndexNotice(directory: string, tally: IndexingTally): string {
	const noteWord = tally.total === 1 ? "note" : "notes";
	const onCalendar = tally.timed + tally.allDay;
	const parts = [`${tally.total} ${noteWord} in ${directory || "your vault"}`, `${onCalendar} on the calendar`];
	if (tally.dropped > 0) parts.push(`${tally.dropped} couldn't be read`);
	return parts.join(" · ");
}
