import { useEffect, useRef, type RefObject } from "react";

import type { UntrackedDragCoordinator } from "../../../core/untracked-drag-coordinator";
import { isInPhoneSidebarView } from "../../../utils/phone-sidebar-view";
import { findCalendarGrids } from "../../../utils/untracked-sidebar";

/** Pointer travel before a press on a row counts as a drag rather than a tap. */
const DRAG_THRESHOLD_PX = 5;
/**
 * The Obsidian sidebar the panel sits in — a mobile drawer (floating or pinned)
 * or a desktop sidedock — or the panel itself when mounted elsewhere.
 */
const SIDEBAR_SELECTOR = ".workspace-drawer, .mod-sidedock";
/**
 * Frames to watch the calendar after the sidebar folds. Obsidian animates the
 * fold, and on a phone the drawer slides the whole main area rather than
 * resizing it, so position is polled per frame instead of observing size.
 * Watching stops once the calendar has held still for `SETTLED_FRAMES` after
 * at least `MIN_WATCH_FRAMES` (the animation may start a little late), and
 * never runs past `MAX_WATCH_FRAMES`.
 */
const MIN_WATCH_FRAMES = 36;
const SETTLED_FRAMES = 6;
const MAX_WATCH_FRAMES = 120;

/** The panel's hold on FullCalendar's drag, for when the row crosses over to the calendar. */
export interface CalendarDropTargets {
	/** Measures the drop targets again at the drag's current point. */
	remeasure: (x: number, y: number, isTouch: boolean) => void;
	/** Moves the drag mirror from the sidebar's own web view to the calendar's. */
	enterMainView: () => void;
}

interface Gesture {
	sourceEl: Element;
	startX: number;
	startY: number;
	lastX: number;
	lastY: number;
	isTouch: boolean;
	started: boolean;
	leftSidebar: boolean;
	stopFollowingLayout: (() => void) | null;
	listeners: AbortController;
}

