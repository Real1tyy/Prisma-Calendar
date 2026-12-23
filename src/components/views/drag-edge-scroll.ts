import type { Calendar, EventApi } from "@fullcalendar/core";

import {
	addCls,
	DRAG_EDGE_THRESHOLD_PX,
	DRAG_VERTICAL_SCROLL_DELAY_MS,
	DRAG_VERTICAL_SCROLL_SPEED_PX,
	removeCls,
} from "../../constants";
import type { UntrackedDragCoordinator } from "../../core/untracked-drag-coordinator";
import {
	buildStickyAllDayDropDates,
	edgeDragAction,
	edgeScrollDirection,
	findStickyAllDayTargetDate,
	isInCalendarMiddle,
	resolveVerticalEdgeScrollDirection,
	visibleGridBand,
	type VerticalEdgeScrollDirection,
} from "../../utils/calendar/edge-scroll";
import { isPointInsideVisibleElement } from "../../utils/dom-utils";
import { locateUntrackedPanel } from "../../utils/phone-sidebar-view";

// The section's <tr> scrolls offscreen; its sticky <td> carries this visible body.
const ALL_DAY_DROP_ZONE = ".fc-timegrid .fc-daygrid-body";

/** What pins over the top of the time grid while it scrolls (toolbar, day headers, all-day row). */
const STICKY_GRID_COVERS = `.fc-header-toolbar, .fc-scrollgrid-section-header, ${ALL_DAY_DROP_ZONE}`;

export interface StickyAllDayDropPayload {
	event: EventApi;
	newDateTime: { start: string; end: string | undefined; allDay: true };
}

export interface DragEdgeScrollControllerOptions {
	getContainer: () => HTMLElement;
	hostEl: HTMLElement;
	calendarId: string;
	getCalendar: () => Calendar | null;
	getScrollDelayMs: () => number;
	/** The side this calendar's untracked sidebar lives on, open or not; `null` when it is switched off. */
	getSidebarSide: () => "left" | "right" | null;
	/** The mobile Lock and post-collapse grace ([[spec-untracked-sidebar-mobile-drag-interaction]]). */
	untrackedDrag: Pick<UntrackedDragCoordinator, "locked" | "graceUntil" | "clearGrace" | "revealSidebar" | "panelEl">;
	/** The Lock only counts on the phone layout, where its checkbox is shown. */
	isMobileLayout: () => boolean;
	/** A calendar block (not a row dragged in from the sidebar) — only that may open the sidebar. */
	isDraggingCalendarEvent: () => boolean;
	onStickyAllDayDrop: (payload: StickyAllDayDropPayload) => void;
}

/**
 * Coordinates horizontal edge-paging, vertical edge-scrolling, all-day strip
 * height pinning, and sticky all-day drop resolution during FullCalendar event
 * drags. Composed by `CalendarComponent` so drag-tracking state stays out of
 * the main view class.
 */
export class DragEdgeScrollController {
	private listener: ((e: PointerEvent | TouchEvent) => void) | null = null;
	private touchTarget: EventTarget | null = null;
	/** Kept from `start`: Obsidian repoints `activeDocument` when a phone sidebar opens mid-drag. */
	private doc: Document | null = null;
	private lastEdgeScrollTime = 0;
	private sidebarRevealRequested = false;
	private verticalScroller: HTMLElement | null = null;
	private verticalScrollDir: VerticalEdgeScrollDirection = null;
	private verticalBandEnteredAt = 0;
	private verticalScrollFrame: number | null = null;
	private initialScrollTop = 0;
	private stickyAllDayTargetDate: string | null = null;
	private stickyAllDayCellEl: HTMLElement | null = null;
	private handledStickyAllDayDrop = false;

	constructor(private readonly options: DragEdgeScrollControllerOptions) {}

	isActive(): boolean {
		return this.listener !== null;
	}

	/**
	 * Begin tracking pointer/touch movement for edge-scrolling and sticky all-day
	 * drop fallback on `eventDragStart`.
	 */
	start(touchTarget: EventTarget | null): void {
		const calendar = this.options.getCalendar();
		if (!calendar) return;

		this.handledStickyAllDayDrop = false;
		const viewType = calendar.view.type;
		if (viewType === "dayGridMonth" || viewType === "listWeek" || viewType === "multiMonthYear") {
			return;
		}

		const scrollDelay = this.options.getScrollDelayMs();
		this.pinAllDaySectionForDrag();

		// The time grid's scrollable element only exists, and only overflows, when
		// the view is zoomed in enough that the day doesn't fit.
		this.verticalScroller = this.findVerticalScroller();
		this.initialScrollTop = this.verticalScroller?.scrollTop ?? 0;

		// FullCalendar can detach the original touch target while rendering its
		// drag mirror. Its touchmove events then never reach document, so retain
		// the target just as FullCalendar does for its own touch tracking.
		this.listener = (e: PointerEvent | TouchEvent) => {
			const activeCalendar = this.options.getCalendar();
			if (!activeCalendar) return;
			const point = "touches" in e ? e.touches.item(0) : e;
			if (!point) return;

			this.handleVerticalScrollAndStickyDrop(point.clientX, point.clientY);
			this.handleHorizontalPaging(activeCalendar, point.clientX, point.clientY, scrollDelay);
		};

		this.doc = this.options.getContainer().ownerDocument;
		this.doc.addEventListener("pointermove", this.listener);
		this.touchTarget = touchTarget ?? this.doc;
		this.touchTarget.addEventListener("touchmove", this.listener as EventListener, { passive: true });
	}

