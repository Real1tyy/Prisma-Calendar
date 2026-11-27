import { buildColorGradient, ColorEvaluator, MS_PER_DAY, showModal, toLocalISOString } from "@real1ty/obsidian-plugins";
import type { App } from "obsidian";
import { DataSet } from "vis-data";
import { Timeline, type DataItem, type TimelineOptions } from "vis-timeline";

import { cls, tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import { showEventPreviewModal, type PreviewEventData } from "../../../react/modals/preview/event-preview-modal";
import type { CalendarEvent } from "../../../types/calendar";
import type { SingleCalendarConfig } from "../../../types/settings";
import { allDayEnd } from "../../../utils/dates/all-day";
import { resolveAllEventColors, resolveTextColor } from "../../../utils/events/color";
import { cleanupTitle } from "../../../utils/events/naming";
import { buildEventTooltip } from "../../../utils/format";
import { injectOverflowDots } from "../../calendar-event-renderer";

const RANGE_CHANGE_DEBOUNCE_MS = 200;
const RANGE_BUFFER_FACTOR = 0.25;
const ALL_DAY_DISPLAY_HOURS = 4;

export interface EventSeriesTimelineConfig {
	/** Static event set (e.g., series/category subset). When omitted, queries eventStore by visible range. */
	events?: CalendarEvent[];
	/** Optional title shown above the timeline (used in modal context). */
	title?: string;
	fillContainer?: boolean;
	eventFilter?: (event: CalendarEvent) => boolean;
}

export interface TimelineHandle {
	/** Empty consumer slot in the toolbar — mount React widgets (e.g., FilterBar) here. */
	readonly toolbarLeft: HTMLElement;
	destroy: () => void;
	invalidateAndRefetch: () => void;
	setEventFilter: (filter: ((event: CalendarEvent) => boolean) | undefined) => void;
}

// ─── Range Tracker ───────────────────────────────────────────

interface FetchedRange {
	start: number;
	end: number;
}

class FetchedRangeTracker {
	private ranges: FetchedRange[] = [];

	addRange(start: number, end: number): void {
		this.ranges.push({ start, end });
		this.mergeOverlapping();
	}

	getUncoveredRanges(start: number, end: number): FetchedRange[] {
		const uncovered: FetchedRange[] = [];
		let cursor = start;

		for (const range of this.ranges) {
			if (range.start > cursor) {
				uncovered.push({ start: cursor, end: Math.min(range.start, end) });
			}
			cursor = Math.max(cursor, range.end);
			if (cursor >= end) break;
		}

		if (cursor < end) {
			uncovered.push({ start: cursor, end });
		}

		return uncovered;
	}

	clear(): void {
		this.ranges = [];
	}

	private mergeOverlapping(): void {
		if (this.ranges.length <= 1) return;
		this.ranges.sort((a, b) => a.start - b.start);
		const merged: FetchedRange[] = [this.ranges[0]];
		for (let i = 1; i < this.ranges.length; i++) {
			const last = merged[merged.length - 1];
			const curr = this.ranges[i];
			if (curr.start <= last.end) {
				last.end = Math.max(last.end, curr.end);
			} else {
				merged.push(curr);
			}
		}
		this.ranges = merged;
	}
}

// ─── Helpers ─────────────────────────────────────────────────

function filterEventsByRange(events: CalendarEvent[], startMs: number, endMs: number): CalendarEvent[] {
	return events.filter((e) => {
		const ms = new Date(e.start).getTime();
		return ms >= startMs && ms <= endMs;
	});
}

// ─── Rendering ───────────────────────────────────────────────

export function renderTimelineInto(
	container: HTMLElement,
	app: App,
	bundle: CalendarBundle,
	config: EventSeriesTimelineConfig
): TimelineHandle {
	let timeline: Timeline | null = null;
	let items: DataSet<DataItem> | null = null;
	const eventMap = new Map<string, CalendarEvent>();
	const colorEvaluator = new ColorEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);
	const rangeTracker = new FetchedRangeTracker();
	let rangeChangeTimer: number | null = null;
	let resizeObserver: ResizeObserver | null = null;

	container.addClass(cls("timeline-modal"));

	if (config.title) {
		const titleHeader = container.createDiv(cls("timeline-modal-header"));
		titleHeader.createEl("h2", { text: config.title });
	}

	const headerRow = container.createDiv(cls("view-header-row"));
	const headerLeft = headerRow.createDiv(cls("view-header-left"));
	const headerRight = headerRow.createDiv(cls("view-header-right"));

	const dateGroup = headerRight.createDiv({
		cls: cls("timeline-nav-date-group"),
		attr: { "data-testid": tid("timeline-nav") },
	});

	const createNumericInput = (placeholder: string, min: string, max: string): HTMLInputElement =>
		dateGroup.createEl("input", {
			type: "number",
			cls: cls("timeline-nav-input"),
			attr: { placeholder, min, max },
		});

	const yearInput = createNumericInput("Year", "1900", "2100");
	const monthInput = createNumericInput("Month", "1", "12");
	const dayInput = createNumericInput("Day", "1", "31");

	const now = new Date();
	yearInput.value = String(now.getFullYear());
	monthInput.value = String(now.getMonth() + 1);
	dayInput.value = String(now.getDate());

	const goBtn = dateGroup.createEl("button", {
		text: "Go",
		cls: cls("timeline-nav-btn"),
	});

	const todayBtn = dateGroup.createEl("button", {
		text: "Today",
		cls: cls("timeline-nav-btn"),
	});

	function navigateToInput(): void {
		if (!timeline) return;

		const year = parseInt(yearInput.value);
		const month = parseInt(monthInput.value) || 1;
		const day = parseInt(dayInput.value) || 1;

		if (isNaN(year)) return;

		const target = new Date(year, month - 1, day);
		if (isNaN(target.getTime())) return;

		timeline.moveTo(target);
	}

	function navigateToToday(): void {
		if (!timeline) return;

		const today = new Date();
		yearInput.value = String(today.getFullYear());
		monthInput.value = String(today.getMonth() + 1);
		dayInput.value = String(today.getDate());
		timeline.moveTo(today);
	}

	goBtn.addEventListener("click", navigateToInput);
	todayBtn.addEventListener("click", navigateToToday);

	const onEnter = (e: KeyboardEvent) => {
		if (e.key === "Enter") navigateToInput();
	};
	yearInput.addEventListener("keydown", onEnter);
	monthInput.addEventListener("keydown", onEnter);
	dayInput.addEventListener("keydown", onEnter);

	const timelineContainer = container.createDiv({
		cls: cls("timeline-modal-container"),
		attr: { "data-testid": tid("timeline-container") },
	});

	function openPreviewModal(event: CalendarEvent): void {
		const previewEvent: PreviewEventData = {
			title: event.title,
			start: new Date(event.start),
			end: event.end ? new Date(event.end) : null,
			allDay: event.type === "allDay",
			extendedProps: { filePath: event.ref.filePath },
		};
		showEventPreviewModal(app, bundle, previewEvent);
	}

	const itemDotColors = new Map<string, string[]>();

	function toItem(event: CalendarEvent, settings: SingleCalendarConfig) {
		const startDate = new Date(event.start);
		const allColors = resolveAllEventColors(event.meta, bundle, colorEvaluator);
		const eventColor = allColors[0] || settings.defaultNodeColor;
		const textColor = resolveTextColor(eventColor, settings);
		const colorModeCount = settings.colorMode === "off" ? 0 : Number(settings.colorMode);
		const rawTitle = cleanupTitle(event.title);
		const tooltip = buildEventTooltip(event, settings);

		const classes: string[] = [cls("timeline-item")];
		if (event.skipped) classes.push(cls("timeline-item-skipped"));
		classes.push(event.type === "allDay" ? cls("timeline-item-allday") : cls("timeline-item-timed"));

		const styleParts: string[] = [];
		if (colorModeCount >= 2 && allColors.length >= 2) {
			const gradientColors = allColors.slice(0, colorModeCount);
			styleParts.push(`background-image: ${buildColorGradient(gradientColors)};`);
		} else if (eventColor) {
			styleParts.push(`background-color: ${eventColor};`);
		}
		if (textColor) styleParts.push(`color: ${textColor};`);

		if (settings.showEventColorDots) {
			const appliedCount = settings.colorMode === "off" ? 0 : Math.min(colorModeCount, allColors.length);
			const overflowColors = allColors.slice(appliedCount);
			if (overflowColors.length > 0) {
				itemDotColors.set(event.ref.filePath, overflowColors.slice(0, 6));
			} else {
				itemDotColors.delete(event.ref.filePath);
			}
		}

		const base = {
			id: event.ref.filePath,
			content: rawTitle,
			title: tooltip,
			start: startDate,
			className: classes.join(" "),
			style: styleParts.join(" "),
		};

		if (event.type === "timed" && event.end) {
			return { ...base, end: new Date(event.end), type: "range" as const };
		}

		if (event.type === "allDay") {
			const nextDay = new Date(startDate);
			nextDay.setDate(nextDay.getDate() + 1);
			let end = new Date(allDayEnd(event.start, event.end));
			if (end <= nextDay) {
				end = new Date(startDate);
				end.setHours(startDate.getHours() + ALL_DAY_DISPLAY_HOURS);
			}
			return { ...base, end, type: "range" as const };
		}

		return { ...base, type: "point" as const };
	}

	function injectTimelineDots(): void {
		for (const visItem of Array.from(timelineContainer.querySelectorAll<HTMLElement>(".vis-item"))) {
			const title = visItem.querySelector(".vis-item-content")?.textContent.trim();
			if (!title) continue;

			let matchedPath: string | undefined;
			for (const [path, event] of eventMap) {
				if (cleanupTitle(event.title) === title) {
					matchedPath = path;
					break;
				}
			}
			if (!matchedPath) continue;

			const colors = itemDotColors.get(matchedPath) ?? [];
			injectOverflowDots(visItem, colors, cls("compact-color-dots"), cls("compact-color-dot"));
		}
	}

	function scheduleInjectDots(): void {
		window.requestAnimationFrame(() => injectTimelineDots());
	}

	// ─── Data Fetching ───────────────────────────────────────

	async function fetchEventsForRange(startMs: number, endMs: number): Promise<CalendarEvent[]> {
		if (config.events) {
			return filterEventsByRange(config.events, startMs, endMs);
		}
		return bundle.eventStore.getEvents({
			start: toLocalISOString(new Date(startMs)),
			end: toLocalISOString(new Date(endMs)),
		});
	}

	function addOrUpdateEvents(events: CalendarEvent[]): void {
		if (!timeline || !items) return;

		const filtered = config.eventFilter ? events.filter(config.eventFilter) : events;
		const settings = bundle.settingsStore.currentSettings;
		const toAdd: ReturnType<typeof toItem>[] = [];
		const toUpdate: ReturnType<typeof toItem>[] = [];

		for (const event of filtered) {
			const id = event.ref.filePath;
			const existing = eventMap.get(id);
			const item = toItem(event, settings);

			if (!existing) {
				toAdd.push(item);
			} else if (
				existing.start !== event.start ||
				existing.title !== event.title ||
				existing.skipped !== event.skipped
			) {
				toUpdate.push(item);
			}

			eventMap.set(id, event);
		}

		if (toAdd.length > 0) items.add(toAdd);
		if (toUpdate.length > 0) items.update(toUpdate);
		scheduleInjectDots();
	}

	function rebuildAllEvents(): void {
		if (!timeline || !items) return;

		// eventMap is the authoritative cache of every fetched event; filter
		// changes must NEVER mutate it, otherwise clearing the filter has
		// nothing to repopulate from until a full refetch.
		const allEvents = [...eventMap.values()];
		const filtered = config.eventFilter ? allEvents.filter(config.eventFilter) : allEvents;
		const settings = bundle.settingsStore.currentSettings;

		const filteredIds = new Set(filtered.map((e) => e.ref.filePath));
		const toRemove: string[] = [];

		for (const id of items.getIds()) {
			if (!filteredIds.has(String(id))) {
				toRemove.push(String(id));
			}
		}

		const toAdd: ReturnType<typeof toItem>[] = [];
		const toUpdate: ReturnType<typeof toItem>[] = [];

		for (const event of filtered) {
			const id = event.ref.filePath;
			const item = toItem(event, settings);
			if (items.get(id)) {
				toUpdate.push(item);
			} else {
				toAdd.push(item);
			}
		}

		if (toRemove.length > 0) items.remove(toRemove);
		if (toAdd.length > 0) items.add(toAdd);
		if (toUpdate.length > 0) items.update(toUpdate);
		scheduleInjectDots();
	}

	async function fetchVisibleRange(): Promise<void> {
		if (!timeline || !items) return;

		const window = timeline.getWindow();
		const windowSpan = window.end.getTime() - window.start.getTime();
		const buffer = windowSpan * RANGE_BUFFER_FACTOR;
		const fetchStart = window.start.getTime() - buffer;
		const fetchEnd = window.end.getTime() + buffer;

		const uncovered = rangeTracker.getUncoveredRanges(fetchStart, fetchEnd);
		if (uncovered.length === 0) return;

		for (const range of uncovered) {
			const events = await fetchEventsForRange(range.start, range.end);
			addOrUpdateEvents(events);
			rangeTracker.addRange(range.start, range.end);
		}
	}

	function onRangeChanged(): void {
		if (rangeChangeTimer) window.clearTimeout(rangeChangeTimer);
		rangeChangeTimer = window.setTimeout(() => {
			rangeChangeTimer = null;
			void fetchVisibleRange();
		}, RANGE_CHANGE_DEBOUNCE_MS);
	}

	function invalidateAndRefetch(): void {
		rangeTracker.clear();
		eventMap.clear();
		if (items) {
			items.clear();
		}
		void fetchVisibleRange();
	}

	// ─── Timeline Init ───────────────────────────────────────

	function initTimeline(): void {
		items = new DataSet<DataItem>();

		const nowMs = Date.now();
		const halfWeek = 3.5 * MS_PER_DAY;
		const fillContainer = config.fillContainer === true;

		const options: TimelineOptions = {
			editable: false,
			selectable: false,
			showCurrentTime: true,
			zoomable: true,
			moveable: true,
			height: "600px",
			margin: { item: 10 },
			orientation: "top",
			start: new Date(nowMs - halfWeek),
			end: new Date(nowMs + halfWeek),
			zoomMin: MS_PER_DAY,
			zoomMax: 31536000000 * 10,
			stack: true,
			verticalScroll: true,
		};

		if (!fillContainer) options.maxHeight = "600px";

		timelineContainer.empty();
		timeline = new Timeline(timelineContainer, items, options);

		if (fillContainer) {
			let lastAppliedHeight = -1;
			const applyContainerHeight = () => {
				if (!timeline) return;
				const h = timelineContainer.clientHeight;
				if (h <= 0 || Math.abs(h - lastAppliedHeight) < 2) return;
				lastAppliedHeight = h;
				timeline.setOptions({ height: `${h}px` });
			};
			resizeObserver = new ResizeObserver(applyContainerHeight);
			resizeObserver.observe(timelineContainer);
			window.requestAnimationFrame(applyContainerHeight);
		}

		type TimelineInteraction = { item?: string | null; event?: MouseEvent };
		timeline.on("click", (properties: TimelineInteraction) => {
			const itemId = properties.item;
			if (!itemId) return;
			const event = eventMap.get(itemId);
			if (event) openPreviewModal(event);
		});

		timeline.on("rangechanged", onRangeChanged);
	}

	// ─── Initialize ──────────────────────────────────────────

	initTimeline();
	void fetchVisibleRange();

	return {
		toolbarLeft: headerLeft,
		destroy: () => {
			if (rangeChangeTimer) {
				window.clearTimeout(rangeChangeTimer);
				rangeChangeTimer = null;
			}
			if (resizeObserver) {
				resizeObserver.disconnect();
				resizeObserver = null;
			}
			if (timeline) {
				timeline.destroy();
				timeline = null;
				items = null;
			}
			colorEvaluator.destroy();
			container.empty();
		},
		invalidateAndRefetch,
		setEventFilter: (filter) => {
			if (filter) {
				config.eventFilter = filter;
			} else {
				delete config.eventFilter;
			}
			rebuildAllEvents();
		},
	};
}

export function showTimelineModal(app: App, bundle: CalendarBundle, config: EventSeriesTimelineConfig): void {
	let handle: TimelineHandle | null = null;
	showModal({
		app,
		cls: cls("timeline-modal"),
		render: (el) => {
			handle = renderTimelineInto(el, app, bundle, config);
		},
		cleanup: () => {
			handle?.destroy();
			handle = null;
		},
	});
}
