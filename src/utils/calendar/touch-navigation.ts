/** -1 navigates to the previous period (swipe right), +1 to the next period (swipe left). */
export type SwipeDirection = -1 | 1;

export const SWIPE_MIN_DISTANCE_PX = 50;
export const SWIPE_HORIZONTAL_RATIO = 1.2;
export const SWIPE_MAX_DURATION_MS = 1400;
export const SWIPE_LOCK_DISTANCE_PX = 6;
export const SWIPE_EDGE_MARGIN_PX = 20;
export const TAP_MAX_MOVE_PX = 15;
export const DOUBLE_TAP_MAX_DELAY_MS = 350;
export const DOUBLE_TAP_MAX_DISTANCE_PX = 30;

export const CALENDAR_IGNORED_SWIPE_ORIGINS = ".fc-toolbar, .prisma-mobile-controls, input, textarea, select, button";
const DAY_HEADER_SELECTOR = ".fc-col-header-cell[data-date]";

function asElement(target: EventTarget | null): Element | null {
	if (!target) return null;
	const node = target as Partial<Node>;
	if (typeof node.instanceOf === "function") {
		return node.instanceOf(Element) ? (target as Element) : null;
	}
	return "closest" in target && typeof (target as Element).closest === "function" ? (target as Element) : null;
}

export interface TouchCoords {
	readonly clientX: number;
	readonly clientY: number;
}

export interface TapRecord {
	readonly dateStr: string;
	readonly time: number;
	readonly x: number;
	readonly y: number;
}

/**
 * Computes whether a single-finger touch gesture is a horizontal period swipe.
 * Swiping left (`dx < 0`) advances to the next period (`1`); swiping right (`dx > 0`)
 * returns to the previous period (`-1`).
 */
export function swipeNavigationDirection(start: TouchCoords, end: TouchCoords, elapsedMs: number): SwipeDirection | 0 {
	if (elapsedMs < 0 || elapsedMs > SWIPE_MAX_DURATION_MS) return 0;
	const dx = end.clientX - start.clientX;
	const dy = end.clientY - start.clientY;
	if (Math.abs(dx) < SWIPE_MIN_DISTANCE_PX) return 0;
	if (Math.abs(dx) < Math.abs(dy) * SWIPE_HORIZONTAL_RATIO) return 0;
	return dx < 0 ? 1 : -1;
}

export function isDoubleTapMatch(prev: TapRecord, next: TapRecord): boolean {
	if (prev.dateStr !== next.dateStr) return false;
	const dt = next.time - prev.time;
	if (dt < 0 || dt > DOUBLE_TAP_MAX_DELAY_MS) return false;
	return Math.hypot(next.x - prev.x, next.y - prev.y) <= DOUBLE_TAP_MAX_DISTANCE_PX;
}

export interface CalendarTouchNavigationOptions {
	container: HTMLElement;
	onPrev: () => void;
	onNext: () => void;
	/** Day-header double-tap / double-click; omit on a surface without day headers. */
	onOpenDay?: (dateStr: string) => void;
	/** A touch starting inside one of these never swipes (it belongs to the control). */
	ignoredOrigins?: string;
	isBlocked?: () => boolean;
	now?: () => number;
}

/**
 * Attaches horizontal swipe navigation (and, with `onOpenDay`, day-header
 * double-tap/double-click) to a container — the calendar grid, or the
 * Reflection tab stepping between events. Returns a cleanup function.
 */
