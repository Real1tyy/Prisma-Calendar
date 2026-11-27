import { cls } from "../constants";

/**
 * The untracked-events sidebar panel belonging to `calendarId`, if one is open
 * in `root`.
 *
 * Two calendars can have their panels open at once, so the drop hit-test in
 * `calendar-view.ts` has to discriminate on `data-calendar-id` — dropping
 * calendar A's event on calendar B's panel must do nothing. Callers pass the
 * calendar's *own* document: a popout window and the main window are separate
 * documents that FullCalendar's drag mirror cannot bridge, so scoping the
 * lookup keeps the behaviour predictable instead of half-working.
 */
export function findUntrackedSidebarPanel(root: ParentNode, calendarId: string): Element | null {
	// Inside a double-quoted attribute selector only `"` and `\` need escaping —
	// cheaper and more portable than CSS.escape, which node test envs lack.
	const escaped = calendarId.replace(/["\\]/g, "\\$&");
	return root.querySelector(`.${cls("untracked-sidebar")}[data-calendar-id="${escaped}"]`);
}
