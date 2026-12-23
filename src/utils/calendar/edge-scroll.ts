import { MS_PER_DAY } from "../../constants";

/** Edge a pointer is within, while dragging — the cue to page the calendar. */
export type EdgeScrollDirection = "prev" | "next" | null;

/**
 * Which edge (if any) a pointer at `pointerX` is hovering, given the calendar's
 * bounding `rect` and an `threshold` px band inside each edge. Pure so it can be
 * unit-tested without a live FullCalendar — the drag listener (pointer-based, so
 * it fires under both mouse and touch) just maps the result to `prev()`/`next()`.
 */
export function edgeScrollDirection(
	pointerX: number,
	rect: { left: number; right: number },
	threshold: number
): EdgeScrollDirection {
	if (pointerX < rect.left + threshold) return "prev";
	if (pointerX > rect.right - threshold) return "next";
	return null;
}

/** Vertical edge a pointer is within, while dragging — the cue to scroll the time grid. */
export type VerticalEdgeScrollDirection = "up" | "down" | null;

/**
 * Which vertical edge (if any) a pointer at `pointerY` is hovering, given the
 * time-grid scroller's bounding `rect` and a `threshold` px band inside each
 * edge. Pure twin of `edgeScrollDirection` — the drag listener maps the result
 * to a per-frame `scrollTop` nudge so a zoomed-in time grid scrolls slowly
 * toward the dragged-to-time while the pointer rests near the top/bottom edge.
 */
export function verticalEdgeScrollDirection(
	pointerY: number,
	rect: { top: number; bottom: number },
	threshold: number
): VerticalEdgeScrollDirection {
	if (pointerY < rect.top + threshold) return "up";
	if (pointerY > rect.bottom - threshold) return "down";
	return null;
}

interface RectLike {
	left: number;
	right: number;
	width: number;
	height: number;
}

export interface EdgeDragInput {
	direction: EdgeScrollDirection;
	now: number;
	lastPagedAt: number;
	delayMs: number;
	calendarRect: RectLike;
	/** This calendar's untracked sidebar panel, or `null` when none is open. */
	panelRect: RectLike | null;
	/** The pointer is over the panel itself. */
	overPanel: boolean;
	/** The side this calendar's untracked sidebar lives on, open or not; `null` when it is switched off. */
	sidebarSide: "left" | "right" | null;
	/** The mobile Lock: the sidebar's edge never pages. */
	locked: boolean;
	/** The drag is a calendar block, which the sidebar can take — so a locked edge may open it. */
	canOpenSidebar: boolean;
	/** No paging before this instant: the grace after the sidebar auto-collapsed mid-drag. `0` for none. */
	graceUntil: number;
}

export type EdgeDragAction = "none" | "page" | "open-sidebar";

/**
 * Whether the pointer is in the calendar's central half — where a drag has to
 * come to end the post-collapse grace early. "Anywhere outside the edge bands"
 * is too loose: right after the sidebar folds away the finger already sits just
 * inside the left band's edge, which would end the grace before it began.
 */
export function isInCalendarMiddle(pointerX: number, rect: { left: number; width: number }): boolean {
	return Math.abs(pointerX - (rect.left + rect.width / 2)) <= rect.width / 4;
}