	/**
	 * Stop tracking and clean up listeners/styles. When `droppedEvent` is
	 * provided (from `eventDragStop`) and the pointer was over a sticky all-day
	 * cell after a mid-drag scroll, fires `onStickyAllDayDrop` and marks the
	 * native `eventDrop` to be reverted.
	 */
	stop(droppedEvent?: EventApi): void {
		const stickyTargetDate = this.stickyAllDayTargetDate;
		this.unpinAllDaySectionForDrag();
		this.clearStickyAllDayDropTarget();

		if (this.listener) {
			this.doc?.removeEventListener("pointermove", this.listener);
			this.doc = null;
			this.touchTarget?.removeEventListener("touchmove", this.listener as EventListener);
			this.touchTarget = null;
			this.listener = null;
		}
		if (this.verticalScrollFrame !== null) {
			window.cancelAnimationFrame(this.verticalScrollFrame);
			this.verticalScrollFrame = null;
		}
		this.verticalScrollDir = null;
		this.verticalBandEnteredAt = 0;
		this.verticalScroller = null;
		this.initialScrollTop = 0;
		this.lastEdgeScrollTime = 0;
		this.sidebarRevealRequested = false;

		if (droppedEvent && stickyTargetDate) {
			this.handledStickyAllDayDrop = true;
			queueMicrotask(() => {
				this.handledStickyAllDayDrop = false;
			});
			this.options.onStickyAllDayDrop({
				event: droppedEvent,
				newDateTime: buildStickyAllDayDropDates(
					stickyTargetDate,
					droppedEvent.start,
					droppedEvent.end,
					droppedEvent.allDay
				),
			});
		}
	}

	/**
	 * Returns true once if `stop(event)` already handled the drop on a sticky
	 * all-day cell, signalling `eventDrop` to revert FullCalendar's stale drop.
	 */
	consumeHandledStickyDrop(): boolean {
		if (!this.handledStickyAllDayDrop) return false;
		this.handledStickyAllDayDrop = false;
		return true;
	}

	private handleVerticalScrollAndStickyDrop(clientX: number, clientY: number): void {
		if (!this.verticalScroller) return;

		const container = this.options.getContainer();
		const covers = [...container.querySelectorAll(STICKY_GRID_COVERS)].map((el) => el.getBoundingClientRect().bottom);
		const band = visibleGridBand(this.verticalScroller.getBoundingClientRect(), covers);
		const allDaySection = container.querySelector<HTMLElement>(ALL_DAY_DROP_ZONE);
		const allDayRect = allDaySection?.getBoundingClientRect() ?? null;
		const nextDir = resolveVerticalEdgeScrollDirection(clientY, band, DRAG_EDGE_THRESHOLD_PX, allDayRect);
		if (nextDir !== this.verticalScrollDir) {
			this.verticalScrollDir = nextDir;
			this.verticalBandEnteredAt = nextDir ? Date.now() : 0;
		}
		if (this.verticalScrollDir) this.ensureVerticalScrollLoop();

		// When scrollTop changed since pointerdown, FullCalendar's OffsetTracker
		// shifts the sticky all-day row's hitbox out of sync. Track and highlight
		// the actual sticky all-day cell under the pointer so drop still works.
		if (allDaySection && this.verticalScroller.scrollTop !== this.initialScrollTop) {
			this.updateStickyAllDayDropTarget(clientX, clientY, allDaySection, allDayRect);
		} else {
			this.clearStickyAllDayDropTarget();
		}
	}

