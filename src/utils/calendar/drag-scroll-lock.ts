import { Platform } from "obsidian";

import { addCls, removeCls } from "../../constants";

/**
 * Stops the calendar's scroller from following the finger while an event is
 * dragged or resized on mobile, so only the event moves. FullCalendar cancels
 * the window's touchmove once its drag starts, but a WebView that has already
 * committed to a scroll ignores that; hiding overflow ends any native scroll.
 * Programmatic `scrollTop` still works, so the edge auto-scroll keeps paging.
 * Desktop is left alone: hiding overflow there would drop the scrollbar and
 * shift the grid under FullCalendar's snapshotted hit geometry.
 */
export function lockDragScroll(hostEl: HTMLElement, { isMobile = Platform.isMobile } = {}): () => void {
	if (!isMobile) return () => {};
	const scroller =
		hostEl.querySelector<HTMLElement>(".prisma-tab-content") ?? hostEl.querySelector<HTMLElement>(".view-content");
	if (!scroller) return () => {};
	addCls(scroller, "drag-scroll-locked");
	return () => removeCls(scroller, "drag-scroll-locked");
}
