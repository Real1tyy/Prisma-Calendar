import { useEffect, useRef, type RefObject } from "react";

import type { UntrackedDragCoordinator } from "../../../core/untracked-drag-coordinator";
import { findCalendarGrids } from "../../../utils/untracked-sidebar";

/** Pointer travel before a press on a row counts as a drag rather than a tap. */
const DRAG_THRESHOLD_PX = 5;
/**
 * The Obsidian sidebar the panel sits in — a mobile drawer (floating or pinned)
 * or a desktop sidedock — or the panel itself when mounted elsewhere.
 */
const SIDEBAR_SELECTOR = ".workspace-drawer, .mod-sidedock";
/** Long enough for the drawer's collapse transition to finish and the calendar to re-lay out. */
const LAYOUT_SETTLE_MS = 350;

/** Re-measures FullCalendar's drop targets at the drag's current point. */
export type RemeasureDropTargets = (x: number, y: number, isTouch: boolean) => void;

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
}

function isOutside(x: number, y: number, rect: DOMRect): boolean {
	return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

/**
 * Announces a row (or group header) dragged out of the untracked panel to the
 * calendar through the coordinator, and — on the phone layout — collapses the
 * sidebar the moment the drag leaves it, starting the grace window that keeps
 * the week from paging while the user re-aims.
 *
 * A pinned (docked) drawer gives its width back to the calendar when it folds,
 * which moves every slot FullCalendar measured at pointerdown. So, until the
 * drag ends, the calendar's grids are watched and the drop targets re-measured
 * (`remeasureDropTargets`) whenever they resize, plus once after the collapse
 * transition settles. See [[spec-untracked-sidebar-mobile-drag-interaction]].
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
	remeasureDropTargets: RemeasureDropTargets
): void {
	const isMobileRef = useRef(isMobile);
	const remeasureRef = useRef(remeasureDropTargets);
	useEffect(() => {
		isMobileRef.current = isMobile;
		remeasureRef.current = remeasureDropTargets;
	});

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel) return;
		const doc = panel.ownerDocument;
		const win = doc.defaultView ?? window;
		let gesture: Gesture | null = null;

		const sidebarRect = (): DOMRect => (panel.closest(SIDEBAR_SELECTOR) ?? panel).getBoundingClientRect();

		const followLayout = (g: Gesture): (() => void) => {
			const remeasure = (): void => {
				if (gesture === g) remeasureRef.current(g.lastX, g.lastY, g.isTouch);
			};
			let frame: number | null = null;
			const observer =
				"ResizeObserver" in win
					? new win.ResizeObserver(() => {
							if (frame !== null) win.cancelAnimationFrame(frame);
							frame = win.requestAnimationFrame(remeasure);
						})
					: null;
			for (const grid of findCalendarGrids(doc, calendarId)) observer?.observe(grid);
			const settle = win.setTimeout(remeasure, LAYOUT_SETTLE_MS);
			return () => {
				observer?.disconnect();
				if (frame !== null) win.cancelAnimationFrame(frame);
				win.clearTimeout(settle);
			};
		};

		const move = (x: number, y: number): void => {
			const g = gesture;
			if (!g) return;
			g.lastX = x;
			g.lastY = y;
			if (!g.started) {
				if (Math.hypot(x - g.startX, y - g.startY) < DRAG_THRESHOLD_PX) return;
				g.started = true;
				coordinator.startExternalDrag(g.sourceEl);
			}
			if (g.leftSidebar || !isMobileRef.current) return;
			if (!isOutside(x, y, sidebarRect())) return;
			g.leftSidebar = true;
			coordinator.beginGrace(Date.now());
			coordinator.collapseSidebar();
			g.stopFollowingLayout = followLayout(g);
		};

		const end = (): void => {
			const g = gesture;
			if (!g) return;
			gesture = null;
			g.stopFollowingLayout?.();
			g.sourceEl.removeEventListener("touchmove", onTouchMove);
			g.sourceEl.removeEventListener("touchend", end);
			g.sourceEl.removeEventListener("touchcancel", end);
			if (g.started) coordinator.endExternalDrag();
		};

		const onPointerMove = (e: PointerEvent): void => move(e.clientX, e.clientY);
		function onTouchMove(e: Event): void {
			const { touches } = e as TouchEvent;
			if (touches.length === 0 || !gesture) return;
			gesture.isTouch = true;
			move(touches[0].clientX, touches[0].clientY);
		}

		const onPointerDown = (e: PointerEvent): void => {
			end();
			const target = e.target as Partial<Element> | null;
			const sourceEl = typeof target?.closest === "function" ? target.closest(dragSelector) : null;
			if (!sourceEl) return;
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
			};
			// Touch events stay aimed at the row; if the list unmounts it while the
			// sidebar folds away they no longer reach `doc`, so follow the row too.
			sourceEl.addEventListener("touchmove", onTouchMove, { passive: true });
			sourceEl.addEventListener("touchend", end);
			sourceEl.addEventListener("touchcancel", end);
		};

		panel.addEventListener("pointerdown", onPointerDown, true);
		doc.addEventListener("pointermove", onPointerMove, true);
		doc.addEventListener("touchmove", onTouchMove, { capture: true, passive: true });
		doc.addEventListener("pointerup", end, true);
		doc.addEventListener("touchend", end, true);
		doc.addEventListener("touchcancel", end, true);
		return () => {
			end();
			panel.removeEventListener("pointerdown", onPointerDown, true);
			doc.removeEventListener("pointermove", onPointerMove, true);
			doc.removeEventListener("touchmove", onTouchMove, true);
			doc.removeEventListener("pointerup", end, true);
			doc.removeEventListener("touchend", end, true);
			doc.removeEventListener("touchcancel", end, true);
		};
	}, [panelRef, dragSelector, calendarId, coordinator]);
}