	private handleHorizontalPaging(calendar: Calendar, clientX: number, clientY: number, scrollDelay: number): void {
		const container = this.options.getContainer();
		const now = Date.now();
		const calendarRect = container.getBoundingClientRect();
		const direction = edgeScrollDirection(clientX, calendarRect, DRAG_EDGE_THRESHOLD_PX);
		const { untrackedDrag } = this.options;
		const located = locateUntrackedPanel(container.ownerDocument, this.options.calendarId, untrackedDrag.panelEl);
		const shift = located?.shift ?? 0;
		const box = located?.panel.getBoundingClientRect();
		const panelRect = box
			? { left: box.left - shift, right: box.right - shift, width: box.width, height: box.height }
			: null;
		// Reaching the middle ends the post-collapse grace: from here both edges page as usual.
		if (isInCalendarMiddle(clientX, calendarRect)) untrackedDrag.clearGrace();
		const action = edgeDragAction({
			direction,
			now,
			lastPagedAt: this.lastEdgeScrollTime,
			delayMs: scrollDelay,
			calendarRect,
			panelRect,
			overPanel: isPointInsideVisibleElement(clientX + shift, clientY, located?.panel),
			sidebarSide: this.options.getSidebarSide(),
			locked: untrackedDrag.locked && this.options.isMobileLayout(),
			canOpenSidebar: this.options.isDraggingCalendarEvent(),
			graceUntil: untrackedDrag.graceUntil,
		});
		if (action === "open-sidebar") {
			if (!this.sidebarRevealRequested) untrackedDrag.revealSidebar();
			this.sidebarRevealRequested = true;
			return;
		}
		this.sidebarRevealRequested = false;
		if (action !== "page" || !direction) return;

		this.lastEdgeScrollTime = now;
		if (direction === "prev") {
			calendar.prev();
		} else {
			calendar.next();
		}
	}

	/**
	 * Freeze the all-day section at its current rendered height for the life of
	 * the drag so mid-drag navigation doesn't shift timed-grid hit geometry.
	 */
	private pinAllDaySectionForDrag(): void {
		const container = this.options.getContainer();
		const allDayScroller = container.querySelector<HTMLElement>(
			".fc-timegrid .fc-scrollgrid-section-body:first-of-type .fc-scroller"
		);
		if (!allDayScroller) return;
		container.style.setProperty("--prisma-drag-allday-height", `${allDayScroller.getBoundingClientRect().height}px`);
		addCls(container, "drag-allday-pinned");
	}

	private unpinAllDaySectionForDrag(): void {
		const container = this.options.getContainer();
		removeCls(container, "drag-allday-pinned");
		container.style.removeProperty("--prisma-drag-allday-height");
	}

	private findVerticalScroller(): HTMLElement | null {
		const scroller =
			this.options.hostEl.querySelector<HTMLElement>(".prisma-tab-content") ??
			this.options.hostEl.querySelector<HTMLElement>(".view-content");
		if (!scroller || scroller.scrollHeight <= scroller.clientHeight) return null;
		return scroller;
	}

	private ensureVerticalScrollLoop(): void {
		if (this.verticalScrollFrame !== null) return;
		const step = () => {
			const dir = this.verticalScrollDir;
			const scroller = this.verticalScroller;
			if (!dir || !scroller) {
				this.verticalScrollFrame = null;
				return;
			}
			if (Date.now() - this.verticalBandEnteredAt >= DRAG_VERTICAL_SCROLL_DELAY_MS) {
				scroller.scrollTop += dir === "up" ? -DRAG_VERTICAL_SCROLL_SPEED_PX : DRAG_VERTICAL_SCROLL_SPEED_PX;
			}
			this.verticalScrollFrame = window.requestAnimationFrame(step);
		};
		this.verticalScrollFrame = window.requestAnimationFrame(step);
	}

	private updateStickyAllDayDropTarget(
		clientX: number,
		clientY: number,
		allDaySection: HTMLElement,
		allDayRect: DOMRect | null
	): void {
		const dayEls = [...allDaySection.querySelectorAll<HTMLElement>(".fc-day[data-date]")];
		const cellRects = dayEls.map((el) => {
			const rect = el.getBoundingClientRect();
			return { date: el.dataset["date"] ?? "", left: rect.left, right: rect.right };
		});
		const targetDate = findStickyAllDayTargetDate(clientX, clientY, allDayRect, cellRects);
		if (!targetDate) {
			this.clearStickyAllDayDropTarget();
			return;
		}
		const targetEl = dayEls.find((el) => el.dataset["date"] === targetDate) ?? null;
		if (this.stickyAllDayCellEl && this.stickyAllDayCellEl !== targetEl) {
			removeCls(this.stickyAllDayCellEl, "allday-drop-target");
		}
		this.stickyAllDayTargetDate = targetDate;
		this.stickyAllDayCellEl = targetEl;
		if (targetEl) {
			addCls(targetEl, "allday-drop-target");
		}
	}

	private clearStickyAllDayDropTarget(): void {
		if (this.stickyAllDayCellEl) {
			removeCls(this.stickyAllDayCellEl, "allday-drop-target");
			this.stickyAllDayCellEl = null;
		}
		this.stickyAllDayTargetDate = null;
	}
}
