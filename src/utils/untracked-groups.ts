import { toCanonicalText } from "@real1ty/obsidian-plugins";

/**
 * Grouping for the untracked events panel ([[spec-untracked-events-grouped-by-property]]).
 * Pure, so the panel and the calendar's drop hit-test agree on what a group is.
 */

/** `null` is the group of events with no value for the property. */
export type UntrackedGroupValue = string | null;

export interface UntrackedGroup<T> {
	value: UntrackedGroupValue;
	events: T[];
}

/** DOM attribute carrying a drop target's group value; `""` is the no-value group. */
export const UNTRACKED_GROUP_ATTR = "data-untracked-group";

/** The value an event groups under: scalars as strings, a list by its first item, blanks as no value. */
export function groupValueOf(meta: Record<string, unknown>, property: string): UntrackedGroupValue {
	const raw: unknown = meta[property];
	const first: unknown = Array.isArray(raw) ? raw[0] : raw;
	if (first === null || first === undefined) return null;
	const text = (
		typeof first === "string"
			? first
			: typeof first === "number" || typeof first === "boolean"
				? String(first)
				: JSON.stringify(first)
	).trim();
	return text === "" ? null : toCanonicalText(text);
}

export interface GroupUntrackedEventsOptions {
	showEmptyNoValueGroup?: boolean;
}

/**
 * No-value group (`null`) first (when non-empty or `showEmptyNoValueGroup` is
 * enabled); then declared values in their order and present even when empty
 * (they are drop targets); then values found in the events, alphabetically.
 */
export function groupUntrackedEvents<T extends { meta: Record<string, unknown> }>(
	events: readonly T[],
	property: string,
	declaredValues: readonly string[],
	options: GroupUntrackedEventsOptions = {}
): UntrackedGroup<T>[] {
	const showEmptyNoValueGroup = options.showEmptyNoValueGroup ?? true;
	const declared = [...new Set(declaredValues.map((v) => toCanonicalText(v.trim())).filter((v) => v !== ""))];
	const buckets = new Map<string, T[]>(declared.map((v) => [v, []]));
	const none: T[] = [];

	for (const event of events) {
		const value = groupValueOf(event.meta, property);
		if (value === null) {
			none.push(event);
			continue;
		}
		const bucket = buckets.get(value);
		if (bucket) bucket.push(event);
		else buckets.set(value, [event]);
	}

	const declaredSet = new Set(declared);
	const found = [...buckets.keys()]
		.filter((v) => !declaredSet.has(v))
		.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
	const groups: UntrackedGroup<T>[] = [];
	if (none.length > 0 || showEmptyNoValueGroup) {
		groups.push({ value: null, events: none });
	}
	for (const value of [...declared, ...found]) {
		groups.push({ value, events: buckets.get(value) ?? [] });
	}
	return groups;
}

export function groupLabel(value: UntrackedGroupValue, property: string): string {
	return value ?? `No ${property}`;
}

export function encodeGroupValue(value: UntrackedGroupValue): string {
	return value ?? "";
}

/**
 * The group drop target under the point, inside `container` only — `undefined`
 * when the point is not over a group. Reads every element at the point because
 * a drag mirror usually sits on top of the target.
 */
export function findUntrackedGroupAt(
	doc: Pick<Document, "elementsFromPoint">,
	container: Element,
	x: number,
	y: number
): { value: UntrackedGroupValue } | undefined {
	for (const el of doc.elementsFromPoint(x, y)) {
		const target = el.closest(`[${UNTRACKED_GROUP_ATTR}]`);
		if (!target || !container.contains(target)) continue;
		const raw = target.getAttribute(UNTRACKED_GROUP_ATTR) ?? "";
		return { value: raw === "" ? null : raw };
	}
	return undefined;
}