export function attachCalendarTouchNavigation({
	container,
	onPrev,
	onNext,
	onOpenDay,
	ignoredOrigins = CALENDAR_IGNORED_SWIPE_ORIGINS,
	isBlocked = () => false,
	now = () => Date.now(),
}: CalendarTouchNavigationOptions): () => void {
	let activeTouch: { x: number; y: number; time: number; lockedHorizontal: boolean } | null = null;
	let lastTap: TapRecord | null = null;
	let lastTouchDoubleTapTime = -Infinity;

	const cancelTouch = (): void => {
		activeTouch = null;
	};

	const inSidebarEdgeZone = (touch: TouchCoords): boolean => {
		const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 0;
		return (
			viewportWidth > 0 &&
			(touch.clientX <= SWIPE_EDGE_MARGIN_PX || viewportWidth - touch.clientX <= SWIPE_EDGE_MARGIN_PX)
		);
	};

	// Obsidian's mobile swipe detector (left/right sidebar drawer) is a bubble-phase
	// touchstart on the workspace that bails when an ancestor of the target carries
	// `data-ignore-swipe` — its own opt-out. Deciding it here, in capture phase and
	// before any early return below, means a swipe that starts on the calendar is
	// never the drawer's, however fast, blocked or multi-finger; only a touch that
	// starts in the screen-edge zone is handed to the sidebar.
	const claimSwipe = (e: TouchEvent): void => {
		const touch = e.touches.item(0);
		if (touch && inSidebarEdgeZone(touch)) delete container.dataset["ignoreSwipe"];
		else container.dataset["ignoreSwipe"] = "true";
	};

	const onTouchStart = (e: TouchEvent): void => {
		if (e.touches.length !== 1 || isBlocked()) {
			cancelTouch();
			return;
		}
		const target = asElement(e.target);
		if (target?.closest(ignoredOrigins)) {
			cancelTouch();
			return;
		}
		const touch = e.touches[0];
		if (inSidebarEdgeZone(touch) && !target?.closest(DAY_HEADER_SELECTOR)) {
			cancelTouch();
			return;
		}
		activeTouch = { x: touch.clientX, y: touch.clientY, time: now(), lockedHorizontal: false };
	};

	const onTouchMove = (e: TouchEvent): void => {
		if (activeTouch === null) return;
		if (e.touches.length !== 1 || isBlocked()) {
			cancelTouch();
			return;
		}
		const move = e.touches[0];
		const dx = move.clientX - activeTouch.x;
		const dy = move.clientY - activeTouch.y;
		const absDx = Math.abs(dx);
		const absDy = Math.abs(dy);

		if (!activeTouch.lockedHorizontal) {
			if (absDy > TAP_MAX_MOVE_PX && absDy >= absDx) {
				cancelTouch();
				return;
			}
			if (absDx >= SWIPE_LOCK_DISTANCE_PX && absDx > absDy * SWIPE_HORIZONTAL_RATIO) {
				activeTouch.lockedHorizontal = true;
			}
		}

		if (activeTouch.lockedHorizontal) {
			e.preventDefault();
			e.stopPropagation();
		}
	};

	const onTouchEnd = (e: TouchEvent): void => {
		if (activeTouch === null) return;
		const start = activeTouch;
		activeTouch = null;

		if (e.touches.length !== 0 || e.changedTouches.length !== 1 || isBlocked()) return;

		const end = e.changedTouches[0];
		const endTime = now();
		const dx = end.clientX - start.x;
		const dy = end.clientY - start.y;

		if (Math.hypot(dx, dy) <= TAP_MAX_MOVE_PX) {
			const headerCell = asElement(e.target)?.closest<HTMLElement>(DAY_HEADER_SELECTOR) ?? null;
			const dateStr = headerCell?.getAttribute("data-date");
			if (!dateStr) return;

			const tap: TapRecord = { dateStr, time: endTime, x: end.clientX, y: end.clientY };
			if (lastTap && isDoubleTapMatch(lastTap, tap)) {
				lastTap = null;
				lastTouchDoubleTapTime = endTime;
				e.preventDefault();
				onOpenDay?.(dateStr);
			} else {
				lastTap = tap;
			}
			return;
		}

		lastTap = null;
		if (start.lockedHorizontal) {
			e.preventDefault();
			e.stopPropagation();
		}
		const direction = swipeNavigationDirection({ clientX: start.x, clientY: start.y }, end, endTime - start.time);
		if (direction === 1) onNext();
		else if (direction === -1) onPrev();
	};

	const onDoubleClick = (e: MouseEvent): void => {
		if (now() - lastTouchDoubleTapTime < 500) return;
		const headerCell = asElement(e.target)?.closest<HTMLElement>(DAY_HEADER_SELECTOR) ?? null;
		const dateStr = headerCell?.getAttribute("data-date");
		if (dateStr) onOpenDay?.(dateStr);
	};

	container.addEventListener("touchstart", claimSwipe, { capture: true, passive: true });
	container.addEventListener("touchstart", onTouchStart, { passive: true });
	container.addEventListener("touchmove", onTouchMove, { passive: false });
	container.addEventListener("touchend", onTouchEnd, { passive: false });
	container.addEventListener("touchcancel", cancelTouch, { passive: true });
	container.addEventListener("dblclick", onDoubleClick);

	return () => {
		delete container.dataset["ignoreSwipe"];
		container.removeEventListener("touchstart", claimSwipe, { capture: true });
		container.removeEventListener("touchstart", onTouchStart);
		container.removeEventListener("touchmove", onTouchMove);
		container.removeEventListener("touchend", onTouchEnd);
		container.removeEventListener("touchcancel", cancelTouch);
		container.removeEventListener("dblclick", onDoubleClick);
	};
}
