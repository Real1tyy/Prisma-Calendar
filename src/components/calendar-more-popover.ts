import type { MoreLinkArg } from "@fullcalendar/core";

/**
 * Sizing and placement for FullCalendar's `+N more` day popover.
 *
 * FullCalendar positions the popover's top edge against the day cell and then
 * lets it be whatever height its content wants — it never looks at the space
 * below. Our stylesheet used to cap the body at a fixed 300px, which turned a
 * crowded day into a five-row scrollbox floating in an empty window. Here we
 * hand the stylesheet the height the screen can actually afford, and pull the
 * popover upward when its natural top sits too low to be useful.
 *
 * It is also blind to sticky positioning: a week/day popover aligns to the top
 * of the whole grid, which a scrolled calendar hides even though the pinned
 * all-day row holding the link is still on screen. So we keep the popover inside
 * the visible area, and pin it whenever its link is pinned.
 */

/** Bare minimum of screen left below the popover, per the product decision. */
export const POPOVER_BOTTOM_GAP_PX = 30;

/** Matches FullCalendar's own `PADDING_FROM_VIEWPORT` so we never fight it. */
export const POPOVER_TOP_GAP_PX = 10;

/** Below this, shifting the popover up buys more than staying aligned with the day cell. */
export const POPOVER_MIN_HEIGHT_PX = 240;

/** Read by `.fc-popover` in `_fullcalendar-2.scss`. */
export const POPOVER_MAX_HEIGHT_VAR = "--prisma-popover-max-height";

/** Switches `.fc-popover` to `position: fixed` in `_fullcalendar-2.scss`. */
export const POPOVER_PINNED_ATTR = "data-prisma-pinned";

export interface MorePopoverLayout {
	/** Viewport-relative top the popover should end up at. */
	top: number;
	/** Height budget for the whole popover (header + scrolling body). */
	maxHeight: number;
}

export interface MorePopoverContext {
	viewportHeight: number;
	/** Viewport-relative top of the calendar's visible area — see {@link findVisibleTop}. */
	visibleTop: number;
	/** The clicked link stays on screen while the calendar scrolls — see {@link isPinnedLink}. */
	pinned: boolean;
}

export function computeMorePopoverLayout(
	naturalTop: number,
	{ viewportHeight, visibleTop }: Omit<MorePopoverContext, "pinned">
): MorePopoverLayout {
	const bottom = viewportHeight - POPOVER_BOTTOM_GAP_PX;
	const highestTop = Math.max(POPOVER_TOP_GAP_PX, visibleTop);

	// `min` keeps a comfortably-placed popover anchored to its day cell, `max`
	// stops a cramped viewport or a scrolled-away grid from hiding its header.
	const top = Math.max(highestTop, Math.min(naturalTop, bottom - POPOVER_MIN_HEIGHT_PX));

	return { top, maxHeight: Math.max(bottom - top, 0) };
}

/**
 * Where the calendar stops being hidden. The toolbar pins inside the scroll
 * container and normally decides; collapsed on a phone it has no box, which
 * leaves the container's own edge.
 */
export function findVisibleTop(harnessEl: Element): number {
	const toolbarEl = harnessEl.parentElement?.querySelector(":scope > .fc-header-toolbar");
	let scroller = harnessEl.parentElement;
	while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;

	return Math.max(toolbarEl?.getBoundingClientRect().bottom ?? 0, scroller?.getBoundingClientRect().top ?? 0);
}

/** Read off the rendered cell rather than the settings, so it holds for every view. */
export function isPinnedLink(linkEl: Element, harnessEl: Element): boolean {
	for (let el: Element | null = linkEl; el && el !== harnessEl; el = el.parentElement) {
		if (getComputedStyle(el).position === "sticky") return true;
	}
	return false;
}

export function expandMorePopover(popoverEl: HTMLElement, context: MorePopoverContext): void {
	const natural = popoverEl.getBoundingClientRect();
	const { top, maxHeight } = computeMorePopoverLayout(natural.top, context);

	// An attribute rather than a class: FullCalendar owns `className` and may rewrite it on re-render.
	popoverEl.toggleAttribute(POPOVER_PINNED_ATTR, context.pinned);

	// FullCalendar writes `top`/`left` inline, relative to the containing block —
	// and `fixed` just changed which one that is (not reliably the window: an
	// ancestor with containment captures it). So re-measure and shift by the
	// viewport-space delta rather than trying to re-derive the origin.
	const current = popoverEl.getBoundingClientRect();
	if (top !== current.top) {
		popoverEl.style.top = `${inlineOffset(popoverEl.style.top, popoverEl.offsetTop) + (top - current.top)}px`;
	}
	if (natural.left !== current.left) {
		popoverEl.style.left = `${inlineOffset(popoverEl.style.left, popoverEl.offsetLeft) + (natural.left - current.left)}px`;
	}

	popoverEl.style.setProperty(POPOVER_MAX_HEIGHT_VAR, `${maxHeight}px`);
}

function inlineOffset(inlineValue: string, fallback: number): number {
	const parsed = Number.parseFloat(inlineValue);
	return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * FullCalendar mounts the popover during its own render pass, so the element
 * doesn't exist yet when `moreLinkClick` fires. Retry across a few frames
 * instead of guessing how many the render takes.
 */
function scheduleMorePopoverExpand(harnessEl: Element, win: Window, pinned: boolean, remainingFrames = 5): void {
	win.requestAnimationFrame(() => {
		const popoverEl = harnessEl.querySelector<HTMLElement>(".fc-popover");
		if (popoverEl) {
			expandMorePopover(popoverEl, {
				viewportHeight: win.innerHeight,
				visibleTop: findVisibleTop(harnessEl),
				pinned,
			});
			return;
		}
		if (remainingFrames > 1) scheduleMorePopoverExpand(harnessEl, win, pinned, remainingFrames - 1);
	});
}

/**
 * `moreLinkClick` handler for every view that renders a day popover. Returning
 * `"popover"` keeps FullCalendar's default behaviour — we only piggyback on the
 * click to learn that a popover is about to exist.
 */
export function handleMoreLinkClick(arg: MoreLinkArg): "popover" {
	const target = arg.jsEvent.target as Element | null;
	const win = target?.ownerDocument.defaultView;
	// FullCalendar portals the popover into the clicked link's view harness, so
	// searching from there can't pick up another leaf's (or another window's).
	const harnessEl = target?.closest(".fc-view-harness");
	if (target && win && harnessEl) scheduleMorePopoverExpand(harnessEl, win, isPinnedLink(target, harnessEl));
	return "popover";
}
