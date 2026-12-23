import type { Draggable } from "@fullcalendar/interaction";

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
