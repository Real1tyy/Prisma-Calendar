import { Platform } from "obsidian";

import { addCls, removeCls } from "../../constants";

const SCROLLING_OVERFLOW = new Set(["auto", "scroll"]);

function scrollableAncestors(el: HTMLElement): HTMLElement[] {
	const found: HTMLElement[] = [];
	const view = el.ownerDocument.defaultView ?? window;
	for (let node = el.parentElement; node; node = node.parentElement) {
		if (SCROLLING_OVERFLOW.has(view.getComputedStyle(node).overflowY)) found.push(node);
	}
	return found;
}

/**
 * Stops whatever scrolls the calendar from following the finger while an event
 * is dragged or resized on mobile, so only the event moves. FullCalendar cancels
 * the window's touchmove once its drag starts, but a WebView that has already
 * committed to a scroll ignores that; hiding overflow ends any native scroll.
 * Every scrollable ancestor is locked, since the main view, the daily calendar
 * and a Bases view each scroll in a different container. Programmatic
 * `scrollTop` still works, so edge auto-scroll keeps paging. Desktop is left
 * alone: hiding overflow there would drop the scrollbar and shift the grid
 * under FullCalendar's snapshotted hit geometry.
 */
export function lockDragScroll(calendarEl: HTMLElement, { isMobile = Platform.isMobile } = {}): () => void {
	if (!isMobile) return () => {};
	const locked = scrollableAncestors(calendarEl);
	for (const el of locked) addCls(el, "drag-scroll-locked");
	return () => {
		for (const el of locked) removeCls(el, "drag-scroll-locked");
	};
}
