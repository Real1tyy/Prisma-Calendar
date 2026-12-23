import { cls } from "../constants";

/** Set on a Bases calendar's container so the untracked tab can tell which calendar it shows. */
export const BASES_CALENDAR_ID_ATTR = "data-bases-calendar-id";
/** Set on every FullCalendar grid container in `PrismaViewApp` (`Calendar`, `Dual Daily`, `Daily + Stats`, `Monthly + Stats`). */
export const UNTRACKED_CALENDAR_ID_ATTR = "data-untracked-calendar-id";

interface HorizontalRect {
	left: number;
	right: number;
	width: number;
	height: number;
}

/**
 * Whether the sidebar floats over one of `calendarId`'s visible grids, as
 * Obsidian's mobile drawers do, rather than sitting docked beside it.
 *
 * Only then can it fold away mid-drag: FullCalendar measures its drop targets
 * once when a drag begins, so collapsing a *docked* sidebar widens the grid
 * under the finger and the drop lands nowhere. Collapsing an overlay leaves the
 * grid exactly where FullCalendar measured it.
 * See [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
export function sidebarCoversCalendarGrid(root: ParentNode, sidebar: HorizontalRect, calendarId: string): boolean {
	const escaped = calendarId.replace(/["\\]/g, "\\$&");
	const grids = root.querySelectorAll(
		`[${UNTRACKED_CALENDAR_ID_ATTR}="${escaped}"], [${BASES_CALENDAR_ID_ATTR}="${escaped}"]`
	);
	for (const grid of grids) {
		const rect = grid.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) continue;
		if (Math.min(rect.right, sidebar.right) - Math.max(rect.left, sidebar.left) > 1) return true;
	}
	return false;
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
