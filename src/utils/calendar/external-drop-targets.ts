import type { Draggable } from "@fullcalendar/interaction";

import { isInPhoneSidebarView } from "../phone-sidebar-view";

/**
 * Makes FullCalendar measure its drop targets again in the middle of an
 * external drag from `draggable`.
 *
 * FullCalendar measures every calendar's slots once, on pointerdown, and offers
 * no public way to refresh them. When the sidebar folds away mid-drag on a phone,
 * a docked drawer gives its width back to the calendar, so the grid the finger
 * is over is no longer where FullCalendar measured it, and the drop lands nowhere.
 * Replaying `pointerup` then `pointerdown` through the drag's public emitter
 * makes its `HitDragging` release the stale measurements and take new ones,
 * without ending the drag. No subject element is passed, so no offset is added
 * to later hits. Pinned against `@fullcalendar/interaction` 6.1:
 * `HitDragging.handlePointerUp` / `handlePointerDown`.
 * See [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
export function remeasureExternalDropTargets(draggable: Draggable, x: number, y: number, isTouch: boolean): void {
	const { emitter } = draggable.dragging;
	const view = typeof window === "undefined" ? undefined : window;
	const point = { pageX: x + (view?.scrollX ?? 0), pageY: y + (view?.scrollY ?? 0) };
	emitter.trigger("pointerup", { ...point, isTouch, subjectEl: null, origEvent: null });
	emitter.trigger("pointerdown", { ...point, isTouch, subjectEl: null, origEvent: null });
}

/**
 * FullCalendar watches the main window only: it blocks touch scrolling, notices
 * a press that turned into a scroll, and draws the drag mirror there. A panel in
 * a phone sidebar view ([[spec-untracked-sidebar-mobile-drag-interaction]]) is in
 * another window, so do all three for it. The drawer can change document after
 * the panel mounts, hence the check per event. Returns the cleanup.
 */
export function supportPhoneSidebarView(draggable: Draggable, panel: HTMLElement): () => void {
	const { dragging } = draggable;
	const onPointerDown = (): void => {
		if (dragging.isDragging) return;
		dragging.mirror.parentNode = isInPhoneSidebarView(panel) ? panel.ownerDocument.body : window.document.body;
	};
	const onTouchMove = (e: TouchEvent): void => {
		if (dragging.isDragging && e.cancelable && isInPhoneSidebarView(panel)) e.preventDefault();
	};
	const onScroll = (): void => {
		if (!dragging.isDragging && isInPhoneSidebarView(panel)) dragging.pointer.wasTouchScroll = true;
	};
	panel.addEventListener("pointerdown", onPointerDown, true);
	// Registered up front: Safari ignores a blocking listener added mid-touch.
	panel.addEventListener("touchmove", onTouchMove, { passive: false });
	panel.addEventListener("scroll", onScroll, true);
	return () => {
		panel.removeEventListener("pointerdown", onPointerDown, true);
		panel.removeEventListener("touchmove", onTouchMove);
		panel.removeEventListener("scroll", onScroll, true);
	};
}

/** Carries the drag mirror over to the calendar's document once the row has left the sidebar. */
export function moveMirrorToMainView(draggable: Draggable): void {
	const { mirror } = draggable.dragging;
	const { body } = window.document;
	mirror.parentNode = body;
	if (mirror.mirrorEl && mirror.mirrorEl.ownerDocument !== body.ownerDocument) body.appendChild(mirror.mirrorEl);
}
