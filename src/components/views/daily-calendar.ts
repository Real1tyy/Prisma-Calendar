import { Calendar } from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import { ColorEvaluator, deepEqualJsonLike, IconEvaluator, toLocalISOString } from "@real1ty/obsidian-plugins";
import type { App } from "obsidian";
import { merge, type Subscription } from "rxjs";

import { cls } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import type { FCPrismaEventInput } from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import { getCalendarRenderingKey } from "../../utils/calendar/settings";
import { isFileBackedEvent } from "../../utils/events/classification";
import { invalidatePropertyExtractionCache } from "../../utils/filters/expressions";
import { parseFCExtendedProps } from "../../utils/frontmatter/extended-props";
import { UNTRACKED_CALENDAR_ID_ATTR } from "../../utils/untracked-sidebar";
import type { CalendarHost } from "../calendar-host";
import { EventContextMenu } from "../event-context-menu";
import { mountSearchFilter } from "../toolbar-filter-mount";
import { EventFeed } from "./event-feed";
import { mountEventLoadProgress } from "./event-load-progress-mount";
import {
	applyContainerStyles,
	attachSharedUntrackedCalendarDragBridge,
	buildCalendarIconCache,
	buildCoreCalendarOptions,
	buildSharedEventClassNames,
	buildSharedEventContent,
	buildSharedEventDidMount,
	CLICK_THRESHOLD_MS,
	extractSharedEventUpdateInfo,
	handleSharedDateClick,
	handleSharedDateSelection,
	handleSharedEventClick,
	handleSharedEventUpdate,
	handleSharedExternalUntrackedDrop,
	installDragGuards,
	mapEventToPrismaInput,
	SELECTION_GUARD_DELAY_MS,
	syncCalendarSettings,
	type SharedCalendarDeps,
} from "./shared-calendar-options";

export interface DailyDragCapture {
	filePath: string;
	oldStart: Date;
	oldEnd: Date | null;
	allDay: boolean;
}

/**
 * Shared state that lets sibling daily-calendar instances (e.g. the two panes
 * of Dual Daily) coordinate a cross-calendar drag. The source pane writes the
 * original event datetime here on drag start; the destination pane reads it in
 * eventReceive to build the update command.
 */
export interface DailyDragState {
	current: DailyDragCapture | null;
}

export interface DailyCalendarHandle {
	calendar: Calendar;
	destroy: () => void;
	getDate: () => Date;
	prev: () => void;
	next: () => void;
}

export type EmbeddedCalendarView = "timeGridDay" | "dayGridMonth";

export interface DailyCalendarConfig {
	onDateChange?: (date: Date) => void;
	sharedDragState?: DailyDragState;
	/** FullCalendar view to lock the embedded calendar into. Defaults to `timeGridDay`. */
	initialView?: EmbeddedCalendarView;
}

/**
 * Creates a FullCalendar instance locked to timeGridDay view that reuses
 * the full CalendarComponent rendering and interaction model.
 * Used by Daily+Stats and Dual Daily tabs.
 */