function isOutside(x: number, y: number, rect: DOMRect): boolean {
	return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

/**
 * Where `grids` and their day cells sit on screen, as a comparable string.
 * FullCalendar re-lays out its columns a frame or more after its container
 * changes (Prisma calls `updateSize` from a resize observer), so the first and
 * last dated cells are part of the layout, not just the container.
 */
function layoutOf(grids: readonly Element[]): string {
	const boxOf = (el: Element | null | undefined): string => {
		if (!el) return "-";
		const r = el.getBoundingClientRect();
		return `${r.left},${r.top},${r.width},${r.height}`;
	};
	return grids
		.map((grid) => {
			const cells = grid.querySelectorAll("[data-date]");
			return `${boxOf(grid)};${boxOf(cells[0])};${boxOf(cells[cells.length - 1])}`;
		})
		.join("|");
}

/**
 * Announces a row (or group header) dragged out of the untracked panel to the
 * calendar through the coordinator, and — on the phone layout — collapses the
 * sidebar the moment the drag leaves it, starting the grace window that keeps
 * the week from paging while the user re-aims.
 *
 * Folding moves every slot FullCalendar measured at pointerdown: a pinned drawer
 * gives its width back to the calendar, and a phone drawer slides the calendar
 * back into view. So, while the drag lasts, the calendar's grids are watched
 * frame by frame and the drop targets re-measured (`CalendarDropTargets`)
 * whenever they move or resize.
 *
 * In a phone sidebar view the calendar cannot see the sidebar at all, so until
 * the row leaves it the calendar is told to refuse it (`rowOverSidebar`) and
 * the drag is not announced. See [[spec-untracked-sidebar-mobile-drag-interaction]].
 *
 * Listens in the capture phase so the grace is set before the calendar's own
 * edge-paging listener sees the same move. A touch drag's pointer stream is
 * cancelled once FullCalendar takes the gesture over, so touches are followed
 * through `touchmove`/`touchend`, and `pointercancel` is deliberately ignored.
 */
export function useUntrackedDragOut(
	panelRef: RefObject<HTMLElement | null>,
	dragSelector: string,
	calendarId: string,
	coordinator: UntrackedDragCoordinator,
	isMobile: boolean,
	dropTargets: CalendarDropTargets
): void {
	const isMobileRef = useRef(isMobile);
	const dropTargetsRef = useRef(dropTargets);
	useEffect(() => {
		isMobileRef.current = isMobile;
		dropTargetsRef.current = dropTargets;
	});

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel) return;
		let gesture: Gesture | null = null;

		const sidebarRect = (): DOMRect => (panel.closest(SIDEBAR_SELECTOR) ?? panel).getBoundingClientRect();

		const followLayout = (g: Gesture): (() => void) => {
			const calendarDoc = isInPhoneSidebarView(panel) ? window.document : panel.ownerDocument;
			const win = calendarDoc.defaultView ?? window;
			const grids = findCalendarGrids(calendarDoc, calendarId);
			let last = layoutOf(grids);
			let frames = 0;
			let stillFrames = 0;
			let frame = 0;
			const tick = (): void => {
				if (gesture !== g) return;
				frames++;
				const now = layoutOf(grids);
				if (now === last) {
					stillFrames++;
				} else {
					last = now;
					stillFrames = 0;
					dropTargetsRef.current.remeasure(g.lastX, g.lastY, g.isTouch);
				}
				const settled = frames >= MIN_WATCH_FRAMES && stillFrames >= SETTLED_FRAMES;
				if (!settled && frames < MAX_WATCH_FRAMES) frame = win.requestAnimationFrame(tick);
			};
			frame = win.requestAnimationFrame(tick);
			return () => win.cancelAnimationFrame(frame);
		};

		const move = (x: number, y: number): void => {
			const g = gesture;
			if (!g) return;
			const ownView = isInPhoneSidebarView(panel);
			g.lastX = x;
			g.lastY = y;
			if (!g.started) {
				if (Math.hypot(x - g.startX, y - g.startY) < DRAG_THRESHOLD_PX) return;
				g.started = true;
				if (!ownView) coordinator.startExternalDrag(g.sourceEl);
			}
			if (g.leftSidebar || !(isMobileRef.current || ownView)) return;
			if (!isOutside(x, y, sidebarRect())) return;
			g.leftSidebar = true;
			coordinator.beginGrace(Date.now());
			if (ownView) {
				coordinator.rowOverSidebar = false;
				coordinator.startExternalDrag(g.sourceEl);
				dropTargetsRef.current.enterMainView();
				// Forgets the slot refused so far, or it would stay refused until the finger reached another.
				dropTargetsRef.current.remeasure(x, y, g.isTouch);
			}
			coordinator.collapseSidebar();
			g.stopFollowingLayout = followLayout(g);
		};

		const end = (): void => {
			const g = gesture;
			if (!g) return;
			gesture = null;
			g.stopFollowingLayout?.();
			g.listeners.abort();
			coordinator.rowOverSidebar = false;
			if (g.started) coordinator.endExternalDrag();
		};

		const onPointerMove = (e: PointerEvent): void => move(e.clientX, e.clientY);
		const onTouchMove = (e: Event): void => {
			const { touches } = e as TouchEvent;
			if (touches.length === 0 || !gesture) return;
			gesture.isTouch = true;
			move(touches[0].clientX, touches[0].clientY);
		};

		const onPointerDown = (e: PointerEvent): void => {
			end();
			const target = e.target as Partial<Element> | null;
			const sourceEl = typeof target?.closest === "function" ? target.closest(dragSelector) : null;
			if (!sourceEl) return;
			const listeners = new AbortController();
			const { signal } = listeners;
			gesture = {
				sourceEl,
				startX: e.clientX,
				startY: e.clientY,
				lastX: e.clientX,
				lastY: e.clientY,
				isTouch: e.pointerType === "touch",
				started: false,
				leftSidebar: false,
				stopFollowingLayout: null,
				listeners,
			};
			coordinator.rowOverSidebar = isInPhoneSidebarView(panel);
			// Per gesture: Obsidian can move the drawer to another document after mount.
			const doc = panel.ownerDocument;
			doc.addEventListener("pointermove", onPointerMove, { capture: true, signal });
			doc.addEventListener("touchmove", onTouchMove, { capture: true, passive: true, signal });
			// Touch events stay aimed at the row; if the list unmounts it while the
			// sidebar folds away they no longer reach `doc`, so follow the row too.
			sourceEl.addEventListener("touchmove", onTouchMove, { passive: true, signal });
			doc.addEventListener("pointerup", end, { capture: true, signal });
			for (const type of ["touchend", "touchcancel"]) {
				doc.addEventListener(type, end, { capture: true, signal });
				sourceEl.addEventListener(type, end, { signal });
			}
		};

		panel.addEventListener("pointerdown", onPointerDown, true);
		return () => {
			end();
			panel.removeEventListener("pointerdown", onPointerDown, true);
		};
	}, [panelRef, dragSelector, calendarId, coordinator]);
}
