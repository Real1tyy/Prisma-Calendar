import { cls } from "../constants";

/** Set on a Bases calendar's container so the untracked tab can tell which calendar it shows. */
export const BASES_CALENDAR_ID_ATTR = "data-bases-calendar-id";
/** Set on every FullCalendar grid container in `PrismaViewApp` (`Calendar`, `Dual Daily`, `Daily + Stats`, `Monthly + Stats`). */
export const UNTRACKED_CALENDAR_ID_ATTR = "data-untracked-calendar-id";

/** Every FullCalendar grid container `calendarId` has mounted in `root` (a Prisma view or a Bases calendar). */
export function findCalendarGrids(root: ParentNode, calendarId: string): Element[] {
	const escaped = calendarId.replace(/["\\]/g, "\\$&");
	return Array.from(
		root.querySelectorAll(`[${UNTRACKED_CALENDAR_ID_ATTR}="${escaped}"], [${BASES_CALENDAR_ID_ATTR}="${escaped}"]`)
	);
}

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