/**
 * What a drag resting in an edge band should do now. Pure, so the timing and
 * Lock rules are table-testable without FullCalendar.
 *
 * Paging toward an open untracked panel never happens: hovering near the edge
 * or aiming at a group section must not flip the week. With the mobile Lock on,
 * the sidebar's edge opens the (collapsed) sidebar for a calendar block instead
 * of paging. After the sidebar auto-collapses under a row dragged out of it, the
 * grace keeps the week still while the user re-aims.
 * See [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
export function edgeDragAction(input: EdgeDragInput): EdgeDragAction {
	const { direction, now, lastPagedAt, delayMs, calendarRect, panelRect, overPanel } = input;
	if (!direction || overPanel) return "none";
	const panelOpenBeyond = isPanelBeyond(direction, calendarRect, panelRect);
	const towardSidebar = input.sidebarSide === (direction === "next" ? "right" : "left");
	if (input.locked && towardSidebar) {
		return input.canOpenSidebar && !panelOpenBeyond ? "open-sidebar" : "none";
	}
	if (panelOpenBeyond) return "none";
	if (now < input.graceUntil) return "none";
	return now - lastPagedAt >= delayMs ? "page" : "none";
}

function isPanelBeyond(direction: "prev" | "next", calendar: RectLike, panel: RectLike | null): boolean {
	if (!panel || panel.width <= 0 || panel.height <= 0) return false;
	return direction === "next" ? panel.left >= calendar.right - 1 : panel.right <= calendar.left + 1;
}

/**
 * The part of the scroller where the time grid is actually visible. The sticky
 * toolbar, day headers and all-day row pin over the scroller's top, so an "up"
 * band measured from the scroller itself sits under them, out of the finger's
 * reach. `coverBottoms` are those elements' bottom edges; ones scrolled out of
 * view (above the scroller) are ignored.
 */
export function visibleGridBand(
	scroller: { top: number; bottom: number },
	coverBottoms: readonly number[]
): { top: number; bottom: number } {
	const covered = coverBottoms.filter((bottom) => bottom > scroller.top && bottom < scroller.bottom);
	return { top: Math.max(scroller.top, ...covered), bottom: scroller.bottom };
}

/**
 * Resolve vertical edge-scroll direction while respecting the sticky all-day
 * drop zone. Hovering over the all-day row itself must not scroll the grid
 * underneath it (which would shift FullCalendar's sticky `OffsetTracker`
 * coordinates and break the all-day drop hitbox).
 */
export function resolveVerticalEdgeScrollDirection(
	pointerY: number,
	band: { top: number; bottom: number },
	threshold: number,
	allDayRect: { top: number; bottom: number } | null
): VerticalEdgeScrollDirection {
	if (allDayRect && allDayRect.bottom > allDayRect.top && pointerY >= allDayRect.top && pointerY <= allDayRect.bottom) {
		return null;
	}
	return verticalEdgeScrollDirection(pointerY, band, threshold);
}

export interface AllDayCellRect {
	date: string;
	left: number;
	right: number;
}

/**
 * Find the sticky all-day cell `data-date` under `(clientX, clientY)` when
 * FullCalendar's own `OffsetTracker` has drifted due to a mid-drag vertical
 * scroll. Returns `null` when the pointer is outside `allDayRect` or no cell
 * column matches `clientX`.
 */
export function findStickyAllDayTargetDate(
	clientX: number,
	clientY: number,
	allDayRect: { top: number; bottom: number; left: number; right: number } | null,
	cells: readonly AllDayCellRect[]
): string | null {
	if (!allDayRect || allDayRect.bottom <= allDayRect.top) return null;
	if (
		clientY < allDayRect.top ||
		clientY > allDayRect.bottom ||
		clientX < allDayRect.left ||
		clientX > allDayRect.right
	) {
		return null;
	}
	const hit = cells.find((cell) => cell.date.length > 0 && clientX >= cell.left && clientX <= cell.right);
	return hit ? hit.date : null;
}

/**
 * Compute `newDateTime` for a drop onto the sticky all-day row's `targetDate`.
 * Timed events collapse to a single all-day date; existing multi-day all-day
 * events preserve their day span.
 */
export function buildStickyAllDayDropDates(
	targetDate: string,
	oldStart: Date | null,
	oldEnd: Date | null,
	oldAllDay: boolean
): { start: string; end: string | undefined; allDay: true } {
	if (oldAllDay && oldStart && oldEnd) {
		const spanDays = Math.round((oldEnd.getTime() - oldStart.getTime()) / MS_PER_DAY);
		if (spanDays > 1) {
			const [y, m, d] = targetDate.split("-").map(Number);
			if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
				const endUtc = new Date(Date.UTC(y, m - 1, d + spanDays));
				return {
					start: targetDate,
					end: endUtc.toISOString().slice(0, 10),
					allDay: true,
				};
			}
		}
	}
	return { start: targetDate, end: undefined, allDay: true };
}
