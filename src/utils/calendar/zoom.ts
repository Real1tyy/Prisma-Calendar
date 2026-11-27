/** -1 zooms in (smaller slots), +1 zooms out (larger slots). */
export type ZoomDirection = -1 | 1;

/**
 * How far the finger distance must grow (or shrink, by its inverse) from the
 * last step before the next level is taken. Small enough that one comfortable
 * spread walks two or three levels, large enough that jitter never steps.
 */
export const PINCH_STEP_RATIO = 1.25;

export function stepZoomLevel(zoomLevels: readonly number[], current: number, direction: ZoomDirection): number | null {
	if (zoomLevels.length === 0) return null;
	const exactIndex = zoomLevels.indexOf(current);
	const currentIndex = exactIndex !== -1 ? exactIndex : Math.floor(zoomLevels.length / 2);
	const newIndex = Math.max(0, Math.min(zoomLevels.length - 1, currentIndex + direction));
	return zoomLevels[newIndex];
}

/** Spreading the fingers zooms in, squeezing zooms out; 0 until a threshold is crossed. */
export function pinchZoomDirection(anchorDistance: number, currentDistance: number): ZoomDirection | 0 {
	if (anchorDistance <= 0) return 0;
	const ratio = currentDistance / anchorDistance;
	if (ratio >= PINCH_STEP_RATIO) return -1;
	if (ratio <= 1 / PINCH_STEP_RATIO) return 1;
	return 0;
}

interface TouchPointLike {
	readonly clientX: number;
	readonly clientY: number;
}

export function touchDistance(a: TouchPointLike, b: TouchPointLike): number {
	return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

/**
 * Marks the current touch as a scroll for FullCalendar. Its pointer trackers
 * listen for any window `scroll` while a finger is down and then refuse to turn
 * that touch into a long-press drag, a selection or a date click — the same
 * outcome a pinch needs, since a pinch `preventDefault`s its moves and never
 * scrolls for real. Without it a finger resting on an event starts a drag
 * mid-pinch, and the zoom re-render strands that drag's copy on screen.
 */
export function markTouchAsScroll(win: Window): void {
	win.dispatchEvent(new Event("scroll"));
}
