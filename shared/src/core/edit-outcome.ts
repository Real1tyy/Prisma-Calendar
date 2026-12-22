//! An edit form that saves nothing must say so, not claim a successful update
//! ([[spec-fix-all-day-event-drop-duration]]). Every edit flow compares what it
//! opened with against what was submitted, through these, before it writes.
import { Notice } from "obsidian";

import { deepEqualJsonLike } from "../utils/deep-equal";

export const NO_CHANGES_MESSAGE = "No changes made";

/** `undefined` properties are dropped first: once persisted (YAML, JSON settings) they are absent. */
export function hasEdits(baseline: unknown, submitted: unknown): boolean {
	return !deepEqualJsonLike(withoutUndefined(baseline), withoutUndefined(submitted));
}

/** Whether to go ahead with the write; shows "No changes made" when there is nothing to write. */
export function requireEdits(baseline: unknown, submitted: unknown): boolean {
	if (hasEdits(baseline, submitted)) return true;
	new Notice(NO_CHANGES_MESSAGE);
	return false;
}

function withoutUndefined(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(withoutUndefined);
	if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([, entry]) => entry !== undefined)
			.map(([key, entry]) => [key, withoutUndefined(entry)])
	);
}