export function createDailyCalendar(
	container: HTMLElement,
	app: App,
	bundle: CalendarBundle,
	config?: DailyCalendarConfig
): DailyCalendarHandle {
	const calendarContainer = container.createDiv({
		cls: cls("calendar-container"),
		attr: { [UNTRACKED_CALENDAR_ID_ATTR]: bundle.calendarId },
	});
	bundle.refreshUntrackedSidebar();
	const untrackedDragBridge = attachSharedUntrackedCalendarDragBridge({
		container: calendarContainer,
		bundle,
		onDropped: () => {
			if (config?.sharedDragState) config.sharedDragState.current = null;
		},
	});
	const colorEvaluator = new ColorEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);
	const iconEvaluator = new IconEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);
	let previousRenderingKey = getCalendarRenderingKey(bundle.settingsStore.currentSettings);
	const subscriptions: Subscription[] = [];
	let isIndexingComplete = false;
	let refreshRafId: number | null = null;
	let isRefreshing = false;
	let pendingRefreshRequest = false;
	let calendarIconCache = buildCalendarIconCache(bundle);
	let mouseDownTime = 0;
	let isHandlingSelection = false;
	let cachedNow = new Date();
	let cachedTodayStart = new Date(cachedNow.getFullYear(), cachedNow.getMonth(), cachedNow.getDate());

	const calendarHost: CalendarHost = {
		navigateToDate: (date) => calendar.gotoDate(date),
		highlightEventByPath: () => {},
		enterPrerequisiteSelectionMode: () => {},
	};

	const deps: SharedCalendarDeps = {
		app,
		bundle,
		container: calendarContainer,
		colorEvaluator,
		iconEvaluator,
		calendarHost,
		getCalendarIconCache: () => calendarIconCache,
	};

	const eventContextMenu = new EventContextMenu(app, bundle, calendarHost);

	const eventContentCallback = buildSharedEventContent(deps);
	const eventClassNamesCallback = buildSharedEventClassNames(deps, () => ({
		now: cachedNow,
		todayStart: cachedTodayStart,
	}));

	const settings = bundle.settingsStore.currentSettings;
	// The callback only runs during a drag, long after `calendar` below is assigned.
	const coreOptions = buildCoreCalendarOptions(settings, (id) => calendar.getEventById(id));

	const calendar = new Calendar(calendarContainer, {
		...coreOptions,
		plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
		initialView: config?.initialView ?? "timeGridDay",

		headerToolbar: {
			left: "prev,next today",
			center: "title",
			right: "",
		},

		editable: true,
		eventStartEditable: true,
		eventDurationEditable: true,
		eventResizableFromStart: true,

		selectable: true,
		selectMirror: true,
		unselectAuto: true,
		unselectCancel: ".modal",

		droppable: true,
		dropAccept: () => !bundle.untrackedDrag.rowOverSidebar,

		fixedMirrorParent: activeDocument.body,

		eventAllow: (_dropInfo, draggedEvent) => {
			return draggedEvent ? isFileBackedEvent(draggedEvent) : false;
		},

		eventDragStart: (info) => {
			untrackedDragBridge.onEventDragStart(info.event, info.jsEvent.target);
			const state = config?.sharedDragState;
			if (!state) return;
			if (!info.event.start || !isFileBackedEvent(info.event)) {
				state.current = null;
				return;
			}
			state.current = {
				filePath: parseFCExtendedProps(info.event).filePath,
				oldStart: info.event.start,
				oldEnd: info.event.end,
				allDay: info.event.allDay,
			};
		},

		eventDragStop: () => {
			untrackedDragBridge.onEventDragStop();
		},

		drop: (info) => void handleSharedExternalUntrackedDrop(app, bundle, info, "DailyCalendar"),

		eventReceive: (info) => {
			const state = config?.sharedDragState;
			const capture = state?.current ?? null;
			if (state) state.current = null;

			// Drop the ghost event: the event store will re-add the real event
			// at its new datetime once the file write propagates.
			info.event.remove();

			if (!capture) return;

			const updateInfo = extractSharedEventUpdateInfo({
				event: {
					title: info.event.title,
					start: info.event.start,
					end: info.event.end,
					allDay: info.event.allDay,
					extendedProps: { ...info.event.extendedProps, filePath: capture.filePath },
				},
				oldEvent: { start: capture.oldStart, end: capture.oldEnd, allDay: capture.allDay },
				revert: () => {},
			});
			void handleSharedEventUpdate(app, bundle, updateInfo, "Error moving event across panes:", "DailyCalendar");
		},

		eventContent: (arg) => eventContentCallback(arg),

		eventClassNames: (arg) => eventClassNamesCallback(arg),

		eventDidMount: (info) => eventDidMountCallback(info),

		eventClick: (info) => handleSharedEventClick(app, bundle, info.event),

		eventMouseEnter: () => {},

		eventDrop: (info) => {
			void handleSharedEventUpdate(
				app,
				bundle,
				extractSharedEventUpdateInfo(info),
				"Error updating event dates:",
				"DailyCalendar"
			);
		},

		eventResize: (info) => {
			void handleSharedEventUpdate(
				app,
				bundle,
				extractSharedEventUpdateInfo(info),
				"Error updating event duration:",
				"DailyCalendar"
			);
		},

		dateClick: (info) => {
			if (!isHandlingSelection) {
				handleSharedDateClick(app, bundle, calendar, info);
			}
			window.setTimeout(() => {
				isHandlingSelection = false;
			}, SELECTION_GUARD_DELAY_MS);
		},

		select: (info) => {
			const now = Date.now();
			const timeSinceMouseDown = now - mouseDownTime;
			if (timeSinceMouseDown < CLICK_THRESHOLD_MS) {
				calendar.unselect();
			} else {
				isHandlingSelection = true;
				handleSharedDateSelection(app, bundle, calendar, info);
			}
		},

		datesSet: () => {
			cachedNow = new Date();
			cachedTodayStart = new Date(cachedNow.getFullYear(), cachedNow.getMonth(), cachedNow.getDate());
			// Whatever was still loading belongs to the range just left.
			eventFeed.cancel();
			config?.onDateChange?.(calendar.getDate());
			scheduleRefresh();
		},

		height: "100%",
	});

	const eventDidMountCallback = buildSharedEventDidMount(deps, eventContextMenu, () => null);

	const eventFeed = new EventFeed(calendar, { isPaused: () => dragGuards.isActive() });
	const unmountLoadProgress = mountEventLoadProgress(container, eventFeed, app);
	const dragGuards = installDragGuards(calendar, calendarContainer);
	calendar.render();

	const searchFilter = mountSearchFilter({
		app,
		container: calendarContainer,
		onFilterChange: () => scheduleRefresh(),
	});

	calendarContainer.addEventListener("mousedown", () => (mouseDownTime = Date.now()));

	applyContainerStyles(calendarContainer, settings);

	const resizeObserver = new ResizeObserver(() => calendar.updateSize());
	resizeObserver.observe(container);

	// ─── Event Refresh ───────────────────────────────────────────

	function scheduleRefresh(): void {
		if (isRefreshing) {
			pendingRefreshRequest = true;
			return;
		}
		if (refreshRafId !== null) return;

		refreshRafId = window.requestAnimationFrame(() => {
			refreshRafId = null;
			isRefreshing = true;
			pendingRefreshRequest = false;
			void refreshEvents();
		});
	}

	function releaseRefreshLock(): void {
		isRefreshing = false;
		if (pendingRefreshRequest) {
			pendingRefreshRequest = false;
			scheduleRefresh();
		}
	}

	async function refreshEvents(): Promise<void> {
		if (!isIndexingComplete) {
			releaseRefreshLock();
			return;
		}

		const signal = eventFeed.begin();
		try {
			const { activeStart, activeEnd } = calendar.view;
			const start = toLocalISOString(activeStart);
			const end = toLocalISOString(activeEnd);

			const events = await bundle.eventStore.getEvents({ start, end });
			const visibleEvents: FCPrismaEventInput[] = events
				.filter((event) => searchFilter.shouldInclude({ meta: event.meta, title: event.title }))
				.map((event) => mapEventToPrismaInput(event, bundle, colorEvaluator));

			await eventFeed.sync(visibleEvents, signal);
		} catch (error) {
			console.error("[DailyCalendar] Error refreshing events:", error);
		}

		releaseRefreshLock();
	}

	// ─── Subscriptions ───────────────────────────────────────────

	const indexingSub = bundle.fileRepository.indexingComplete$.subscribe((complete) => {
		isIndexingComplete = complete;
		if (complete) scheduleRefresh();
	});
	subscriptions.push(indexingSub);

	const storeSub = merge(bundle.eventStore.changes$, bundle.recurringEventManager.changes$).subscribe(() =>
		scheduleRefresh()
	);
	subscriptions.push(storeSub);

	const settingsSub = bundle.settingsStore.settings$.subscribe((s: SingleCalendarConfig) => {
		syncCalendarSettings(calendar, s);
		applyContainerStyles(calendarContainer, s);
		const nextKey = getCalendarRenderingKey(s);
		if (nextKey !== previousRenderingKey) {
			previousRenderingKey = nextKey;
			invalidatePropertyExtractionCache();
			eventFeed.invalidate();
			scheduleRefresh();
		}
	});
	subscriptions.push(settingsSub);

	const mainSettingsSub = bundle.settingsStore.mainSettingsStore.settings$.subscribe(() => {
		const nextIcons = buildCalendarIconCache(bundle);
		if (deepEqualJsonLike([...nextIcons], [...calendarIconCache])) return;
		calendarIconCache = nextIcons;
		eventFeed.invalidate();
		scheduleRefresh();
	});
	subscriptions.push(mainSettingsSub);

	return {
		calendar,
		getDate: () => calendar.getDate(),
		prev: () => calendar.prev(),
		next: () => calendar.next(),
		destroy: () => {
			eventFeed.cancel();
			unmountLoadProgress();
			// A refresh already queued must not touch the destroyed calendar.
			isIndexingComplete = false;
			calendarContainer.removeAttribute(UNTRACKED_CALENDAR_ID_ATTR);
			untrackedDragBridge.destroy();
			bundle.refreshUntrackedSidebar();
			resizeObserver.disconnect();
			if (refreshRafId !== null) {
				window.cancelAnimationFrame(refreshRafId);
				refreshRafId = null;
			}
			for (const sub of subscriptions) sub.unsubscribe();
			subscriptions.length = 0;
			searchFilter.destroy();
			colorEvaluator.destroy();
			iconEvaluator.destroy();
			dragGuards.dispose();
			calendar.destroy();
		},
	};
}
