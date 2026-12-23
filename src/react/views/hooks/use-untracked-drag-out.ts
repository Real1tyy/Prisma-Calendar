import { useEffect, useRef, type RefObject } from "react";

import type { UntrackedDragCoordinator } from "../../../core/untracked-drag-coordinator";
import { sidebarCoversCalendarGrid } from "../../../utils/untracked-sidebar";

/** Pointer travel before a press on a row counts as a drag rather than a tap. */
const DRAG_THRESHOLD_PX = 5;
/**
 * The Obsidian sidebar the panel sits in — a mobile drawer (fixed, over the main
 * area) or a desktop sidedock — or the panel itself when mounted elsewhere.
 */
const SIDEBAR_SELECTOR = ".workspace-drawer, .mod-sidedock";

interface Gesture {
	sourceEl: Element;
	startX: number;
	startY: number;
	started: boolean;
	leftSidebar: boolean;
}

function isOutside(x: number, y: number, rect: DOMRect): boolean {
	return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

/**
 * Announces a row (or group header) dragged out of the untracked panel to the
 * calendar through the coordinator, and — on the phone layout, where the
 * sidebar drawer covers the calendar — collapses the sidebar the moment the
 * drag leaves it, starting the grace window that keeps the week from paging
 * while the user re-aims. A docked sidebar is left alone: collapsing it would
 * move FullCalendar's drop targets mid-drag (`sidebarCoversCalendarGrid`).
 * See [[spec-untracked-sidebar-mobile-drag-interaction]].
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
	isMobile: boolean
): void {
	const isMobileRef = useRef(isMobile);
	useEffect(() => {
		isMobileRef.current = isMobile;
	});

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel) return;
		const doc = panel.ownerDocument;
		let gesture: Gesture | null = null;

		const sidebarRect = (): DOMRect => (panel.closest(SIDEBAR_SELECTOR) ?? panel).getBoundingClientRect();

		const move = (x: number, y: number): void => {
			const g = gesture;
			if (!g) return;
			if (!g.started) {
				if (Math.hypot(x - g.startX, y - g.startY) < DRAG_THRESHOLD_PX) return;
				g.started = true;
				coordinator.startExternalDrag(g.sourceEl);
			}
			if (g.leftSidebar || !isMobileRef.current) return;
			const sidebar = sidebarRect();
			if (!isOutside(x, y, sidebar)) return;
			// Decided once, on the way out: a docked sidebar stays (see sidebarCoversCalendarGrid).
			g.leftSidebar = true;
			if (!sidebarCoversCalendarGrid(doc, sidebar, calendarId)) return;
			coordinator.beginGrace(Date.now());
			coordinator.collapseSidebar();
		};

		const end = (): void => {
			const g = gesture;
			if (!g) return;
			gesture = null;
			g.sourceEl.removeEventListener("touchmove", onTouchMove);
			g.sourceEl.removeEventListener("touchend", end);
			g.sourceEl.removeEventListener("touchcancel", end);
			if (g.started) coordinator.endExternalDrag();
		};

		const onPointerMove = (e: PointerEvent): void => move(e.clientX, e.clientY);
		function onTouchMove(e: Event): void {
			const { touches } = e as TouchEvent;
			if (touches.length === 0) return;
			move(touches[0].clientX, touches[0].clientY);
		}

		const onPointerDown = (e: PointerEvent): void => {
			end();
			const target = e.target as Partial<Element> | null;
			const sourceEl = typeof target?.closest === "function" ? target.closest(dragSelector) : null;
			if (!sourceEl) return;
			gesture = { sourceEl, startX: e.clientX, startY: e.clientY, started: false, leftSidebar: false };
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
