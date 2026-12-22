import { Calendar, type EventApi, type EventMountArg } from "@fullcalendar/core";
import allLocales from "@fullcalendar/core/locales-all";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin, { type DropArg } from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import multiMonthPlugin from "@fullcalendar/multimonth";
import timeGridPlugin from "@fullcalendar/timegrid";
import {
	afterRender,
	calculateEndTime,
	ColorEvaluator,
	formatDateInputValue,
	formatDuration,
	formatLocaleMonthDay,
	formatLocaleYearMonth,
	IconEvaluator,
	LocalKV,
	MountableComponent,
	parseDateInputValue,
	perf,
	roundToNearestHour,
	toLocalISOString,
	vaultStorage,
} from "@real1ty/obsidian-plugins";
import { renderReactInHost, renderReactInline } from "@real1ty/obsidian-plugins-react";
import { Component, Menu, Notice, Platform, setIcon, TFile, type App, type WorkspaceLeaf } from "obsidian";
import { createElement } from "react";
import { BehaviorSubject } from "rxjs";
import { z } from "zod";

import {
	addCls,
	CATEGORY_HIGHLIGHT_DURATION_MS,
	CLICK_THRESHOLD_MS,
	cls,
	CSS_PREFIX,
	DOUBLE_TAP_DELAY_MS,
	DRAG_EDGE_THRESHOLD_PX,
	DRAG_VERTICAL_SCROLL_DELAY_MS,
	DRAG_VERTICAL_SCROLL_SPEED_PX,
	EVENT_HIGHLIGHT_DURATION_MS,
	INITIAL_SIZE_UPDATE_DELAY_MS,
	removeCls,
	RESTORATION_DELAY_MS,
	toggleCls,
	TRACKED_END_SYNC_MS,
	UPCOMING_EVENT_CHECK_INTERVAL_MS,
} from "../constants";
import type { CalendarBundle } from "../core/calendar-bundle";
import { fillTime, UpdateEventCommand, updateFrontmatter } from "../core/commands";
import { buildDependencyGraph } from "../core/dependency-graph";
import { PRO_FEATURES } from "../core/license";
import { log } from "../core/logging";
import { MinimizedModalManager } from "../core/minimized-modal-manager";
import { getProGateUrls } from "../core/pro-feature-previews";
import {
	openBatchFrontmatterModal,
	openCategoryAssignModal,
	openCategorySelectModal,
	openGoToDateModal,
} from "../react/modals";
import { openFilteredEventsModal, openSelectedEventsModal, openSkippedEventsModal } from "../react/modals/event-list";
import { openEventsModal } from "../react/modals/event-list/events-modal-content";
import { openEventCreateModal } from "../react/modals/event/event-create-modal";
import { showStatsModal } from "../react/modals/stats/stats-modal";
import { IndexingOverlay } from "../react/views/indexing-overlay";
import { ZoomControl } from "../react/views/zoom-control";
import {
	isAnyVirtual,
	isTimedEvent,
	type CalendarEvent,
	type CalendarEventData,
	type EventDateTime,
	type EventMountInfo,
	type EventUpdateInfo,
	type ExtendedButtonInput,
	type FCPrismaEventInput,
} from "../types/calendar";
import type { SingleCalendarConfig } from "../types/index";
import {
	allDayModeLabel,
	DEFAULT_ALL_DAY_MODE,
	isAllDayCapableView,
	nextAllDayMode,
	resolveAllDayOptions,
	resolveDayMaxEvents,
	type AllDayMode,
} from "../utils/calendar/all-day-mode";
import {
	describeEditorFocusLoss,
	focusCalendarOnActivation,
	shouldCalendarTakeFocus,
} from "../utils/calendar/calendar-focus";
import {
	buildStickyAllDayDropDates,
	edgeScrollDirection,
	findStickyAllDayTargetDate,
	resolveVerticalEdgeScrollDirection,
	shouldPageOnDrag,
	visibleGridBand,
	type EdgeScrollDirection,
	type VerticalEdgeScrollDirection,
} from "../utils/calendar/edge-scroll";
import { getCalendarRenderingKey } from "../utils/calendar/settings";
import {
	batchSelectLabel,
	buildBatchToolbarChunks,
	buildHeaderToolbarChunks,
	hiddenEventsMenuItems,
	titleFormatFor,
} from "../utils/calendar/toolbar-layout";
import { isTouchContextMenu } from "../utils/calendar/touch";
import { attachCalendarTouchNavigation } from "../utils/calendar/touch-navigation";
import { stripZ } from "../utils/dates/iso";
import { isPointInsideVisibleElement, toggleEventHighlight } from "../utils/dom-utils";
import {
	isBatchSelectable,
	isFileBackedEvent,
	isOrphanedFileEvent,
	type ClassifiableEvent,
} from "../utils/events/classification";
import { resolveAllEventColors, resolveEventColor } from "../utils/events/color";
import { hashFrontmatter } from "../utils/events/diff";
import { getCommonCategories } from "../utils/events/frontmatter";
import { findAdjacentEvent, getSourceEventInfoFromVirtual } from "../utils/events/matching";
import { invalidatePropertyExtractionCache } from "../utils/filters/expressions";
import { resolveFilterPresetExpression } from "../utils/filters/logic";
import { getFilePath, getVirtualKind } from "../utils/frontmatter/extended-props";
import { emitHover, getFileByPathOrThrow } from "../utils/obsidian";
import { shouldUseMobileLayout } from "../utils/responsive";
import { ScrollKeeper } from "../utils/scroll-keeper";
import { applyTrackingColors } from "../utils/tracking-colors";
import { findUntrackedGroupAt, type UntrackedGroupValue } from "../utils/untracked-groups";
import { findUntrackedSidebarPanel } from "../utils/untracked-sidebar";
import { BatchSelectionManager } from "./batch-selection-manager";
import {
	applyEventMountStyling,
	attachLazyNotePreview,
	buildColorDotsContainer,
	getEventTimeAutoRootClass,
	pickTrackedSlotTime,
	projectTrackedEnd,
	renderEventContent,
	trackedSessionKey,
	trackedTileClassNames,
	TRACKING_CLASSES_PROP,
	type EventRenderContext,
} from "./calendar-event-renderer";
import type { CalendarHost } from "./calendar-host";
import { handleMoreLinkClick } from "./calendar-more-popover";
import { ConnectionRenderer } from "./connection-renderer";
import { EventContextMenu } from "./event-context-menu";
import { eventTileClassNames, TILE_HIGHLIGHT_PROP } from "./event-tile-classes";
import { mountFilterPresetSelector, type FilterPresetSelectorMount } from "./filter-preset-selector-mount";
import { showEventPreviewModal, showIntervalEventsModal, type PreviewEventData } from "./modals";
import { PrerequisiteSelectionManager } from "./prerequisite-selection-manager";
import { createStickyBanner, type StickyBannerHandle } from "./sticky-banner";
import { mountExpressionFilter, mountSearchFilter, type ToolbarFilterHandle } from "./toolbar-filter-mount";
import { EventFeed } from "./views/event-feed";
import { mountEventLoadProgress } from "./views/event-load-progress-mount";
import { buildEventOverlapRule, type FindCalendarEvent } from "./views/event-overlap-rule";
import { applyOverlapLayout, refreshOverlapLayout } from "./views/overlap-layout";
import {
	buildDragRevertOptions,
	installDragGuards,
	toLiveEvent,
	type DragGuards,
} from "./views/shared-calendar-options";
import { installStableDayRows } from "./views/stable-day-rows";

// The section's <tr> scrolls offscreen; its sticky <td> carries this visible body.
const ALL_DAY_DROP_ZONE = ".fc-timegrid .fc-daygrid-body";

/** What pins over the top of the time grid while it scrolls (toolbar, day headers, all-day row). */
const STICKY_GRID_COVERS = `.fc-header-toolbar, .fc-scrollgrid-section-header, ${ALL_DAY_DROP_ZONE}`;

export class CalendarComponent extends MountableComponent(Component, "prisma") implements CalendarHost {
	calendar: Calendar | null = null;
	private trackedSessionKey: string | null = null;
	private readonly findCalendarEvent: FindCalendarEvent = (id) => this.calendar?.getEventById(id) ?? null;
	private eventContextMenu: EventContextMenu;
	private colorEvaluator: ColorEvaluator<SingleCalendarConfig>;
	private iconEvaluator: IconEvaluator<SingleCalendarConfig>;
	private batchSelectionManager: BatchSelectionManager | null = null;
	private prerequisiteSelectionManager: PrerequisiteSelectionManager | null = null;
	private viewType$ = new BehaviorSubject<string>("timeGridWeek");
	private zoomMountEl: HTMLElement | null = null;
	private zoomUnmount: (() => void) | null = null;
	private searchFilter: ToolbarFilterHandle | null = null;
	private expressionFilter: ToolbarFilterHandle | null = null;
	private filterPresetSelector: FilterPresetSelectorMount | null = null;
	private container: HTMLElement;
	filteredEvents: CalendarEvent[] = [];
	private isIndexingComplete = false;
	private currentUpcomingEventIds: Set<string> = new Set();
	private upcomingEventCheckInterval: number | null = null;
	private categoryHighlightTimeout: number | null = null;
	private highlightedCategoryEvents: Set<string> = new Set();
	private currentCategoryHighlightClass: string | null = null;
	private filteredEventsCount = 0;
	private skippedEventsCount = 0;
	private selectedEventsCount = 0;
	private dragEdgeScrollListener: ((e: PointerEvent | TouchEvent) => void) | null = null;
	private dragTouchTarget: EventTarget | null = null;
	private dragEdgeScrollTimeout: number | null = null;
	private lastEdgeScrollTime = 0;
	private edgeBand: EdgeScrollDirection = null;
	private edgeBandEnteredAt = 0;
	private dragVerticalScroller: HTMLElement | null = null;
	private dragVerticalScrollDir: VerticalEdgeScrollDirection = null;
	private dragVerticalBandEnteredAt = 0;
	private dragVerticalScrollFrame: number | null = null;
	private dragInitialScrollTop = 0;
	private dragStickyAllDayTargetDate: string | null = null;
	private dragStickyAllDayCellEl: HTMLElement | null = null;
	private handledStickyAllDayDrop = false;
	private refreshRafId: number | null = null;
	private lastMobileTapTime = 0;
	private get navigationHistory() {
		return this.bundle.navigationHistory;
	}
	private lastFocusedEventInfo: EventApi | null = null;
	private mouseDownTime = 0;
	private isHandlingSelection = false;
	private isDraggingCalendarEvent = false;
	private dragGuards: DragGuards | null = null;
	private draggingCalendarEventFilePath: string | null = null;
	private dragNavigatedInterval = false;
	private isMobileLayout = false;
	private mobileControlsCollapsed = false;
	/** Mobile master collapse — the whole header behind one chevron. Collapsed on open. */
	private headerCollapsed = false;
	/** Mobile: is the view-switcher row revealed? Hidden on open. */
	private viewsExpanded = false;
	/** Mobile: is the Nav row (Today, Now, the date) revealed? Remembered per vault; survives collapsing the header. */
	private navExpanded = false;
	private readonly navRowMemory: LocalKV<boolean>;
	private allDayMode: AllDayMode = DEFAULT_ALL_DAY_MODE;
	private eventFeed: EventFeed | null = null;
	private previousEventRenderingKey: string | null = null;
	private previousIntegrationColorKey: string | null = null;
	private isRefreshingEvents = false;
	private calendarIconCache: Map<string, string | undefined> = new Map();
	private pendingRefreshRequest = false;
	private refreshDeferredByInteraction = false;
	private stickyOffsetsRafId: number | null = null;
	/** Pre-indexed map of date string → unique event colors, built during buildCalendarEvents(). */
	private colorDotIndex = new Map<string, Set<string>>();
	/** Serialized snapshot of colorDotIndex used to skip redundant DOM rebuilds. */
	private colorDotSnapshot = "";
	/** Cached "now" timestamp, refreshed once per datesSet cycle (not per event). */
	private cachedNow = new Date();
	private cachedTodayStart = new Date();
	private isRestoring = false;
	private connectionRenderer: ConnectionRenderer | null = null;
	private showConnections = false;
	private connectionBanner: StickyBannerHandle | null = null;
	private currentViewStart = new Date();
	private currentViewEnd = new Date();
	readonly app: App;
	private rootEl: HTMLElement;
	private hostEl: HTMLElement;
	private leaf: WorkspaceLeaf;

	// ─── Lifecycle ───────────────────────────────────────────────

	constructor(
		app: App,
		private bundle: CalendarBundle,
		rootEl: HTMLElement,
		hostEl: HTMLElement,
		leaf: WorkspaceLeaf
	) {
		super();
		this.app = app;
		this.navRowMemory = new LocalKV({ namespace: "prisma-calendar", schema: z.boolean(), backend: vaultStorage(app) });
		this.rootEl = rootEl;
		this.hostEl = hostEl;
		this.leaf = leaf;
		this.container = rootEl;
		this.eventContextMenu = new EventContextMenu(this.app, bundle, this);
		this.colorEvaluator = new ColorEvaluator(bundle.settingsStore.settings$);
		this.iconEvaluator = new IconEvaluator(bundle.settingsStore.settings$);
	}

	override async mount(): Promise<void> {
		this.container = this.rootEl.createDiv(cls("calendar-container"));
		this.mountIndexingOverlay();

		await this.waitForLayout(this.container);
		this.initializeCalendar(this.container);

		const isProSub = this.bundle.plugin.licenseManager.isPro$.subscribe((isPro) => {
			if (!isPro && this.showConnections) {
				this.hideConnections();
			}
		});
		this.register(() => isProSub.unsubscribe());

		this.setupKeyboardShortcuts();

		// Detect calendar-event drag release point reliably (FullCalendar's jsEvent in eventDragStop can be stale
		// when releasing outside the calendar grid, e.g. over toolbar/dropdowns).
		activeDocument.addEventListener("pointerup", this.handleGlobalPointerUpForUntrackedDrop, true);
		this.register(() =>
			activeDocument.removeEventListener("pointerup", this.handleGlobalPointerUpForUntrackedDrop, true)
		);

		window.requestAnimationFrame(() => focusCalendarOnActivation(this.hostEl));

		// Re-focus container when this leaf becomes active (e.g. switching back from another tab)
		// so keyboard navigation (arrow keys for intervals) works immediately without clicking
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", (leaf) => {
				if (leaf === this.leaf) {
					focusCalendarOnActivation(this.hostEl);
				}
			})
		);

		// Resize updates
		this.observeResize(this.container, () => {
			this.calendar?.updateSize();
			this.scheduleStickyOffsetsUpdate();
			refreshOverlapLayout(this.container);
		});

		// Settings subscription
		const settingsSubscription = this.bundle.settingsStore.settings$.subscribe((settings: SingleCalendarConfig) => {
			applyTrackingColors(this.container, settings);
			this.updateCalendarSettings(settings);
		});
		this.register(() => settingsSubscription.unsubscribe());

		const caldavSettingsSubscription = this.bundle.settingsStore.mainSettingsStore.settings$.subscribe(
			(fullSettings) => {
				const caldavColorKey = fullSettings.caldav.integrationEventColor;
				const icsColorKey = fullSettings.icsSubscriptions.integrationEventColor;
				const combinedKey = `${caldavColorKey}|${icsColorKey}`;
				if (combinedKey !== this.previousIntegrationColorKey) {
					this.previousIntegrationColorKey = combinedKey;
					this.scheduleRefreshEvents();
				}
				this.rebuildCalendarIconCache();
			}
		);
		this.register(() => caldavSettingsSubscription.unsubscribe());

		// Subscribe to indexing complete state. The IndexingOverlay renders the
		// spinner reactively off the same observable; here we only refresh events
		// once a scan finishes.
		const indexingCompleteSubscription = this.bundle.fileRepository.indexingComplete$.subscribe((isComplete) => {
			this.isIndexingComplete = isComplete;
			if (isComplete) {
				this.scheduleRefreshEvents();
			}
		});
		this.register(() => indexingCompleteSubscription.unsubscribe());

		// Event store updates (only refreshes if indexing is complete)
		const eventStoreSubscription = this.bundle.eventStore.subscribe(() => this.scheduleRefreshEvents());
		this.register(() => eventStoreSubscription.unsubscribe());

		const recurringEventManagerSubscription = this.bundle.recurringEventManager.subscribe(() =>
			this.scheduleRefreshEvents()
		);
		this.register(() => recurringEventManagerSubscription.unsubscribe());

		// Seeded with the session already running when the view mounts, so only a
		// session that starts from here on scrolls the calendar.
		this.trackedSessionKey = trackedSessionKey(MinimizedModalManager.getState());
		const activeSessionSubscription = MinimizedModalManager.state$.subscribe((session) => {
			this.updateTrackedEventHighlight();
			const key = trackedSessionKey(session);
			if (key !== null && key !== this.trackedSessionKey && session?.calendarId === this.bundle.calendarId) {
				this.revealTrackedSession(session.stopwatch.startTime);
			}
			this.trackedSessionKey = key;
		});
		this.register(() => activeSessionSubscription.unsubscribe());
		// Keeps the tracked tile's projected end in step with the clock; a no-op
		// write-wise (FullCalendar only), and cheap when nothing is tracked.
		this.registerInterval(
			window.setInterval(() => {
				if (MinimizedModalManager.isSessionActive()) this.updateTrackedEventHighlight();
			}, TRACKED_END_SYNC_MS)
		);
	}

	override unmount(): Promise<void> {
		this.saveCurrentState();
		this.stopUpcomingEventCheck();
		this.dragGuards?.dispose();
		this.dragGuards = null;
		this.cleanupDragEdgeScrolling();
		this.unmountZoomControl();
		this.searchFilter?.destroy();
		this.searchFilter = null;
		this.expressionFilter?.destroy();
		this.expressionFilter = null;
		this.filterPresetSelector?.destroy();
		this.filterPresetSelector = null;

		if (this.refreshRafId !== null) {
			window.cancelAnimationFrame(this.refreshRafId);
			this.refreshRafId = null;
		}
		if (this.stickyOffsetsRafId !== null) {
			window.cancelAnimationFrame(this.stickyOffsetsRafId);
			this.stickyOffsetsRafId = null;
		}

		this.redrawAllEventsOnNextRefresh();
		this.calendar?.destroy();
		this.calendar = null;
		this.colorEvaluator.destroy();
		this.iconEvaluator.destroy();
		this.batchSelectionManager = null;
		this.removeConnectionBanner();
		this.connectionRenderer?.destroy();
		this.connectionRenderer = null;
		return Promise.resolve();
	}

	// ─── Calendar Setup ──────────────────────────────────────────

	private initializeCalendar(container: HTMLElement): void {
		const settings = this.bundle.settingsStore.currentSettings;
		const initialView = this.isMobileView() ? settings.defaultMobileView : settings.defaultView;

		this.isMobileLayout = this.isMobileView();
		this.mobileControlsCollapsed = this.isMobileLayout;
		this.headerCollapsed = this.isMobileLayout;
		this.navExpanded = this.navRowMemory.getOrDefault(this.navRowScope(), false);
		this.applyMobileControlsCollapsedState();
		this.applyHeaderCollapsedState();

		this.rebuildCalendarIconCache();

		installStableDayRows();
		this.calendar = new Calendar(container, {
			plugins: [dayGridPlugin, timeGridPlugin, listPlugin, multiMonthPlugin, interactionPlugin],

			locales: allLocales,
			locale: settings.locale,

			timeZone: "local",

			initialView,

			nowIndicator: settings.nowIndicator,

			defaultTimedEventDuration: "00:01:00",

			stickyHeaderDates: settings.stickyDayHeaders,

			eventTimeFormat: {
				hour: "2-digit",
				minute: "2-digit",
				hour12: false,
			},

			slotLabelFormat: {
				hour: "2-digit",
				minute: "2-digit",
				hour12: false,
			},

			buttonText: { today: "Today" },

			headerToolbar: false, // Initially false, will be set by updateToolbar

			eventContent: (arg) => {
				return renderEventContent(arg, this.getEventRenderContext());
			},

			eventClassNames: (arg) => this.computeEventClassNames(arg),

			customButtons: {}, // Initially empty, will be set by updateToolbar

			slotMinTime: `${String(settings.hourStart).padStart(2, "0")}:00:00`,
			slotMaxTime: `${String(settings.hourEnd).padStart(2, "0")}:00:00`,
			slotDuration: formatDuration(settings.slotDurationMinutes),
			snapDuration: formatDuration(settings.snapDurationMinutes),

			weekends: !settings.hideWeekends,
			firstDay: settings.firstDayOfWeek,

			// Independent despite the names: `eventOverlap` is FullCalendar's drop rule, `slotEventOverlap` the layout.
			eventOverlap: buildEventOverlapRule(settings.eventOverlap, this.findCalendarEvent),
			slotEventOverlap: settings.slotEventOverlap,
			eventMaxStack: settings.eventMaxStack,

			dayMaxEvents: resolveDayMaxEvents(settings, this.isMobileView()),

			moreLinkClick: handleMoreLinkClick,

			windowResize: () => this.handleWindowResize(),

			editable: true,
			eventStartEditable: true,
			eventDurationEditable: true,
			eventResizableFromStart: true,

			selectable: true,
			selectMirror: true,
			unselectAuto: true,
			unselectCancel: ".modal",

			droppable: true,

			// Fix drag mirror positioning for all-day events
			// Positions the drag mirror relative to activeDocument.body instead of calendar container
			// This ensures the event box follows the cursor correctly for both all-day and timed events
			fixedMirrorParent: activeDocument.body,
			...buildDragRevertOptions(),

			eventReceive: (info) => {
				// External draggable dropped - we handle this in the drop handler instead
				info.revert();
			},

			eventAllow: (_dropInfo, draggedEvent) => {
				return draggedEvent ? isFileBackedEvent(draggedEvent) : false;
			},

			eventClick: (info) => {
				if (this.prerequisiteSelectionManager?.isInSelectionMode()) {
					if (isFileBackedEvent(info.event)) {
						this.prerequisiteSelectionManager.handleEventClick(info.event.id);
					}
				} else if (this.batchSelectionManager?.isInSelectionMode()) {
					if (isBatchSelectable(info.event)) {
						this.batchSelectionManager.handleEventClick(info.event.id);
					}
				} else {
					this.handleEventClick(info, info.el);
				}
			},

			eventDidMount: (info) => this.handleEventDidMount(info),

			eventMouseEnter: (info) => {
				this.lastFocusedEventInfo = info.event;
			},

			eventDragStart: (info) => {
				this.eventContextMenu.hide();
				this.dragNavigatedInterval = false;
				this.handledStickyAllDayDrop = false;
				this.setupDragEdgeScrolling(info.jsEvent.target);
				const filePath = info.event.extendedProps["filePath"] as unknown;
				const filePathString = typeof filePath === "string" ? filePath : "";
				this.isDraggingCalendarEvent = isFileBackedEvent(info.event) && filePathString.length > 0;
				this.draggingCalendarEventFilePath = this.isDraggingCalendarEvent ? filePathString : null;
			},

			eventDragStop: (info) => {
				const stickyTargetDate = this.dragStickyAllDayTargetDate;
				this.cleanupDragEdgeScrolling();
				this.isDraggingCalendarEvent = false;
				this.draggingCalendarEventFilePath = null;
				if (stickyTargetDate) {
					this.handledStickyAllDayDrop = true;
					queueMicrotask(() => {
						this.handledStickyAllDayDrop = false;
					});
					void this.handleStickyAllDayDrop(info.event, stickyTargetDate);
				}
			},

			eventDrop: (info) => {
				this.cleanupDragEdgeScrolling();
				if (this.handledStickyAllDayDrop) {
					this.handledStickyAllDayDrop = false;
					info.revert();
					return;
				}

				// When a drag navigated to a new interval via edge scrolling,
				// clear the rendered events cache so the file-change-triggered
				// refresh does a full reload and avoids duplicate rendering.
				if (this.dragNavigatedInterval) {
					this.dragNavigatedInterval = false;
					this.redrawAllEventsOnNextRefresh();
				}

				void this.handleEventDrop(info);
			},

			eventResize: (info) => void this.handleEventResize(info),

			drop: (info) => void this.handleExternalDrop(info),

			dateClick: (info) => {
				// Only handle if not already handling a selection
				if (!this.isHandlingSelection) {
					this.handleDateClick(info);
				}
				// Reset flag after a short delay
				window.setTimeout(() => {
					this.isHandlingSelection = false;
				}, 50);
			},

			select: (info) => {
				// Check if this was a quick click or an actual drag
				const now = Date.now();
				const timeSinceMouseDown = now - this.mouseDownTime;
				// 150ms or less = click, more = drag

				const isQuickClick = timeSinceMouseDown < CLICK_THRESHOLD_MS;

				if (isQuickClick) {
					// Quick click - ignore select, let dateClick handle it
					this.calendar?.unselect();
				} else {
					// Actual drag - handle the selection and prevent dateClick
					this.isHandlingSelection = true;
					this.handleDateSelection(info);
				}
			},

			dayCellDidMount: (info) => {
				const month = info.date.getMonth();
				info.el.classList.add(cls(month % 2 === 0 ? "month-even" : "month-odd"));
			},

			datesSet: () => {
				this.cachedNow = new Date();
				const n = this.cachedNow;
				this.cachedTodayStart = new Date(n.getFullYear(), n.getMonth(), n.getDate());

				if (this.dragEdgeScrollListener) {
					this.dragNavigatedInterval = true;
				}

				const view = this.calendar?.view;
				const previousViewType = this.viewType$.value;
				if (view) {
					this.bundle.viewRef.capacityIndicatorHandle?.setRange(view.activeStart, view.activeEnd);
					this.currentViewStart = view.activeStart;
					this.currentViewEnd = view.activeEnd;
					this.viewType$.next(view.type);
				}
				// Deferred: `datesSet` also fires on plain navigation, and re-applying
				// the all-day options there would setOption() on every prev/next.
				if (view && view.type !== previousViewType) {
					void afterRender().then(() => this.handleViewTypeChange(previousViewType, view.type));
				}

				this.recordNavigationState();

				// Whatever was still loading belongs to the range just left.
				this.cancelEventLoad();
				this.scheduleRefreshEvents();
				void afterRender().then(() => {
					this.mountZoomControl();
					this.saveCurrentState();
					this.updateUpcomingEventHighlight();
					this.scheduleStickyOffsetsUpdate();

					// Apply month boundary classes to timeGrid columns
					this.container.querySelectorAll<HTMLElement>(".fc-timegrid-col[data-date]").forEach((col) => {
						const dateStr = col.getAttribute("data-date");
						if (dateStr) {
							const month = new Date(dateStr).getMonth();
							col.classList.toggle(cls("month-even"), month % 2 === 0);
							col.classList.toggle(cls("month-odd"), month % 2 !== 0);
						}
					});

					if (this.showConnections) this.renderConnections();
				});
			},

			eventsSet: () => {
				// Each pass walks every event, so a long load gets one at its end.
				if (!this.eventFeed?.isLoading) this.decorateEvents();
			},

			height: "auto",
			aspectRatio: 1.35,
		});

		this.dragGuards?.dispose();
		this.dragGuards = installDragGuards(this.calendar, container);
		this.mountEventFeed(this.calendar);
		this.calendar.on("eventDragStop", this.flushRefreshDeferredByInteraction);
		this.calendar.on("eventResizeStop", this.flushRefreshDeferredByInteraction);
		this.calendar.render();

		this.batchSelectionManager = new BatchSelectionManager(this.app, this.calendar, this.bundle);
		this.batchSelectionManager.setOnSelectionChangeCallback(() => {
			if (this.batchSelectionManager) {
				this.selectedEventsCount = this.batchSelectionManager.getSelectionCount();
			}
			this.updateToolbar();
		});
		this.prerequisiteSelectionManager = new PrerequisiteSelectionManager(
			this.calendar,
			this.bundle,
			this.container,
			this.app
		);
		this.updateToolbar();

		this.viewType$.next(this.calendar.view.type);
		this.mountZoomControl();

		this.initializeToolbarComponents(this.isMobileLayout ? settings.mobileToolbarButtons : settings.toolbarButtons);
		this.scheduleStickyOffsetsUpdate();

		if (this.bundle.viewStateManager.hasState()) {
			this.isRestoring = true;

			const savedZoomLevel = this.bundle.viewStateManager.getSavedZoomLevel();
			if (savedZoomLevel && savedZoomLevel !== this.bundle.settingsStore.currentSettings.slotDurationMinutes) {
				void this.bundle.settingsStore.updateSettings((s) => ({ ...s, slotDurationMinutes: savedZoomLevel }));
			}

			this.bundle.viewStateManager.restoreState(this.calendar);

			// Allow state saving again after restoration is complete
			window.setTimeout(() => {
				this.isRestoring = false;
			}, RESTORATION_DELAY_MS);
		}

		window.setTimeout(() => {
			if (this.calendar) {
				this.calendar.updateSize();
			}
			this.scheduleStickyOffsetsUpdate();
		}, INITIAL_SIZE_UPDATE_DELAY_MS);

		// Ensure initial events are loaded after calendar is fully rendered
		this.scheduleRefreshEvents();

		this.applyContainerStyles(container, settings);

		this.setupMouseTracking(container);
		this.setupToolbarTitleClick(container);
		this.setupTouchNavigation(container);
		this.startUpcomingEventCheck();
	}

	private updateCalendarSettings(settings: SingleCalendarConfig): void {
		if (!this.calendar) return;

		this.calendar.setOption("timeZone", "local");
		this.calendar.setOption("slotMinTime", `${String(settings.hourStart).padStart(2, "0")}:00:00`);
		this.calendar.setOption("slotMaxTime", `${String(settings.hourEnd).padStart(2, "0")}:00:00`);

		this.calendar.setOption("slotDuration", formatDuration(settings.slotDurationMinutes));
		this.calendar.setOption("snapDuration", formatDuration(settings.snapDurationMinutes));

		this.calendar.setOption("locale", settings.locale);
		this.calendar.setOption("weekends", !settings.hideWeekends);
		this.calendar.setOption("firstDay", settings.firstDayOfWeek);
		this.calendar.setOption("nowIndicator", settings.nowIndicator);
		this.calendar.setOption("stickyHeaderDates", settings.stickyDayHeaders);

		this.calendar.setOption("eventOverlap", buildEventOverlapRule(settings.eventOverlap, this.findCalendarEvent));
		this.calendar.setOption("slotEventOverlap", settings.slotEventOverlap);
		this.calendar.setOption("eventMaxStack", settings.eventMaxStack);
		this.applyAllDayOptions();

		this.applyContainerStyles(this.container, settings);
		this.scheduleStickyOffsetsUpdate();

		// Restart or stop upcoming event check based on setting
		if (settings.highlightUpcomingEvent) {
			this.startUpcomingEventCheck();
		} else {
			this.stopUpcomingEventCheck();
		}

		// Only schedule a full event refresh if event-rendering settings changed.
		// Non-rendering settings (hour range, weekends, etc.) are handled by setOption() above.
		const eventRenderingKey = getCalendarRenderingKey(settings);

		if (eventRenderingKey !== this.previousEventRenderingKey) {
			this.previousEventRenderingKey = eventRenderingKey;
			// Invalidate cached color rule property extraction since rules may have changed
			invalidatePropertyExtractionCache();
			// Force remount so event-level CSS variables (like text color) are re-applied.
			this.redrawAllEventsOnNextRefresh();
			this.scheduleRefreshEvents();
		}
	}

	private applyContainerStyles(container: HTMLElement, settings: SingleCalendarConfig): void {
		toggleCls(container, "thicker-hour-lines", settings.thickerHourLines);
		toggleCls(container, "sticky-all-day-events", settings.stickyAllDayEvents);
		// sticky-day-headers class is still applied for CSS that depends on both settings
		toggleCls(container, "sticky-day-headers", settings.stickyDayHeaders);
		toggleCls(container, "month-boundary-colors", settings.dayCellColoring === "boundary");
		toggleCls(container, "uniform-day-color", settings.dayCellColoring === "uniform");
		container.style.setProperty("--month-even-color", settings.monthEvenColor);
		container.style.setProperty("--month-odd-color", settings.monthOddColor);
		container.style.setProperty("--all-day-event-height", `${settings.allDayEventHeight}px`);
		container.style.setProperty("--week-create-gutter", `${settings.weekCreateGutter}%`);
		container.style.setProperty("--day-create-gutter", `${settings.dayCreateGutter}%`);
		applyOverlapLayout(container, settings.slotEventOverlap);
	}

	private initializeToolbarComponents(toolbarButtons: string[]): void {
		if (!this.calendar) return;

		const settings = this.bundle.settingsStore.currentSettings;
		const defaultExpression = resolveFilterPresetExpression(settings.filterPresets, settings.defaultFilterPreset);
		const buttons = new Set(toolbarButtons);
		const components = this.getToolbarComponentDefinitions(defaultExpression);

		// Initialize components in reverse order since they insert after zoom button
		// Order will be: Zoom → FilterPresetSelector → ExpressionFilter → SearchInput → Untracked
		for (const component of components) {
			if (buttons.has(component.id)) {
				component.init();
			}
		}

		if (!this.expressionFilter && defaultExpression) {
			this.expressionFilter = mountExpressionFilter({
				app: this.app,
				container: this.container,
				onFilterChange: () => this.scheduleRefreshEvents(),
				initialValue: defaultExpression,
				hidden: true,
			});
		}
	}

	private mountEventFeed(calendar: Calendar): void {
		const feed = new EventFeed(calendar, { isPaused: () => this.holdsEventsStill() });
		this.eventFeed = feed;

		this.register(mountEventLoadProgress(this.rootEl, feed, this.app));
	}

	private mountIndexingOverlay(): void {
		// Mount on rootEl, never on `this.container` — FullCalendar's Preact render
		// replaces the container's children, which would tear the overlay's React
		// root out of the DOM. rootEl is the bare tab host FullCalendar never owns;
		// the positioning class makes it the overlay's containing block.
		this.rootEl.classList.add(cls("calendar-tab-host"));
		this.register(
			renderReactInHost(
				this.rootEl,
				createElement(IndexingOverlay, { indexingComplete$: this.bundle.fileRepository.indexingComplete$ }),
				this.app,
				{ cssPrefix: CSS_PREFIX, hostClass: cls("indexing-overlay-mount") }
			)
		);
	}

	private mountZoomControl(): void {
		const button = this.container.querySelector<HTMLButtonElement>("button.fc-zoomLevel-button");
		if (!button) {
			this.unmountZoomControl();
			return;
		}

		// FullCalendar recreates this button across toolbar re-renders. When the
		// element identity changes, tear down the old React root and remount on the
		// fresh DOM node so the listener wiring stays correct.
		if (button === this.zoomMountEl) return;

		this.unmountZoomControl();

		button.replaceChildren();

		this.zoomMountEl = button;
		this.zoomUnmount = renderReactInline(
			button,
			createElement(ZoomControl, {
				settingsStore: this.bundle.settingsStore,
				viewType$: this.viewType$,
				container: this.container,
				viewContainerEl: this.hostEl,
				hostButton: button,
				isInteractionActive: () => this.isEventInteractionActive(),
				onZoomChange: () => {
					this.saveCurrentState();
					if (this.showConnections) this.renderConnections();
				},
			}),
			this.app,
			{ cssPrefix: CSS_PREFIX }
		);
	}

	private unmountZoomControl(): void {
		this.zoomUnmount?.();
		this.zoomUnmount = null;
		this.zoomMountEl = null;
	}

	private rebuildCalendarIconCache(): void {
		this.calendarIconCache.clear();

		const caldavSettings = this.bundle.getCalDAVSettings();
		for (const account of caldavSettings.accounts) {
			if (account.icon) {
				this.calendarIconCache.set(`caldav:${account.id}`, account.icon);
			}
		}

		const icsSubscriptionSettings = this.bundle.getICSSubscriptionSettings();
		for (const subscription of icsSubscriptionSettings.subscriptions) {
			if (subscription.icon) {
				this.calendarIconCache.set(`ics:${subscription.id}`, subscription.icon);
			}
		}
	}

	// ─── Calendar Event Handlers ────────────────────────────────

	private computeEventClassNames(arg: {
		event: { end: Date | null; start: Date | null; allDay: boolean; extendedProps: Record<string, unknown> };
		view: { type: string };
	}): string[] {
		// FullCalendar rewrites the whole className whenever this list changes,
		// wiping classes eventDidMount added — so the base class every tile style
		// (the tracking ring included) keys on must come from here too.
		const filePath: unknown = arg.event.extendedProps["filePath"];
		const classes = [
			...eventTileClassNames(arg.event),
			...trackedTileClassNames(typeof filePath === "string" ? filePath : null, MinimizedModalManager.getState()),
		];

		const settings = this.bundle.settingsStore.currentSettings;
		if (settings.eventTitleSeparatorDisplay === "when-time-hidden") {
			classes.push(cls("fc-event-hide-title-separator-with-time"));
		}
		const autoRootClass = getEventTimeAutoRootClass(settings, {
			allDay: arg.event.allDay,
			hasStart: Boolean(arg.event.start),
			isMobile: this.isMobileView(),
			viewType: arg.view.type,
		});
		if (autoRootClass) classes.push(autoRootClass);

		const eventEnd = arg.event.end || arg.event.start;
		if (!eventEnd) return classes;

		const isAllDay = arg.event.allDay;
		let isPast: boolean;

		if (isAllDay) {
			// For all-day events, compare dates only (not times)
			const eventDate = new Date(eventEnd.getFullYear(), eventEnd.getMonth(), eventEnd.getDate());
			isPast = eventDate < this.cachedTodayStart;
		} else {
			isPast = eventEnd < this.cachedNow;
		}

		if (isPast) {
			const contrast = settings.pastEventContrast;
			if (contrast === 0) {
				classes.push(cls("past-event-hidden"));
			} else if (contrast < 100) {
				classes.push(cls("past-event-faded"));
			}
		}
		return classes;
	}

	private handleWindowResize(): void {
		const isMobile = this.isMobileView();
		const didMobileBreakpointChange = isMobile !== this.isMobileLayout;
		if (isMobile !== this.isMobileLayout) {
			this.isMobileLayout = isMobile;
			if (isMobile) {
				this.mobileControlsCollapsed = true;
				// Same reset as the filter controls: crossing into the narrow layout
				// re-applies the mobile defaults rather than inheriting whatever the
				// desktop header happened to be showing.
				this.headerCollapsed = true;
				this.viewsExpanded = false;
			}
		}
		this.applyMobileControlsCollapsedState();
		this.applyHeaderCollapsedState();
		if (didMobileBreakpointChange) {
			// Toolbar components are deliberately not re-mounted: that would
			// silently clear whatever the user had typed into search / filters.
			this.updateToolbar();
		}
		this.applyAllDayOptions();
		this.scheduleStickyOffsetsUpdate();
	}

	private handleEventDidMount(info: EventMountArg): void {
		// FullCalendar rewrites tile className on redraw; styling classes belong in eventClassNames.
		info.el.setAttribute("data-testid", "prisma-cal-event");
		info.el.setAttribute("data-event-title", info.event.title);
		const filePathForTestId = getFilePath(info.event);
		if (filePathForTestId) info.el.setAttribute("data-event-file-path", filePathForTestId);
		const vk = getVirtualKind(info.event);
		if (isAnyVirtual(vk)) {
			if (vk === "holiday") {
				info.el.title = "Holiday (read-only)";
			} else if (vk === "manual") {
				info.el.title = "Virtual event (no backing file)";
			} else if (vk === "recurring") {
				info.el.title = "Virtual recurring event (read-only)";
			}
		}
		if (isBatchSelectable(info.event)) {
			this.batchSelectionManager?.handleEventMount(info.event.id, info.el);
		}
		this.handleEventMount(info);

		info.el.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			// A touch long-press is the start of a drag — a tap already opens the menu.
			// Obsidian mobile emits `contextmenu` for it, and the menu sheet would cover
			// the calendar before FullCalendar's touch drag begins.
			if (isTouchContextMenu(e)) return;
			const event = toLiveEvent(this.calendar, info.event);
			if (this.healIfOrphanEvent(event)) {
				return;
			}
			this.eventContextMenu.show(e, { event }, info.el, this.container, { mobile: this.isMobileView() });
		});

		if (isFileBackedEvent(info.event)) {
			const filePath = getFilePath(info.event);
			if (filePath) {
				info.el.addEventListener("mouseenter", (e) => {
					const settings = this.bundle.settingsStore.currentSettings;
					if (settings.enableEventPreview) {
						emitHover(this.app, this.container, info.el, e, filePath, this.bundle.calendarId);
					}
				});
			}
		}
	}

	// ─── Toolbar ─────────────────────────────────────────────────

	private updateToolbar(): void {
		if (!this.calendar || !this.batchSelectionManager) return;

		const inSelectionMode = this.batchSelectionManager.isInSelectionMode();

		if (inSelectionMode) {
			this.cleanupEventCountButtons();
		}

		const { headerToolbar, customButtons } = this.buildToolbarConfig(inSelectionMode);

		this.calendar.setOption("headerToolbar", headerToolbar);
		this.calendar.setOption("customButtons", customButtons);
		// The batch toolbar replaces the whole header, chevron included — so the
		// mobile collapse CSS has to go inert or it would hide the batch actions
		// (they live in the same chunk as the view switchers).
		this.container.classList.toggle(cls("batch-mode"), inSelectionMode);
		this.applyMobileControlsCollapsedState();
		this.scheduleStickyOffsetsUpdate();

		// Best-effort sync stamp so E2E selectors don't race the rAF-deferred
		// authoritative pass below. Additive only (no clear) — if FC hasn't
		// re-rendered yet, leaving stale testids in place is better than blanking
		// the toolbar. The deferred pass below clears + restamps once FC settles.
		this.stampToolbarTestIds({ clearStale: false });

		void afterRender().then(() => {
			if (!inSelectionMode) {
				this.applyFilteredEventsButtonState();
				this.applySkippedEventsButtonState();
				this.applyStatusMenuButtonState();
				this.mountZoomControl();
				const navBreak = this.container.querySelector(".fc-navBreak-button");
				navBreak?.setAttribute("tabindex", "-1");
				navBreak?.setAttribute("aria-hidden", "true");
			}
			this.scheduleStickyOffsetsUpdate();
			this.stampToolbarTestIds();
		});
	}

	private stampToolbarTestIds(opts: { clearStale?: boolean } = {}): void {
		const root = this.container;
		// FullCalendar v6 recycles button DOM elements across `setOption("headerToolbar")`
		// calls and rewrites their `fc-<name>-button` class. A button that used to be
		// `.fc-filteredEvents-button` can become `.fc-batchCounter-button` on the next
		// render, so any `data-testid` we stamped earlier would now be wrong. The
		// authoritative pass clears stale testids before re-stamping so the map below
		// is unambiguous; the synchronous best-effort pass skips the clear so the DOM
		// never goes momentarily un-stamped between the two passes.
		//
		// Also note: the `className` field on CustomButtonInput is IGNORED by FC v6 —
		// only `fc-<buttonName>-button` is applied. Stamping must key off those, never
		// off the prisma-prefixed class names passed to `customButtons`.
		if (opts.clearStale !== false) {
			const toolbar = root.querySelector(".fc-header-toolbar");
			if (toolbar) {
				toolbar
					.querySelectorAll<HTMLElement>('[data-testid^="prisma-cal-toolbar-"], [data-testid^="prisma-cal-batch-"]')
					.forEach((el) => el.removeAttribute("data-testid"));
			}
		}
		const map: Array<[string, string]> = [
			[".fc-toolbar-title", "prisma-cal-toolbar-title"],
			[".fc-prev-button", "prisma-cal-toolbar-prev"],
			[".fc-next-button", "prisma-cal-toolbar-next"],
			[".fc-today-button", "prisma-cal-toolbar-today"],
			[".fc-now-button", "prisma-cal-toolbar-goto-now"],
			[".fc-multiMonthYear-button", "prisma-cal-toolbar-view-year"],
			[".fc-dayGridMonth-button", "prisma-cal-toolbar-view-month"],
			[".fc-timeGridWeek-button", "prisma-cal-toolbar-view-week"],
			[".fc-timeGridDay-button", "prisma-cal-toolbar-view-day"],
			[".fc-listWeek-button", "prisma-cal-toolbar-view-list"],
			[".fc-createEvent-button", "prisma-cal-toolbar-create"],
			[".fc-zoomLevel-button", "prisma-cal-toolbar-zoom-level"],
			[".fc-batchSelect-button", "prisma-cal-toolbar-batch-select"],
			[".fc-batchExit-button", "prisma-cal-toolbar-batch-exit"],
			[".fc-eventsButton-button", "prisma-cal-toolbar-events"],
			[".fc-filteredEvents-button", "prisma-cal-toolbar-filtered-events"],
			[".fc-skippedEvents-button", "prisma-cal-toolbar-skipped-events"],
			[".fc-mobileControls-button", "prisma-cal-toolbar-mobile-controls"],
			[".fc-headerCollapse-button", "prisma-cal-toolbar-header-collapse"],
			[".fc-viewsToggle-button", "prisma-cal-toolbar-views-toggle"],
			[".fc-navToggle-button", "prisma-cal-toolbar-nav-toggle"],
			[".fc-statusMenu-button", "prisma-cal-toolbar-status-menu"],
			[".fc-allDayMode-button", "prisma-cal-toolbar-all-day-mode"],
			// Batch-mode toolbar buttons — only rendered while selection mode is on.
			// Key off FC's own `fc-<customButtonKey>-button` class (e.g. `batchCounter`
			// → `.fc-batchCounter-button`). The `className` on these CustomButtonInput
			// objects is NOT applied by FC, so the prisma-prefixed classes never land
			// on the DOM.
			[".fc-batchCounter-button", "prisma-cal-batch-counter"],
			[".fc-batchSelectAll-button", "prisma-cal-batch-select-all"],
			[".fc-batchClear-button", "prisma-cal-batch-clear"],
			[".fc-batchDuplicate-button", "prisma-cal-batch-duplicate"],
			[".fc-batchDelete-button", "prisma-cal-batch-delete"],
			[".fc-batchSkip-button", "prisma-cal-batch-skip"],
			[".fc-batchMarkAsDone-button", "prisma-cal-batch-mark-done"],
			[".fc-batchMarkAsNotDone-button", "prisma-cal-batch-mark-not-done"],
			[".fc-batchCategories-button", "prisma-cal-batch-categories"],
			[".fc-batchFrontmatter-button", "prisma-cal-batch-frontmatter"],
			[".fc-batchCloneNext-button", "prisma-cal-batch-clone-next"],
			[".fc-batchClonePrev-button", "prisma-cal-batch-clone-prev"],
			[".fc-batchMoveNext-button", "prisma-cal-batch-move-next"],
			[".fc-batchMovePrev-button", "prisma-cal-batch-move-prev"],
			[".fc-batchMoveBy-button", "prisma-cal-batch-move-by"],
			[".fc-batchOpenAll-button", "prisma-cal-batch-open-all"],
			[".fc-batchMakeVirtual-button", "prisma-cal-batch-make-virtual"],
			[".fc-batchMakeReal-button", "prisma-cal-batch-make-real"],
		];
		for (const [selector, testId] of map) {
			const el = root.querySelector(selector);
			if (el?.instanceOf(HTMLElement)) {
				el.setAttribute("data-testid", testId);
			}
		}
	}

	private buildToolbarConfig(inSelectionMode: boolean): {
		headerToolbar: { left: string; center: string; right: string };
		customButtons: Record<string, ExtendedButtonInput>;
	} {
		if (inSelectionMode) {
			return {
				headerToolbar: buildBatchToolbarChunks({
					isMobile: this.isMobileView(),
					actionButtons: this.bundle.settingsStore.currentSettings.batchActionButtons,
				}),
				customButtons: this.buildBatchButtons(),
			};
		}

		const settings = this.bundle.settingsStore.currentSettings;
		const isMobile = this.isMobileView();
		const toolbarButtons = new Set(isMobile ? settings.mobileToolbarButtons : settings.toolbarButtons);

		return {
			headerToolbar: buildHeaderToolbarChunks({
				isMobile,
				enabledButtons: toolbarButtons,
				showMobileControlsToggle: this.shouldShowMobileControlsToggle(toolbarButtons),
				showAllDayMode: isAllDayCapableView(this.calendar?.view.type ?? this.viewType$.value),
			}),
			customButtons: this.buildRegularButtons(),
		};
	}

	private buildRegularButtons(): Record<string, ExtendedButtonInput> {
		const isMobile = this.isMobileView();
		return {
			// Mobile-only chrome. FullCalendar only renders a custom button when the
			// header layout names it, so these cost nothing on desktop and stay out
			// of the user-configurable `toolbarButtons` list deliberately — they are
			// structural, not preferences.
			headerCollapse: {
				text: this.headerCollapsed ? "▾" : "▴",
				click: () => this.setHeaderCollapsed(!this.headerCollapsed),
			},
			viewsToggle: {
				text: "Views",
				click: () => this.setViewsExpanded(!this.viewsExpanded),
			},
			navToggle: {
				text: "Nav",
				click: () => this.setNavExpanded(!this.navExpanded),
			},
			// Zero-height, full-width: CSS turns it into the line break that starts the
			// Nav row inside the left chunk.
			navBreak: { text: "", click: () => {} },
			statusMenu: {
				text: "",
				click: (ev) => this.openStatusMenu(ev),
			},
			allDayMode: {
				text: allDayModeLabel(this.allDayMode),
				click: () => this.cycleAllDayMode(),
			},
			createEvent: {
				text: "Create",
				click: () => this.openCreateEventModal(),
			},
			now: {
				text: "Now",
				click: () => this.scrollToNow(),
			},
			zoomLevel: { text: " ", click: () => {} },
			mobileControls: {
				text: "Filters",
				click: () => this.setMobileControlsCollapsed(!this.mobileControlsCollapsed),
				className: cls("mobile-controls-toggle"),
			},
			batchSelect: {
				text: batchSelectLabel(isMobile),
				click: () => this.toggleBatchSelection(),
			},
			filteredEvents: {
				text: "", // Don't set text here - it will be set by applyFilteredEventsButtonState
				click: () => openFilteredEventsModal(this.app, this.bundle, this.filteredEvents),
				className: this.filteredEventsCount > 0 ? cls("fc-button-visible") : cls("fc-button-hidden"),
			},
			skippedEvents: {
				text: "", // Don't set text here - it will be set by applySkippedEventsButtonState
				click: () => this.showSkippedEventsModal(),
				className: this.skippedEventsCount > 0 ? cls("fc-button-visible") : cls("fc-button-hidden"),
			},
			eventsButton: {
				text: "Events",
				click: () => openEventsModal(this.app, this.bundle, this),
			},
		};
	}

	private buildBatchButtons(): Record<string, ExtendedButtonInput> {
		const bsm = this.batchSelectionManager;
		if (!bsm) return {};
		const clsBase = cls("batch-action-btn");

		return {
			batchCounter: {
				text: this.getSelectedEventsButtonText(),
				click: () => this.showSelectedEventsModal(),
				className: `${clsBase} ${cls("batch-counter")}`,
			},
			batchSelectAll: {
				text: "All",
				click: () => bsm.selectAllVisibleEvents(),
				className: `${clsBase} ${cls("select-all-btn")}`,
			},
			batchClear: {
				text: "Clear",
				click: () => bsm.clearSelection(),
				className: `${clsBase} ${cls("clear-btn")}`,
			},
			batchDuplicate: {
				text: "Duplicate",
				click: () => void bsm.executeDuplicate(),
				className: `${clsBase} ${cls("duplicate-btn")}`,
			},
			batchMoveBy: {
				text: "Move By",
				click: () => bsm.executeMoveBy(),
				className: `${clsBase} ${cls("move-by-btn")}`,
			},
			batchCloneNext: {
				text: "Clone Next",
				click: () => void bsm.executeClone(1),
				className: `${clsBase} ${cls("clone-next-btn")}`,
			},
			batchClonePrev: {
				text: "Clone Prev",
				click: () => void bsm.executeClone(-1),
				className: `${clsBase} ${cls("clone-prev-btn")}`,
			},
			batchMoveNext: {
				text: "Move Next",
				click: () => void bsm.executeMove(1),
				className: `${clsBase} ${cls("move-next-btn")}`,
			},
			batchMovePrev: {
				text: "Move Prev",
				click: () => void bsm.executeMove(-1),
				className: `${clsBase} ${cls("move-prev-btn")}`,
			},
			batchOpenAll: {
				text: "Open",
				click: () => void bsm.executeOpenAll(),
				className: `${clsBase} ${cls("open-all-btn")}`,
			},
			batchSkip: {
				text: "Skip",
				click: () => void bsm.executeSkip(),
				className: `${clsBase} ${cls("skip-btn")}`,
			},
			batchMarkAsDone: {
				text: "Done",
				click: () => void bsm.executeMarkAsDone(),
				className: `${clsBase} ${cls("mark-done-btn")}`,
			},
			batchMarkAsNotDone: {
				text: "Not Done",
				click: () => void bsm.executeMarkAsNotDone(),
				className: `${clsBase} ${cls("mark-not-done-btn")}`,
			},
			batchCategories: {
				text: "Categories",
				click: () => void this.openCategoryAssignModal(),
				className: `${clsBase} ${cls("categories-btn")}`,
			},
			batchFrontmatter: {
				text: "Frontmatter",
				click: () => void this.openBatchFrontmatterModal(),
				className: `${clsBase} ${cls("frontmatter-btn")}`,
			},
			batchMakeVirtual: {
				text: "Make Virtual",
				click: () => void bsm.executeMakeVirtual(),
				className: `${clsBase} ${cls("make-virtual-btn")}`,
			},
			batchMakeReal: {
				text: "Make Real",
				click: () => void bsm.executeMakeReal(),
				className: `${clsBase} ${cls("make-real-btn")}`,
			},
			batchDelete: {
				text: "Delete",
				click: () => bsm.executeDelete(),
				className: `${clsBase} ${cls("delete-btn")}`,
			},
			batchExit: {
				text: "Exit",
				click: () => this.toggleBatchSelection(),
				className: `${clsBase} ${cls("exit-btn")}`,
			},
		};
	}

	private getToolbarComponentDefinitions(defaultExpression: string) {
		return [
			{
				id: "searchInput",
				init: () => {
					this.searchFilter?.destroy();
					this.searchFilter = mountSearchFilter({
						app: this.app,
						container: this.container,
						onFilterChange: () => this.scheduleRefreshEvents(),
					});
				},
			},
			{
				id: "expressionFilter",
				init: () => {
					this.expressionFilter?.destroy();
					this.expressionFilter = mountExpressionFilter({
						app: this.app,
						container: this.container,
						onFilterChange: () => this.scheduleRefreshEvents(),
						initialValue: defaultExpression,
					});
				},
			},
			{
				id: "filterPresets",
				init: () => {
					this.filterPresetSelector?.destroy();
					// Presets fill the expression filter. When the expression filter input
					// isn't an enabled toolbar button there's nothing to fill, so mount a
					// headless (hidden) one that presets still seed and that participates in
					// filtering — otherwise selecting a preset would silently do nothing.
					if (!this.expressionFilter) {
						this.expressionFilter = mountExpressionFilter({
							app: this.app,
							container: this.container,
							onFilterChange: () => this.scheduleRefreshEvents(),
							initialValue: defaultExpression,
							hidden: true,
						});
					}
					this.filterPresetSelector = mountFilterPresetSelector({
						app: this.app,
						bundle: this.bundle,
						container: this.container,
						onPresetSelected: (expression: string) => this.expressionFilter?.setFilterValue(expression),
					});
				},
			},
		];
	}

	private setMobileControlsCollapsed(collapsed: boolean): void {
		this.mobileControlsCollapsed = collapsed;
		this.applyMobileControlsCollapsedState();
	}

	/** The view header's ▾ calls this: while collapsed, the toolbar's own chevron is not rendered. */
	expandHeader(): void {
		this.setHeaderCollapsed(false);
	}

	private setHeaderCollapsed(collapsed: boolean): void {
		this.headerCollapsed = collapsed;
		// Tabs and Nav are rows you keep open on purpose, so collapsing the header
		// leaves them as they are (both are remembered across restarts). Only the
		// view switchers fold away with it, or "expanded" would mean five rows on
		// the next open.
		if (collapsed) this.viewsExpanded = false;
		this.applyHeaderCollapsedState();
		this.updateToolbar();
	}

	private setViewsExpanded(expanded: boolean): void {
		this.viewsExpanded = expanded;
		this.applyHeaderCollapsedState();
	}

	private setNavExpanded(expanded: boolean): void {
		this.navExpanded = expanded;
		this.navRowMemory.set(this.navRowScope(), expanded);
		this.applyHeaderCollapsedState();
	}

	/** One flag per calendar; the store keeps vaults apart. */
	private navRowScope(): string {
		return `${this.bundle.calendarId}:nav-row-expanded`;
	}

	private openStatusMenu(ev: MouseEvent): void {
		const menu = new Menu();
		for (const item of hiddenEventsMenuItems(this.filteredEventsCount, this.skippedEventsCount)) {
			menu.addItem((menuItem) =>
				menuItem
					.setTitle(item.label)
					.setIcon(item.kind === "filtered" ? "filter" : "eye-off")
					.onClick(() =>
						item.kind === "filtered"
							? openFilteredEventsModal(this.app, this.bundle, this.filteredEvents)
							: this.showSkippedEventsModal()
					)
			);
		}
		const target = ev.currentTarget;
		if (target instanceof HTMLElement) {
			const rect = target.getBoundingClientRect();
			menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
		} else {
			menu.showAtMouseEvent(ev);
		}
	}

	private applyHeaderCollapsedState(): void {
		const isMobile = this.isMobileView();
		this.container.classList.toggle(cls("header-collapsed"), isMobile && this.headerCollapsed);
		this.container.classList.toggle(cls("views-row-expanded"), isMobile && this.viewsExpanded);
		this.container.classList.toggle(cls("nav-row-expanded"), isMobile && this.navExpanded);
		this.scheduleStickyOffsetsUpdate();
	}

	/**
	 * The remembered all-day mode is inert outside `timeGrid`, so crossing that
	 * boundary both re-resolves the options and reshapes the toolbar (the
	 * `allDayMode` button is only rendered where it means something).
	 */
	private handleViewTypeChange(previousViewType: string, viewType: string): void {
		if (!this.calendar) return;
		// Every option that changes redraws the whole grid, so they change together.
		this.calendar.batchRendering(() => {
			this.applyAllDayOptions();
			if (isAllDayCapableView(previousViewType) !== isAllDayCapableView(viewType)) {
				this.updateToolbar();
			}
		});
	}

	private cycleAllDayMode(): void {
		this.allDayMode = nextAllDayMode(this.allDayMode);
		this.applyAllDayOptions();
		this.updateToolbar();
	}

	/**
	 * Single writer for `allDaySlot` / `dayMaxEvents` / the expanded container
	 * class. Every path that could change the answer — settings edit, view change,
	 * breakpoint cross, mode cycle — routes here, so the three can't drift apart.
	 */
	private applyAllDayOptions(): void {
		if (!this.calendar) return;
		const settings = this.bundle.settingsStore.currentSettings;
		const options = resolveAllDayOptions(this.allDayMode, this.calendar.view.type, settings, this.isMobileView());
		this.calendar.setOption("allDaySlot", options.allDaySlot);
		this.calendar.setOption("dayMaxEvents", options.dayMaxEvents);
		this.container.classList.toggle(cls("all-day-expanded"), options.expanded);
		this.container.classList.toggle(cls("all-day-only"), options.timedHidden);
		// Same triggers (view change, breakpoint cross), so it rides here rather
		// than growing a second set of call sites.
		this.calendar.setOption("titleFormat", titleFormatFor(this.calendar.view.type, this.isMobileView()));
		this.scheduleStickyOffsetsUpdate();
	}

	private applyMobileControlsCollapsedState(): void {
		const shouldCollapse = this.isMobileView() && this.mobileControlsCollapsed;
		this.container.classList.toggle(cls("mobile-controls-collapsed"), shouldCollapse);
		this.updateMobileControlsToggleButtonElement();
		this.scheduleStickyOffsetsUpdate();
	}

	private updateMobileControlsToggleButtonElement(): void {
		const btn = this.container.querySelector(".fc-mobileControls-button");
		if (!btn?.instanceOf(HTMLElement)) return;

		btn.classList.add(cls("mobile-controls-toggle"));
		btn.classList.toggle(cls("mobile-controls-toggle-expanded"), !this.mobileControlsCollapsed);
		btn.classList.toggle(cls("mobile-controls-toggle-collapsed"), this.mobileControlsCollapsed);
	}

	private shouldShowMobileControlsToggle(toolbarButtons: Set<string>): boolean {
		return (
			toolbarButtons.has("zoomLevel") ||
			toolbarButtons.has("filterPresets") ||
			toolbarButtons.has("searchInput") ||
			toolbarButtons.has("expressionFilter")
		);
	}

	private ensureMobileControlsExpanded(): void {
		if (!this.isMobileView()) return;
		if (!this.mobileControlsCollapsed) return;
		this.mobileControlsCollapsed = false;
		this.applyMobileControlsCollapsedState();
	}

	private scheduleStickyOffsetsUpdate(): void {
		if (this.stickyOffsetsRafId !== null) return;
		this.stickyOffsetsRafId = window.requestAnimationFrame(() => {
			this.stickyOffsetsRafId = null;
			this.updateStickyOffsets();
		});
	}

	private updateStickyOffsets(): void {
		const toolbar = this.container.querySelector(".fc-header-toolbar.fc-toolbar");
		const toolbarEl = toolbar?.instanceOf(HTMLElement) ? toolbar : null;
		const toolbarRect = toolbarEl?.getBoundingClientRect();
		const toolbarHeight = toolbarRect ? Math.round(toolbarRect.height) : 0;
		const stickyToolbarOffset = Math.round(toolbarHeight);

		const dayHeaderCell = this.container.querySelector(".fc-col-header-cell");
		const dayHeaderEl = dayHeaderCell?.instanceOf(HTMLElement) ? dayHeaderCell : null;
		const dayHeaderHeight = dayHeaderEl ? Math.round(dayHeaderEl.getBoundingClientRect().height) : 0;

		this.container.style.setProperty("--prisma-sticky-toolbar-offset", `${stickyToolbarOffset}px`);
		this.container.style.setProperty("--prisma-sticky-day-header-height", `${dayHeaderHeight}px`);
	}

	// ─── Event Count Buttons ─────────────────────────────────────

	private updateSkippedEventsButton(count: number): void {
		this.skippedEventsCount = count;
		this.applySkippedEventsButtonState();
		this.applyStatusMenuButtonState();
	}

	private updateFilteredEventsButton(count: number): void {
		this.filteredEventsCount = count;
		this.applyFilteredEventsButtonState();
		this.applyStatusMenuButtonState();
	}

	/** Phone only: the one icon that stands in for the filtered and skipped counts. */
	private applyStatusMenuButtonState(): void {
		if (!this.calendar) return;
		const btn = this.container.querySelector(".fc-statusMenu-button");
		if (!btn || !btn.instanceOf(HTMLElement)) return;
		const items = hiddenEventsMenuItems(this.filteredEventsCount, this.skippedEventsCount);
		if (!btn.querySelector("svg")) setIcon(btn, "eye-off");
		btn.setAttribute("aria-label", items.length > 0 ? items.map((item) => item.label).join(", ") : "No hidden events");
		btn.classList.toggle(cls("fc-button-visible"), items.length > 0);
		btn.classList.toggle(cls("fc-button-hidden"), items.length === 0);
	}

	private applyFilteredEventsButtonState(): void {
		if (!this.calendar) return;
		const text = this.getFilteredEventsButtonText();
		const tooltip = `${this.filteredEventsCount} event${this.filteredEventsCount === 1 ? "" : "s"} filtered out by search or expression filters`;
		this.updateButtonElement(".fc-filteredEvents-button", text, this.filteredEventsCount > 0, tooltip);
	}

	private applySkippedEventsButtonState(): void {
		if (!this.calendar) return;
		const text = this.getSkippedEventsButtonText();
		const tooltip = `${this.skippedEventsCount} event${this.skippedEventsCount === 1 ? "" : "s"} hidden from calendar`;
		this.updateButtonElement(".fc-skippedEvents-button", text, this.skippedEventsCount > 0, tooltip);
	}

	private updateButtonElement(selector: string, text: string, isVisible: boolean, tooltip?: string): void {
		const btn = this.container.querySelector(selector);
		if (!btn?.instanceOf(HTMLElement)) {
			return;
		}

		// Only update if text has changed to prevent unnecessary DOM manipulation and duplication
		if (btn.textContent !== text) {
			btn.textContent = text;
		}

		if (tooltip !== undefined && btn.title !== tooltip) {
			btn.title = tooltip;
		}

		if (isVisible) {
			btn.classList.remove(cls("fc-button-hidden"));
			btn.classList.add(cls("fc-button-visible"));
		} else {
			btn.classList.remove(cls("fc-button-visible"));
			btn.classList.add(cls("fc-button-hidden"));
		}
	}

	private cleanupEventCountButtons(): void {
		const cleanupButton = (selector: string) => {
			const btn = this.container.querySelector(selector);
			if (btn?.instanceOf(HTMLElement)) {
				btn.textContent = "";
				btn.title = "";
				btn.classList.remove(cls("fc-button-visible"));
				btn.classList.add(cls("fc-button-hidden"));
			}
		};

		cleanupButton(".fc-filteredEvents-button");
		cleanupButton(".fc-skippedEvents-button");
	}

	private getFilteredEventsButtonText(): string {
		return `${this.filteredEventsCount} filtered`;
	}

	private getSkippedEventsButtonText(): string {
		return `${this.skippedEventsCount} skipped`;
	}

	private getSelectedEventsButtonText(): string {
		return `${this.selectedEventsCount} selected`;
	}

	// ─── Event Refresh ───────────────────────────────────────────

	/**
	 * Debounced entry point for all event refreshes.
	 * Coalesces rapid calls into a single RAF and prevents re-entrance
	 * while a refresh is in progress (queues one pending refresh instead).
	 */
	private scheduleRefreshEvents(): void {
		if (this.isRefreshingEvents) {
			this.pendingRefreshRequest = true;
			return;
		}
		if (this.refreshRafId !== null) return;

		this.refreshRafId = window.requestAnimationFrame(() => {
			this.refreshRafId = null;
			this.isRefreshingEvents = true;
			this.pendingRefreshRequest = false;
			void this.refreshEvents();
		});
	}

	private releaseRefreshLock(): void {
		this.isRefreshingEvents = false;
		if (this.pendingRefreshRequest) {
			this.pendingRefreshRequest = false;
			this.scheduleRefreshEvents();
		}
	}

	/**
	 * FullCalendar snapshots the dragged event at drag start and merges that snapshot
	 * back on drop, so a sync that replaces or removes that event mid-drag leaves a
	 * ghost copy of it. Syncs therefore wait for the drag's end. One that paged to
	 * another range still draws, and is replayed so the feed absorbs what the drop merged.
	 */
	private deferSyncDuringInteraction(): boolean {
		if (!this.isEventInteractionActive()) return false;
		this.refreshDeferredByInteraction = true;
		return this.holdsEventsStill();
	}

	/**
	 * Tiles changing mid-drag would move the days under the pointer. A drag that
	 * paged to another range is the exception: that range starts out empty.
	 */
	private holdsEventsStill(): boolean {
		return this.isEventInteractionActive() && !this.dragNavigatedInterval;
	}

	private flushRefreshDeferredByInteraction = (): void => {
		if (!this.refreshDeferredByInteraction) return;
		this.refreshDeferredByInteraction = false;
		this.scheduleRefreshEvents();
	};

	private async refreshEvents(): Promise<void> {
		const feed = this.eventFeed;
		if (!this.calendar || !feed || !this.isIndexingComplete) {
			this.releaseRefreshLock();
			return;
		}

		const signal = feed.begin();
		const scroll = new ScrollKeeper([
			this.hostEl.querySelector(".prisma-tab-content") ?? this.hostEl.querySelector(".view-content"),
			this.container.querySelector(".fc-scroller"),
		]);
		let hasRedrawn = false;

		try {
			const calendarEvents = await this.buildCalendarEvents(this.calendar.view);
			if (!signal.aborted) {
				// Every day's dots at once: they outline a range whose tiles are still loading.
				this.updateColorDots();
				// Checked after the build: a drag can begin while it awaits.
				if (!this.deferSyncDuringInteraction()) {
					hasRedrawn = await feed.sync(calendarEvents, signal, {
						onCleared: () => scroll.settle(),
						onBatch: () => scroll.restore(),
					});
				}
			}
		} catch (error) {
			console.error("[CalendarView] Error refreshing calendar events:", error);
		}

		if (!hasRedrawn || signal.aborted) {
			this.releaseRefreshLock();
			return;
		}
		this.decorateEvents();
		window.requestAnimationFrame(() => {
			scroll.restore();
			this.releaseRefreshLock();
		});
	}

	/** Stops filling in events; a refresh that still needs them is queued. */
	private cancelEventLoad(): void {
		this.eventFeed?.cancel();
		if (this.isRefreshingEvents) this.pendingRefreshRequest = true;
	}

	private redrawAllEventsOnNextRefresh(): void {
		this.cancelEventLoad();
		this.eventFeed?.invalidate();
		this.colorDotSnapshot = "";
	}

	/** Re-applies the highlights Prisma lays over FullCalendar's own tiles. */
	private decorateEvents(): void {
		this.batchSelectionManager?.refreshSelectionStyling();
		if (this.showConnections) this.renderConnections();
		this.updateUpcomingEventHighlight();
		this.updateTrackedEventHighlight();
	}

	private async buildCalendarEvents(view: { activeStart: Date; activeEnd: Date }): Promise<FCPrismaEventInput[]> {
		return perf.measureAsync("calendar.buildEvents", () => this.buildCalendarEventsInner(view));
	}

	private async buildCalendarEventsInner(view: { activeStart: Date; activeEnd: Date }): Promise<FCPrismaEventInput[]> {
		const start = toLocalISOString(view.activeStart);
		const end = toLocalISOString(view.activeEnd);

		const nonSkipped = await this.bundle.eventStore.getEvents({ start, end });
		const skippedCount = this.bundle.eventStore.countSkippedEvents({ start, end });
		this.updateSkippedEventsButton(skippedCount);

		const visibleEvents: CalendarEvent[] = [];
		const filteredEvents: CalendarEvent[] = [];

		for (const event of nonSkipped) {
			const passesFilters =
				(this.searchFilter?.shouldInclude({ meta: event.meta, title: event.title }) ?? true) &&
				(this.expressionFilter?.shouldInclude(event) ?? true);

			(passesFilters ? visibleEvents : filteredEvents).push(event);
		}

		this.filteredEvents = filteredEvents;
		this.updateFilteredEventsButton(filteredEvents.length);

		// Build color-dot index while mapping events (avoids a second O(n) pass)
		this.colorDotIndex.clear();

		const settings = this.bundle.settingsStore.currentSettings;

		return visibleEvents.map((event) => {
			const classNames = ["regular-event"];
			const allColors = this.getAllEventColors(event);
			const primaryColor = allColors[0] ?? settings.defaultNodeColor;
			const displayColor = settings.colorMode === "off" ? settings.defaultNodeColor : primaryColor;

			const start = stripZ(event.start);
			const end = event.end ? stripZ(event.end) : undefined;

			// Index color by date for O(1) color-dot lookup — only custom colors,
			// not the default fallback (dots should highlight configured distinctions)
			if (allColors.length > 0) {
				const dateKey = start.slice(0, 10);
				let colorSet = this.colorDotIndex.get(dateKey);
				if (!colorSet) {
					colorSet = new Set();
					this.colorDotIndex.set(dateKey, colorSet);
				}
				colorSet.add(primaryColor);
			}

			const folder = event.meta["folder"];
			const folderStr = typeof folder === "string" ? folder : "";
			const meta = event.meta;

			return {
				id: event.id,
				title: event.title,
				start,
				end,
				allDay: event.allDay,
				extendedProps: {
					filePath: event.ref.filePath,
					folder: folderStr,
					originalTitle: event.title,
					frontmatterDisplayData: meta,
					virtualKind: event.virtualKind,
					...(event.virtualKind === "manual" ? { virtualEventId: event.id } : {}),
					computedColors: allColors,
					frontmatterHash: hashFrontmatter(meta),
					skipped: event.skipped,
				},
				backgroundColor: displayColor,
				borderColor: displayColor,
				className: classNames.join(" "),
			} as FCPrismaEventInput;
		});
	}

	// ─── Event Rendering ─────────────────────────────────────────

	private getEventRenderContext(): EventRenderContext {
		return {
			app: this.app,
			settings: this.bundle.settingsStore.currentSettings,
			isMobile: this.isMobileView(),
			calendarIconCache: this.calendarIconCache,
			iconEvaluator: this.iconEvaluator,
		};
	}

	private getEventColor(event: Pick<CalendarEvent, "meta">): string {
		return resolveEventColor(event.meta, this.bundle, this.colorEvaluator);
	}

	private getAllEventColors(event: Pick<CalendarEvent, "meta">): string[] {
		return resolveAllEventColors(event.meta, this.bundle, this.colorEvaluator);
	}

	private handleEventMount(info: EventMountInfo): void {
		// FullCalendar rewrites tile className on redraw; styling classes belong in eventClassNames.
		const element = info.el;
		const event = info.event;
		const settings = this.bundle.settingsStore.currentSettings;

		const allColors = event.extendedProps.computedColors ?? [];
		const eventColor = allColors[0] || this.getEventColor({ meta: event.extendedProps.frontmatterDisplayData ?? {} });

		applyEventMountStyling(element, event, settings, eventColor, allColors);

		const filePath = event.extendedProps["filePath"];
		if (filePath && isFileBackedEvent(event)) {
			attachLazyNotePreview(element, filePath, this.app);
		}
	}

	/**
	 * FullCalendar re-runs `eventClassNames` only when an event's data changes,
	 * and a session start / break / stop changes none — so classes toggled on the
	 * DOM were wiped by the next resize. Stamping the classes as event data makes
	 * FullCalendar re-render exactly the tiles whose tracking state moved.
	 */
	private updateTrackedEventHighlight(): void {
		if (!this.calendar) return;
		const session = MinimizedModalManager.getState();
		const now = Date.now();
		for (const event of this.calendar.getEvents()) {
			const filePath: unknown = event.extendedProps["filePath"];
			const classes = trackedTileClassNames(typeof filePath === "string" ? filePath : null, session);
			const next = classes.join(" ");
			const current: unknown = event.extendedProps[TRACKING_CLASSES_PROP] ?? "";
			if (current !== next) event.setExtendedProp(TRACKING_CLASSES_PROP, next);
			// The file's End Date lags the clock by up to the session's write
			// interval; show the tracked tile growing with the clock instead.
			if (classes.length > 0 && event.start && !event.allDay) {
				const projected = projectTrackedEnd(event.start, now);
				if (event.end?.getTime() !== projected.getTime()) event.setEnd(projected);
			}
		}
	}

	/**
	 * Bring a just-started session into view: move to its date if the current
	 * range doesn't hold it, then center a time grid on the slot of its start.
	 * Not `scrollToTime` — FullCalendar's scroller never overflows here; the tab
	 * content scrolls, so this walks every scroller as `scrollToNow` does. The
	 * scroll waits a frame for a navigation's re-render to land.
	 */
	private revealTrackedSession(startTime: number | null): void {
		const calendar = this.calendar;
		if (!calendar || startTime === null) return;
		const start = new Date(startTime);
		const { activeStart, activeEnd } = calendar.view;
		if (start < activeStart || start >= activeEnd) calendar.gotoDate(start);
		if (!calendar.view.type.startsWith("timeGrid")) return;
		window.requestAnimationFrame(() => {
			const slots = Array.from(this.container.querySelectorAll<HTMLElement>("td.fc-timegrid-slot-lane[data-time]"));
			const time = pickTrackedSlotTime(
				slots.map((slot) => slot.dataset["time"] ?? ""),
				start
			);
			const slot = slots.find((candidate) => candidate.dataset["time"] === time);
			if (slot) this.scrollElementToCenter(slot);
		});
	}

	private updateColorDots(): void {
		if (!this.calendar) return;

		const settings = this.bundle.settingsStore.currentSettings;
		const viewType = this.calendar.view.type;
		const shouldRender = settings.showColorDots && (viewType === "dayGridMonth" || viewType === "multiMonthYear");

		// Build a snapshot string from the index to detect changes cheaply
		const snapshot = shouldRender ? `${viewType}|${this.buildColorDotSnapshot()}` : "";
		if (snapshot === this.colorDotSnapshot) return;
		this.colorDotSnapshot = snapshot;

		// Remove day-cell level dots only; event-level overflow dots are managed
		// by the event rendering pipeline and must not be stripped here — the
		// no-diff path in performIncrementalUpdate does not re-render events.
		for (const dot of Array.from(
			this.container.querySelectorAll(`.${cls("day-color-dots")}:not(.${cls("event-color-dots")})`)
		)) {
			dot.remove();
		}

		if (!shouldRender) return;

		const dayCells = Array.from(this.container.querySelectorAll(".fc-daygrid-day"));
		const maxDots = this.isMobileView() ? 6 : 8;

		for (const dayCell of dayCells) {
			const dateAttr = dayCell.getAttribute("data-date");
			if (!dateAttr) continue;

			// O(1) lookup from pre-built index instead of filtering all events
			const colors = this.colorDotIndex.get(dateAttr);
			if (!colors || colors.size === 0) continue;

			const frag = createFragment();
			frag.appendChild(buildColorDotsContainer([...colors], maxDots));
			dayCell.querySelector(".fc-daygrid-day-top")?.appendChild(frag);
		}
	}

	private buildColorDotSnapshot(): string {
		const parts: string[] = [];
		for (const [date, colors] of this.colorDotIndex) {
			parts.push(`${date}:${[...colors].join(",")}`);
		}
		return parts.join("|");
	}

	// ─── Event Interaction ───────────────────────────────────────

	/**
	 * Lazily self-heal a stale "phantom" event. When the user interacts with a
	 * file-backed event whose backing file no longer exists (a leftover from a
	 * rename/move whose deletion was missed), purge it from the store — which
	 * re-renders the calendar without it — and tell the user, instead of letting
	 * the action fail against a file that isn't there. Returns true when the
	 * event was a phantom and the caller should abort.
	 *
	 * The vault lookup only happens on interaction (click, context menu, drag),
	 * never on every render.
	 */
	private healIfOrphanEvent(event: ClassifiableEvent): boolean {
		if (!isOrphanedFileEvent(event, (filePath) => this.app.vault.getAbstractFileByPath(filePath) !== null)) {
			return false;
		}

		const filePath = getFilePath(event);
		if (filePath) this.bundle.eventStore.invalidate(filePath);
		// The store may never have held this event (a ghost FullCalendar re-inserted
		// on a drop), so invalidating changes nothing and fires no refresh. Refresh
		// anyway: the event feed's reconciliation is what removes it from the grid.
		this.scheduleRefreshEvents();
		new Notice("This event no longer exists — removing it from the calendar.");
		return true;
	}

	private handleEventClick(
		info: {
			event: Pick<CalendarEventData, "title" | "extendedProps" | "start" | "end" | "allDay">;
		},
		eventEl: HTMLElement
	): void {
		const event = info.event;
		if (this.healIfOrphanEvent(event)) {
			return;
		}

		const filePath = event.extendedProps.filePath;
		const virtualKind = event.extendedProps.virtualKind;

		if (virtualKind === "holiday") {
			return;
		}

		if (virtualKind === "recurring" && this.handleRecurringEventClick(event)) {
			return;
		}

		if (this.isMobileView()) {
			this.handleMobileEventClick(event, eventEl);
			return;
		}

		if (filePath && typeof filePath === "string") {
			void this.app.workspace.openLinkText(filePath, "", false);
		}
	}

	private handleRecurringEventClick(event: Pick<CalendarEventData, "title" | "extendedProps">): boolean {
		const filePath = event.extendedProps.filePath;
		if (!filePath || typeof filePath !== "string") return false;

		const sourceFile = this.app.vault.getAbstractFileByPath(filePath);
		if (!(sourceFile instanceof TFile)) return false;

		const cache = this.app.metadataCache.getFileCache(sourceFile);
		if (!cache?.frontmatter) return false;

		const previewEvent: PreviewEventData = {
			title: event.title,
			start: null,
			end: null,
			allDay: false,
			extendedProps: {
				filePath,
				frontmatterDisplayData: cache.frontmatter,
			},
		};
		showEventPreviewModal(this.app, this.bundle, previewEvent);
		return true;
	}

	private handleMobileEventClick(
		event: Pick<CalendarEventData, "title" | "extendedProps" | "start" | "end" | "allDay">,
		eventEl: HTMLElement
	): void {
		const currentTime = Date.now();
		const timeSinceLastTap = currentTime - this.lastMobileTapTime;

		// Double tap — open the note
		if (timeSinceLastTap < DOUBLE_TAP_DELAY_MS && timeSinceLastTap > 0) {
			this.lastMobileTapTime = 0;
			const filePath = event.extendedProps.filePath;
			if (filePath && typeof filePath === "string") {
				void this.app.workspace.openLinkText(filePath, "", false);
			}
			return;
		}

		// Single tap — show context menu
		this.lastMobileTapTime = currentTime;
		const rect = eventEl.getBoundingClientRect();
		this.eventContextMenu.show({ x: rect.left + rect.width / 2, y: rect.top }, { event }, eventEl, this.container, {
			mobile: true,
		});
	}

	private handleDateClick(info: { date: Date; allDay: boolean }): void {
		const clickedDate = info.date;
		const isAllDay = info.allDay;
		const settings = this.bundle.settingsStore.currentSettings;

		const endDate = new Date(clickedDate);
		endDate.setMinutes(endDate.getMinutes() + settings.defaultDurationMinutes);

		const newEvent = {
			title: "",
			start: toLocalISOString(clickedDate),
			end: isAllDay ? null : toLocalISOString(endDate),
			allDay: isAllDay,
			extendedProps: {
				filePath: null as string | null,
			},
		};

		openEventCreateModal(this.app, this.bundle, newEvent);
		this.calendar?.unselect();
	}

	private handleDateSelection(info: { start: Date; end: Date; allDay: boolean }): void {
		const newEvent = {
			title: "",
			start: toLocalISOString(info.start),
			end: toLocalISOString(info.end),
			allDay: info.allDay,
			extendedProps: {
				filePath: null as string | null,
			},
		};

		openEventCreateModal(this.app, this.bundle, newEvent);
		this.calendar?.unselect();
	}

	openCreateEventModal(autoStartStopwatch = false): void {
		if (autoStartStopwatch) {
			MinimizedModalManager.startNewStopwatchSessionAndOpenModal(this.app, this.bundle);
			return;
		}

		const settings = this.bundle.settingsStore.currentSettings;
		const now = new Date();
		const roundedStart = roundToNearestHour(now);

		const endDate = new Date(roundedStart);
		endDate.setMinutes(endDate.getMinutes() + settings.defaultDurationMinutes);

		const newEvent = {
			title: "",
			start: toLocalISOString(roundedStart),
			end: toLocalISOString(endDate),
			allDay: false,
			extendedProps: {
				filePath: null as string | null,
			},
		};

		openEventCreateModal(this.app, this.bundle, newEvent);
	}

	openEditModalForFocusedEvent(): void {
		if (!this.lastFocusedEventInfo) {
			return;
		}

		const event = toLiveEvent(this.calendar, this.lastFocusedEventInfo);

		const eventInfo =
			event.extendedProps.virtualKind === "recurring"
				? getSourceEventInfoFromVirtual(event, this.bundle.eventStore)
				: {
						title: event.title,
						start: event.start,
						end: event.end,
						allDay: event.allDay,
						extendedProps: {
							...event.extendedProps,
							frontmatterDisplayData: event.extendedProps.frontmatterDisplayData ?? {},
						},
					};

		if (!eventInfo) {
			return;
		}

		this.eventContextMenu.openEditModal(eventInfo);
	}

	// ─── Focused Event Actions ───────────────────────────────────

	setFocusedEventStartToNow(): void {
		this.fillFocusedEventTime(
			(settings) => settings.startDateProp,
			() => toLocalISOString(new Date())
		);
	}

	setFocusedEventEndToNow(): void {
		this.fillFocusedEventTime(
			(settings) => settings.endDateProp,
			() => toLocalISOString(new Date())
		);
	}

	fillFocusedEventStartFromPrevious(): void {
		this.fillFocusedEventTime(
			(settings) => settings.startDateProp,
			(event, filePath) => {
				const previousEvent = findAdjacentEvent(this.bundle.eventStore, event.start, filePath, "previous");
				return previousEvent && isTimedEvent(previousEvent) ? previousEvent.end : undefined;
			}
		);
	}

	fillFocusedEventEndFromNext(): void {
		this.fillFocusedEventTime(
			(settings) => settings.endDateProp,
			(event, filePath) => {
				const nextEvent = findAdjacentEvent(this.bundle.eventStore, event.start, filePath, "next");
				return nextEvent?.start;
			}
		);
	}

	private fillFocusedEventTime(
		propertyGetter: (settings: SingleCalendarConfig) => string,
		timeValueGetter: (event: CalendarEventData, filePath: string) => string | undefined
	): void {
		if (!this.lastFocusedEventInfo) {
			return;
		}

		const event = toLiveEvent(this.calendar, this.lastFocusedEventInfo);

		if (isAnyVirtual(getVirtualKind(event))) {
			return;
		}

		const filePath = event.extendedProps.filePath;
		if (!filePath || typeof filePath !== "string") {
			return;
		}

		const timeValue = timeValueGetter(event, filePath);
		if (!timeValue) {
			return;
		}

		const settings = this.bundle.settingsStore.currentSettings;
		const propertyName = propertyGetter(settings);

		void this.bundle.commandManager.executeCommand(fillTime(this.bundle, filePath, propertyName, timeValue));
	}

	// ─── Drag & Drop ─────────────────────────────────────────────

	private async handleEventDrop(info: {
		event: CalendarEventData;
		oldEvent: Pick<CalendarEventData, "start" | "end" | "allDay">;
		revert: () => void;
	}): Promise<void> {
		const updateInfo = this.extractEventUpdateInfo(info);
		if (updateInfo) {
			await this.handleEventUpdate(updateInfo, "Error updating event dates:");
		}
	}

	private async handleEventResize(info: {
		event: CalendarEventData;
		oldEvent: Pick<CalendarEventData, "start" | "end" | "allDay">;
		revert: () => void;
	}): Promise<void> {
		const updateInfo = this.extractEventUpdateInfo(info);
		if (updateInfo) {
			await this.handleEventUpdate(updateInfo, "Error updating event duration:");
		}
	}

	private async handleEventUpdate(info: EventUpdateInfo, errorMessage: string): Promise<void> {
		if (isAnyVirtual(getVirtualKind(info.event))) {
			info.revert();
			return;
		}

		if (this.healIfOrphanEvent(info.event)) {
			info.revert();
			return;
		}

		const filePath = info.event.extendedProps.filePath;
		if (!filePath || typeof filePath !== "string") {
			console.error("[CalendarView] No file path found for event");
			info.revert();
			return;
		}

		try {
			const newDateTime: EventDateTime = {
				start: toLocalISOString(info.event.start),
				end: info.event.end ? toLocalISOString(info.event.end) : undefined,
				allDay: info.event.allDay || false,
			};
			const oldDateTime: EventDateTime = {
				start: toLocalISOString(info.oldEvent.start),
				end: info.oldEvent.end ? toLocalISOString(info.oldEvent.end) : undefined,
				allDay: info.oldEvent.allDay || false,
			};
			const command = new UpdateEventCommand(this.app, this.bundle, filePath, newDateTime, oldDateTime);

			await this.bundle.commandManager.executeCommand(command);
		} catch (error) {
			console.error(`[CalendarView] ${errorMessage}`, error);
			info.revert();
		}
	}

	/**
	 * Extracts plain object data from FullCalendar EventApi objects.
	 * EventApi uses getters on the prototype, so spread operator doesn't work.
	 */
	private extractEventUpdateInfo(info: {
		event: CalendarEventData;
		oldEvent: Pick<CalendarEventData, "start" | "end" | "allDay">;
		revert: () => void;
	}): EventUpdateInfo | null {
		if (!info.event.start) {
			info.revert();
			return null;
		}

		return {
			event: {
				title: info.event.title,
				start: info.event.start,
				end: info.event.end,
				allDay: info.event.allDay,
				extendedProps: info.event.extendedProps,
			},
			oldEvent: {
				start: info.oldEvent.start || new Date(),
				end: info.oldEvent.end,
				allDay: info.oldEvent.allDay,
			},
			revert: info.revert,
		};
	}

	private handleGlobalPointerUpForUntrackedDrop = (e: PointerEvent): void => {
		if (!this.isDraggingCalendarEvent || !this.draggingCalendarEventFilePath) return;

		// Only this calendar's own panel, open and not collapsed, takes the drop.
		const panel = findUntrackedSidebarPanel(this.container.ownerDocument, this.bundle.calendarId);
		if (!panel || !isPointInsideVisibleElement(e.clientX, e.clientY, panel)) return;
		const group = findUntrackedGroupAt(this.container.ownerDocument, panel, e.clientX, e.clientY);
		void this.moveCalendarEventToUntracked(this.draggingCalendarEventFilePath, group?.value);
	};

	/**
	 * Unschedule the event; dropped on a group of a grouped panel, also give it
	 * that group's value — one command, so one undo restores both
	 * ([[spec-untracked-events-grouped-by-property]]).
	 */
	private async moveCalendarEventToUntracked(filePath: string, group?: UntrackedGroupValue): Promise<void> {
		const settings = this.bundle.settingsStore.currentSettings;

		const propertyUpdates = new Map<string, string | null>();
		propertyUpdates.set(settings.startDateProp, null);
		propertyUpdates.set(settings.endDateProp, null);
		propertyUpdates.set(settings.startDayProp, null);
		propertyUpdates.set(settings.endDayProp, null);
		propertyUpdates.set(settings.allDayProp, null);
		const groupBy = settings.untrackedGroupByProperty.trim();
		if (group !== undefined && groupBy) propertyUpdates.set(groupBy, group);

		const command = updateFrontmatter(this.bundle, filePath, propertyUpdates);
		await this.bundle.commandManager.executeCommand(command);
	}

	private async handleExternalDrop(info: DropArg): Promise<void> {
		const filePath = info.draggedEl.getAttribute("data-file-path");

		if (filePath) {
			try {
				const file = this.app.vault.getAbstractFileByPath(filePath);

				if (file instanceof TFile) {
					const settings = this.bundle.settingsStore.currentSettings;
					const localISO = toLocalISOString(info.date);
					const dateStr = localISO.split("T")[0];
					const timeStr = localISO.split("T")[1];

					const propertyUpdates = new Map<string, string | null>();

					if (info.allDay) {
						propertyUpdates.set(settings.startDayProp, dateStr);
						propertyUpdates.set(settings.allDayProp, "true");
						propertyUpdates.set(settings.startDateProp, null);
						propertyUpdates.set(settings.endDateProp, null);
					} else {
						const startDateTime = `${dateStr}T${timeStr}`;
						const endTime = calculateEndTime(timeStr, settings.defaultDurationMinutes);
						const endDateTime = `${dateStr}T${endTime}`;

						propertyUpdates.set(settings.startDateProp, startDateTime);
						propertyUpdates.set(settings.endDateProp, endDateTime);
						propertyUpdates.set(settings.allDayProp, "false");
						propertyUpdates.set(settings.startDayProp, null);
						propertyUpdates.set(settings.endDayProp, null);
					}

					const command = updateFrontmatter(this.bundle, filePath, propertyUpdates);
					await this.bundle.commandManager.executeCommand(command);
				}
			} catch (error) {
				console.error("[CalendarView] Error handling drop:", error);
			}
		}
	}

	private setupDragEdgeScrolling(touchTarget: EventTarget | null): void {
		if (!this.calendar) return;

		const viewType = this.calendar.view.type;
		if (viewType === "dayGridMonth" || viewType === "listWeek" || viewType === "multiMonthYear") {
			return;
		}

		const EDGE_THRESHOLD = DRAG_EDGE_THRESHOLD_PX;
		const scrollDelay = this.bundle.settingsStore.currentSettings.dragEdgeScrollDelayMs;

		this.pinAllDaySectionForDrag();

		// The time grid's scrollable element only exists, and only overflows, when
		// the view is zoomed in enough that the day doesn't fit. When it does, a
		// pointer resting near the top/bottom edge scrolls it slowly so the drop
		// can land on an off-screen time.
		this.dragVerticalScroller = this.findVerticalScroller();
		this.dragInitialScrollTop = this.dragVerticalScroller?.scrollTop ?? 0;

		// FullCalendar can detach the original touch target while rendering its
		// drag mirror. Its touchmove events then never reach document, so retain
		// the target just as FullCalendar does for its own touch tracking.
		this.dragEdgeScrollListener = (e: PointerEvent | TouchEvent) => {
			if (!this.calendar) return;
			const point = "touches" in e ? e.touches.item(0) : e;
			if (!point) return;

			if (this.dragVerticalScroller) {
				const covers = [...this.container.querySelectorAll(STICKY_GRID_COVERS)].map(
					(el) => el.getBoundingClientRect().bottom
				);
				const band = visibleGridBand(this.dragVerticalScroller.getBoundingClientRect(), covers);
				const allDaySection = this.container.querySelector<HTMLElement>(ALL_DAY_DROP_ZONE);
				const allDayRect = allDaySection?.getBoundingClientRect() ?? null;
				const nextDir = resolveVerticalEdgeScrollDirection(point.clientY, band, EDGE_THRESHOLD, allDayRect);
				if (nextDir !== this.dragVerticalScrollDir) {
					this.dragVerticalScrollDir = nextDir;
					this.dragVerticalBandEnteredAt = nextDir ? Date.now() : 0;
				}
				if (this.dragVerticalScrollDir) this.ensureVerticalScrollLoop();

				// When scrollTop changed since pointerdown, FullCalendar's OffsetTracker
				// shifts the sticky all-day row's hitbox out of sync. Track and highlight
				// the actual sticky all-day cell under the pointer so drop still works.
				if (allDaySection && this.dragVerticalScroller.scrollTop !== this.dragInitialScrollTop) {
					this.updateStickyAllDayDropTarget(point.clientX, point.clientY, allDaySection, allDayRect);
				} else {
					this.clearStickyAllDayDropTarget();
				}
			}

			const now = Date.now();
			const calendarRect = this.container.getBoundingClientRect();
			const direction = edgeScrollDirection(point.clientX, calendarRect, EDGE_THRESHOLD);
			if (direction !== this.edgeBand) {
				this.edgeBand = direction;
				this.edgeBandEnteredAt = now;
			}
			const panel = findUntrackedSidebarPanel(this.container.ownerDocument, this.bundle.calendarId);
			const page = shouldPageOnDrag({
				direction,
				now,
				bandEnteredAt: this.edgeBandEnteredAt,
				lastPagedAt: this.lastEdgeScrollTime,
				delayMs: scrollDelay,
				calendarRect,
				panelRect: panel?.getBoundingClientRect() ?? null,
				overPanel: isPointInsideVisibleElement(point.clientX, point.clientY, panel),
			});
			if (!page || !direction) return;

			this.lastEdgeScrollTime = now;
			if (direction === "prev") {
				this.calendar.prev();
			} else {
				this.calendar.next();
			}
		};

		activeDocument.addEventListener("pointermove", this.dragEdgeScrollListener);
		this.dragTouchTarget = touchTarget ?? activeDocument;
		this.dragTouchTarget.addEventListener("touchmove", this.dragEdgeScrollListener as EventListener, { passive: true });
	}

	/**
	 * Freeze the all-day section at its current rendered height for the life of
	 * the drag. FullCalendar snapshots its hit geometry once at pointerdown
	 * (`OffsetTracker.origRect` in `prepareHits`) and never refreshes it, so
	 * when a mid-drag `prev()`/`next()` renders a week whose all-day count
	 * differs, the strip would grow/shrink and shift the timed grid under the
	 * stale geometry — drops land hours off the cursor or revert. Pinning the
	 * strip keeps the timed grid's vertical origin invariant across the
	 * navigation; resting layout is untouched. The height rides a CSS var so
	 * the clamp survives FC's in-place re-render (our container persists even
	 * when FC reconciles the section's children).
	 * See spec-fix-cross-week-drag-cursor-offset.
	 */
	private pinAllDaySectionForDrag(): void {
		const allDayScroller = this.container.querySelector<HTMLElement>(
			".fc-timegrid .fc-scrollgrid-section-body:first-of-type .fc-scroller"
		);
		if (!allDayScroller) return;
		this.container.style.setProperty(
			"--prisma-drag-allday-height",
			`${allDayScroller.getBoundingClientRect().height}px`
		);
		addCls(this.container, "drag-allday-pinned");
	}

	private unpinAllDaySectionForDrag(): void {
		removeCls(this.container, "drag-allday-pinned");
		this.container.style.removeProperty("--prisma-drag-allday-height");
	}

	/**
	 * The element whose `scrollTop` moves the time grid vertically. The calendar
	 * runs `height: "auto"`, so FullCalendar has no internal scroller — the outer
	 * `.prisma-tab-content` (Obsidian's `.view-content` as fallback) is the sole
	 * scroll container, same element `refreshEvents`/zoom restore drive. Returns
	 * `null` when it doesn't overflow (the day fits, so nothing to scroll).
	 */
	private findVerticalScroller(): HTMLElement | null {
		const scroller =
			this.hostEl.querySelector<HTMLElement>(".prisma-tab-content") ??
			this.hostEl.querySelector<HTMLElement>(".view-content");
		if (!scroller || scroller.scrollHeight <= scroller.clientHeight) return null;
		return scroller;
	}

	/**
	 * Drive a per-frame `scrollTop` nudge while the pointer rests in a vertical
	 * edge band. Self-terminates the moment the direction clears (pointer left the
	 * band) so a still pointer in the band keeps scrolling, and a centred one stops.
	 */
	private ensureVerticalScrollLoop(): void {
		if (this.dragVerticalScrollFrame !== null) return;
		const step = () => {
			const dir = this.dragVerticalScrollDir;
			const scroller = this.dragVerticalScroller;
			if (!dir || !scroller) {
				this.dragVerticalScrollFrame = null;
				return;
			}
			if (Date.now() - this.dragVerticalBandEnteredAt >= DRAG_VERTICAL_SCROLL_DELAY_MS) {
				scroller.scrollTop += dir === "up" ? -DRAG_VERTICAL_SCROLL_SPEED_PX : DRAG_VERTICAL_SCROLL_SPEED_PX;
			}
			this.dragVerticalScrollFrame = window.requestAnimationFrame(step);
		};
		this.dragVerticalScrollFrame = window.requestAnimationFrame(step);
	}

	private isEventInteractionActive(): boolean {
		return (this.dragGuards?.isActive() ?? false) || this.isDraggingCalendarEvent;
	}

	private cleanupDragEdgeScrolling(): void {
		this.unpinAllDaySectionForDrag();
		this.clearStickyAllDayDropTarget();
		if (this.dragEdgeScrollListener) {
			activeDocument.removeEventListener("pointermove", this.dragEdgeScrollListener);
			this.dragTouchTarget?.removeEventListener("touchmove", this.dragEdgeScrollListener as EventListener);
			this.dragTouchTarget = null;
			this.dragEdgeScrollListener = null;
		}
		if (this.dragEdgeScrollTimeout) {
			window.clearTimeout(this.dragEdgeScrollTimeout);
			this.dragEdgeScrollTimeout = null;
		}
		if (this.dragVerticalScrollFrame !== null) {
			window.cancelAnimationFrame(this.dragVerticalScrollFrame);
			this.dragVerticalScrollFrame = null;
		}
		this.dragVerticalScrollDir = null;
		this.dragVerticalBandEnteredAt = 0;
		this.dragVerticalScroller = null;
		this.dragInitialScrollTop = 0;
		this.lastEdgeScrollTime = 0;
		this.edgeBand = null;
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
		if (this.dragStickyAllDayCellEl && this.dragStickyAllDayCellEl !== targetEl) {
			removeCls(this.dragStickyAllDayCellEl, "allday-drop-target");
		}
		this.dragStickyAllDayTargetDate = targetDate;
		this.dragStickyAllDayCellEl = targetEl;
		if (targetEl) {
			addCls(targetEl, "allday-drop-target");
		}
	}

	private clearStickyAllDayDropTarget(): void {
		if (this.dragStickyAllDayCellEl) {
			removeCls(this.dragStickyAllDayCellEl, "allday-drop-target");
			this.dragStickyAllDayCellEl = null;
		}
		this.dragStickyAllDayTargetDate = null;
	}

	private async handleStickyAllDayDrop(event: EventApi, targetDate: string): Promise<void> {
		if (isAnyVirtual(getVirtualKind(event))) return;
		if (this.healIfOrphanEvent(event)) return;

		const filePath: unknown = event.extendedProps["filePath"];
		if (!filePath || typeof filePath !== "string") return;

		try {
			const newDateTime = buildStickyAllDayDropDates(targetDate, event.start, event.end, event.allDay);
			const oldDateTime: EventDateTime = {
				start: event.start ? toLocalISOString(event.start) : targetDate,
				end: event.end ? toLocalISOString(event.end) : undefined,
				allDay: event.allDay || false,
			};
			const command = new UpdateEventCommand(this.app, this.bundle, filePath, newDateTime, oldDateTime);
			await this.bundle.commandManager.executeCommand(command);
		} catch (error) {
			console.error("[CalendarView] Error handling sticky all-day drop:", error);
		}
	}

	private setupMouseTracking(container: HTMLElement): void {
		container.addEventListener("mousedown", () => (this.mouseDownTime = Date.now()));
	}

	// FullCalendar recycles its toolbar DOM on every `setOption("headerToolbar")`
	// call (see `stampToolbarTestIds`), so a listener bound to the title element
	// itself would be silently dropped — or double-bound on the next re-render.
	// Delegating from the stable container sidesteps the whole lifecycle.
	private setupToolbarTitleClick(container: HTMLElement): void {
		container.addEventListener("click", (event) => {
			const target = event.target;
			if (target instanceof HTMLElement && target.closest(".fc-toolbar-title")) {
				this.showGoToDateModal();
			}
		});
	}

	private setupTouchNavigation(container: HTMLElement): void {
		const detach = attachCalendarTouchNavigation({
			container,
			onPrev: () => this.calendar?.prev(),
			onNext: () => this.calendar?.next(),
			onOpenDay: (dateStr) => {
				if (!this.calendar || this.calendar.view.type === "timeGridDay") return;
				const date = parseDateInputValue(dateStr);
				if (date) this.navigateToDate(date, "timeGridDay");
			},
			isBlocked: () =>
				this.isEventInteractionActive() ||
				this.dragEdgeScrollListener !== null ||
				container.querySelector(".fc-event-dragging, .fc-event-resizing, .fc-highlight") !== null,
		});
		this.register(detach);
	}

	// ─── Navigation ──────────────────────────────────────────────

	navigateToDate(date: Date, viewType?: string): void {
		if (!this.calendar) return;

		if (viewType) {
			this.calendar.changeView(viewType, date);
		} else {
			this.calendar.gotoDate(date);
		}
	}

	goToToday(): void {
		if (!this.calendar) return;
		this.calendar.today();
	}

	showGoToDateModal(): void {
		if (!this.calendar) return;
		const anchor = new Date(this.calendar.getDate());
		void openGoToDateModal(this.app, anchor).then((date) => {
			// Passing no `viewType` keeps FullCalendar's active view — `gotoDate`
			// only moves the anchor, so Week stays Week, Month stays Month.
			if (date && formatDateInputValue(date) !== formatDateInputValue(anchor)) this.navigateToDate(date);
		});
	}

	navigateBack(): boolean {
		if (!this.calendar) return false;
		return this.navigationHistory.navigate("back", (e) => this.calendar?.changeView(e.viewType, e.date));
	}

	navigateForward(): boolean {
		if (!this.calendar) return false;
		return this.navigationHistory.navigate("forward", (e) => this.calendar?.changeView(e.viewType, e.date));
	}

	scrollToNow(): void {
		if (!this.calendar) return;

		const currentView = this.calendar.view.type;
		let targetElement: Element | null = null;

		if (currentView === "timeGridWeek" || currentView === "timeGridDay") {
			// For time grid views, find the now indicator line
			targetElement = this.container.querySelector(".fc-timegrid-now-indicator-line");
		} else if (currentView === "dayGridMonth" || currentView === "multiMonthYear") {
			// For month/year views, find today's cell
			targetElement = this.container.querySelector(".fc-day-today");
		}

		// Center the target element if found
		if (targetElement) {
			this.scrollElementToCenter(targetElement);
		}
	}

	private scrollElementToCenter(element: Element): void {
		// FullCalendar's timegrid nests its own `.fc-scroller` inside the outer
		// `.prisma-tab-content`. Scrolling only the outer container leaves the
		// now-indicator clipped inside FC's inner scroller. `scrollIntoView`
		// walks every scrollable ancestor and brings the element into view in
		// one call, which is what users expect from the "Now" button.
		(element as HTMLElement).scrollIntoView({ block: "center", inline: "nearest" });
	}

	private recordNavigationState(): void {
		if (!this.calendar) return;
		this.navigationHistory.push({ date: new Date(this.calendar.getDate()), viewType: this.calendar.view.type });
	}

	// ─── Prerequisite Selection ──────────────────────────────────

	enterPrerequisiteSelectionMode(targetFilePath: string): void {
		if (this.batchSelectionManager?.isInSelectionMode()) {
			this.toggleBatchSelection();
		}
		getFileByPathOrThrow(this.app, targetFilePath);
		this.prerequisiteSelectionManager?.enter(targetFilePath);
	}

	// ─── Batch Selection ─────────────────────────────────────────

	toggleBatchSelection(): void {
		if (this.prerequisiteSelectionManager?.isInSelectionMode()) {
			this.prerequisiteSelectionManager.exit();
		}
		const wasInSelectionMode = this.batchSelectionManager?.isInSelectionMode() ?? false;
		this.batchSelectionManager?.toggleSelectionMode();

		// Refresh events when exiting batch mode to restore skipped events button
		if (wasInSelectionMode) {
			this.scheduleRefreshEvents();
		}
	}

	selectAll(): void {
		this.batchSelectionManager?.selectAllVisibleEvents();
	}

	clearSelection(): void {
		this.batchSelectionManager?.clearSelection();
	}

	skipSelection(): void {
		void this.batchSelectionManager?.executeSkip();
	}

	markAsDoneSelection(): void {
		void this.batchSelectionManager?.executeMarkAsDone();
	}

	markAsNotDoneSelection(): void {
		void this.batchSelectionManager?.executeMarkAsNotDone();
	}

	duplicateSelection(): void {
		void this.batchSelectionManager?.executeDuplicate();
	}

	cloneSelection(weeks: number): void {
		void this.batchSelectionManager?.executeClone(weeks);
	}

	moveSelection(weeks: number): void {
		void this.batchSelectionManager?.executeMove(weeks);
	}

	deleteSelection(): void {
		this.batchSelectionManager?.executeDelete();
	}

	openSelection(): void {
		void this.batchSelectionManager?.executeOpenAll();
	}

	moveBySelection(): void {
		this.batchSelectionManager?.executeMoveBy();
	}

	async openCategoryAssignModal(): Promise<void> {
		if (!this.batchSelectionManager) return;

		const categories = this.bundle.categoryTracker.getCategoriesWithColors();
		const settings = this.bundle.settingsStore.currentSettings;
		const selectedEvents = this.batchSelectionManager.getSelectedEvents();
		const commonCategories = getCommonCategories(this.app, selectedEvents, settings.categoryProp);

		const selectedCategories = await openCategoryAssignModal(
			this.app,
			categories,
			settings.defaultNodeColor,
			commonCategories
		);
		if (selectedCategories) {
			this.batchSelectionManager.executeAssignCategories(selectedCategories);
		}
	}

	async openBatchFrontmatterModal(): Promise<void> {
		if (!this.batchSelectionManager) return;

		const settings = this.bundle.settingsStore.currentSettings;
		const selectedEvents = this.batchSelectionManager.getSelectedEvents();

		const propertyUpdates = await openBatchFrontmatterModal(this.app, settings, selectedEvents);
		if (propertyUpdates) {
			this.batchSelectionManager.executeUpdateFrontmatter(propertyUpdates);
		}
	}

	// ─── Modals ──────────────────────────────────────────────────

	showSkippedEventsModal(): void {
		if (!this.calendar) return;
		const { view } = this.calendar;
		const start = toLocalISOString(view.activeStart);
		const end = toLocalISOString(view.activeEnd);
		const skippedEvents = this.bundle.eventStore.getSkippedEvents({ start, end });
		openSkippedEventsModal(this.app, this.bundle, skippedEvents);
	}

	showSelectedEventsModal(): void {
		if (!this.batchSelectionManager) return;
		const selected = this.batchSelectionManager.getSelectedEvents();
		openSelectedEventsModal(this.app, this.bundle, selected, (eventId: string) =>
			this.batchSelectionManager?.unselectEvent(eventId)
		);
	}

	showDailyStatsModal(date?: Date): void {
		const currentDate = date || this.calendar?.getDate() || new Date();
		showStatsModal(this.app, this.bundle, "daily", currentDate);
	}

	showWeeklyStatsModal(date?: Date): void {
		const currentDate = date || this.calendar?.getDate() || new Date();
		showStatsModal(this.app, this.bundle, "weekly", currentDate);
	}

	showMonthlyStatsModal(date?: Date): void {
		const currentDate = date || this.calendar?.getDate() || new Date();
		showStatsModal(this.app, this.bundle, "monthly", currentDate);
	}

	showAllTimeStatsModal(): void {
		showStatsModal(this.app, this.bundle, "alltime");
	}

	showIntervalEventsModal(): void {
		if (!this.calendar?.view) return;

		const view = this.calendar.view;
		const viewType = view.type;

		const adjustedStart = new Date(view.currentStart);
		adjustedStart.setMinutes(adjustedStart.getMinutes() - 1);
		const startDate = stripZ(toLocalISOString(adjustedStart));

		const adjustedEnd = new Date(view.currentEnd);
		adjustedEnd.setMinutes(adjustedEnd.getMinutes() - 1);
		const endDate = stripZ(toLocalISOString(adjustedEnd));

		const settings = this.bundle.settingsStore.currentSettings;
		const intervalLabel = this.formatIntervalLabel(viewType, view.currentStart, view.currentEnd, settings.locale);
		showIntervalEventsModal(this.app, intervalLabel, startDate, endDate, settings);
	}

	// ─── Highlighting ─────────────────────────────────────────────

	highlightEventById(eventId: string, durationMs = EVENT_HIGHLIGHT_DURATION_MS): void {
		const event = this.calendar?.getEventById(eventId);
		if (!event) return;
		const token = {};
		event.setExtendedProp(TILE_HIGHLIGHT_PROP, token);
		window.setTimeout(() => {
			const current = this.calendar?.getEventById(eventId);
			// A second navigation owns its duration; an earlier timer cannot clear it.
			if (current?.extendedProps[TILE_HIGHLIGHT_PROP] === token) {
				current.setExtendedProp(TILE_HIGHLIGHT_PROP, null);
			}
		}, durationMs);
	}

	highlightEventByPath(filePath: string, durationMs = EVENT_HIGHLIGHT_DURATION_MS): void {
		if (!this.calendar) return;
		const matchingIds = this.calendar
			.getEvents()
			.filter((event) => event.extendedProps["filePath"] === filePath)
			.map((event) => event.id);

		for (const id of matchingIds) {
			this.highlightEventById(id, durationMs);
		}
	}

	public toggleConnections(): void {
		if (
			!this.bundle.plugin.licenseManager.requirePro(
				PRO_FEATURES.PREREQUISITE_CONNECTIONS,
				getProGateUrls("PREREQUISITE_CONNECTIONS")
			)
		)
			return;
		this.showConnections = !this.showConnections;
		if (this.showConnections) {
			this.renderConnections();
			this.showConnectionBanner();
		} else {
			this.hideConnections();
		}
	}

	private hideConnections(): void {
		this.showConnections = false;
		this.connectionRenderer?.clear();
		this.removeConnectionBanner();
	}

	private showConnectionBanner(): void {
		this.removeConnectionBanner();
		this.connectionBanner = createStickyBanner(this.container, this.app, "Prerequisite connections enabled", () =>
			this.hideConnections()
		);
	}

	private removeConnectionBanner(): void {
		this.connectionBanner?.destroy();
		this.connectionBanner = null;
	}

	private renderConnections(): void {
		if (!this.connectionRenderer) {
			this.connectionRenderer = new ConnectionRenderer(this.container, this.bundle.settingsStore);
		}
		const graph = buildDependencyGraph(
			this.bundle.eventStore.getAllEvents(),
			this.bundle.settingsStore.currentSettings,
			this.app
		);
		this.connectionRenderer.render(
			graph,
			this.bundle.eventStore.getAllEvents(),
			this.currentViewStart,
			this.currentViewEnd
		);
	}

	public highlightEventsWithoutCategories(): void {
		this.highlightCategoryEvents(() => {
			const filesWithCategories = this.bundle.categoryTracker.getAllFilesWithCategories();
			return this.findEventIdsByPredicate((filePath) => !filesWithCategories.has(filePath));
		});
	}

	public showCategorySelectModal(): void {
		void openCategorySelectModal(this.app, this.bundle.categoryTracker).then((category) => {
			if (category) this.highlightEventsWithCategory(category);
		});
	}

	public highlightEventsWithCategory(category: string): void {
		this.highlightCategoryEvents(() => {
			const events = this.bundle.categoryTracker.getEventsWithCategory(category);
			const filePaths = new Set(events.map((e) => e.ref.filePath));
			return this.findEventIdsByPredicate((filePath) => filePaths.has(filePath));
		});
	}

	private highlightCategoryEvents(getEventIds: () => Set<string>): void {
		if (!this.calendar) return;

		const highlightClass = cls("event-category-highlight");
		this.clearCategoryHighlight();

		const eventIds = getEventIds();

		for (const eventId of eventIds) {
			toggleEventHighlight(eventId, highlightClass, true, this.container);
		}

		this.highlightedCategoryEvents = eventIds;
		this.currentCategoryHighlightClass = highlightClass;

		this.categoryHighlightTimeout = window.setTimeout(
			() => this.clearCategoryHighlight(),
			CATEGORY_HIGHLIGHT_DURATION_MS
		);
	}

	private clearCategoryHighlight(): void {
		if (this.categoryHighlightTimeout !== null) {
			window.clearTimeout(this.categoryHighlightTimeout);
			this.categoryHighlightTimeout = null;
		}

		if (this.currentCategoryHighlightClass !== null) {
			for (const eventId of this.highlightedCategoryEvents) {
				toggleEventHighlight(eventId, this.currentCategoryHighlightClass, false, this.container);
			}
			this.highlightedCategoryEvents.clear();
			this.currentCategoryHighlightClass = null;
		}
	}

	private findEventIdsByPredicate(predicate: (filePath: string) => boolean): Set<string> {
		if (!this.calendar) return new Set();

		return new Set(
			this.calendar
				.getEvents()
				.filter((event) => !isAnyVirtual(getVirtualKind(event)))
				.filter((event) => {
					const filePath = getFilePath(event);
					return filePath && predicate(filePath);
				})
				.map((event) => event.id)
		);
	}

	private startUpcomingEventCheck(): void {
		// Clear any existing interval
		this.stopUpcomingEventCheck();

		const settings = this.bundle.settingsStore.currentSettings;
		if (!settings.highlightUpcomingEvent) return;

		// Initial check
		this.updateUpcomingEventHighlight();

		// Set up interval to check once per minute (60000ms)
		this.upcomingEventCheckInterval = window.setInterval(
			() => this.updateUpcomingEventHighlight(),
			UPCOMING_EVENT_CHECK_INTERVAL_MS
		);
	}

	private stopUpcomingEventCheck(): void {
		if (this.upcomingEventCheckInterval !== null) {
			window.clearInterval(this.upcomingEventCheckInterval);
			this.upcomingEventCheckInterval = null;
		}

		// Clear all highlighted upcoming events
		for (const eventId of this.currentUpcomingEventIds) {
			toggleEventHighlight(eventId, cls("event-upcoming"), false, this.container);
		}
		this.currentUpcomingEventIds.clear();
	}

	private updateUpcomingEventHighlight(): void {
		if (!this.calendar) return;

		const newUpcomingEventIds = this.findUpcomingEventIds();

		// Remove highlight from events that are no longer upcoming
		for (const oldId of this.currentUpcomingEventIds) {
			if (!newUpcomingEventIds.has(oldId)) {
				toggleEventHighlight(oldId, cls("event-upcoming"), false, this.container);
			}
		}

		// Always reapply highlight — DOM elements are recreated on FC re-renders
		for (const newId of newUpcomingEventIds) {
			toggleEventHighlight(newId, cls("event-upcoming"), true, this.container);
		}

		this.currentUpcomingEventIds = newUpcomingEventIds;
	}

	private findUpcomingEventIds(): Set<string> {
		const result = new Set<string>();

		if (!this.calendar) return result;

		const settings = this.bundle.settingsStore.currentSettings;
		if (!settings.highlightUpcomingEvent) return result;

		const { view } = this.calendar;

		const now = new Date();
		const viewStart = view.activeStart;
		const viewEnd = view.activeEnd;

		// Only highlight if "now" is within the current view's date range
		if (now < viewStart || now > viewEnd) {
			return result;
		}

		// Single pass through rendered events: find active events AND track nearest upcoming.
		// Replaces the original triple-filter-then-sort with one loop.
		let nearestUpcomingId: string | null = null;
		let nearestUpcomingStart = Infinity;

		const events = this.calendar.getEvents();
		for (const event of events) {
			if (!event.start || event.allDay || isAnyVirtual(getVirtualKind(event))) continue;

			const eventEnd = event.end || event.start;

			if (event.start <= now && now <= eventEnd) {
				// Active event — currently happening
				result.add(event.id);
			} else if (result.size === 0 && event.start > now) {
				// Track nearest future event (only matters if no active events found)
				const startTime = event.start.getTime();
				if (startTime < nearestUpcomingStart) {
					nearestUpcomingStart = startTime;
					nearestUpcomingId = event.id;
				}
			}
		}

		// If no active events, highlight the nearest upcoming one
		if (result.size === 0 && nearestUpcomingId) {
			result.add(nearestUpcomingId);
		}

		return result;
	}

	// ─── Keyboard & Focus ────────────────────────────────────────

	private setupKeyboardShortcuts(): void {
		this.hostEl.setAttribute("tabindex", "-1");

		const keydownHandler = (e: KeyboardEvent) => {
			if (!this.calendar) return;

			// Skip when the calendar tab is not visible (hidden by tab container)
			if (!this.container.offsetParent) return;

			// Only handle arrow keys without any modifiers
			if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;

			// Check if keyboard navigation is enabled
			const settings = this.bundle.settingsStore.currentSettings;
			if (!settings.enableKeyboardNavigation) return;

			// Don't navigate if any filter input is focused
			if (this.searchFilter?.isFocused() || this.expressionFilter?.isFocused()) return;

			if (e.key === "ArrowLeft") {
				e.preventDefault();
				this.calendar.prev();
			} else if (e.key === "ArrowRight") {
				e.preventDefault();
				this.calendar.next();
			}
		};

		this.hostEl.addEventListener("keydown", keydownHandler);

		this.hostEl.addEventListener("click", (e: MouseEvent) => {
			if (shouldCalendarTakeFocus(e.target)) this.hostEl.focus();
		});

		// A tap that only flashes the note editor's focus means something took focus back;
		// iOS can't be debugged on the device, so the log names the element and the caller.
		this.hostEl.addEventListener("focusout", (e: FocusEvent) => {
			const to = describeEditorFocusLoss(e.target, e.relatedTarget);
			if (to === null) return;
			const caller = new Error().stack?.split("\n").slice(1, 8).join(" | ");
			log.debug("focus", "Note editor lost focus", { to, caller });
		});

		// Register cleanup
		this.register(() => this.hostEl.removeEventListener("keydown", keydownHandler));
	}

	openFilterPresetSelector(): void {
		this.ensureMobileControlsExpanded();
		this.filterPresetSelector?.open();
	}

	focusSearch(): void {
		this.ensureMobileControlsExpanded();
		this.searchFilter?.focus();
	}

	focusExpressionFilter(): void {
		this.ensureMobileControlsExpanded();
		this.expressionFilter?.focus();
	}

	// ─── State ───────────────────────────────────────────────────

	private saveCurrentState(): void {
		if (!this.calendar || this.isRestoring) return;

		const currentZoomLevel = this.bundle.settingsStore.currentSettings.slotDurationMinutes;
		this.bundle.viewStateManager.saveState(this.calendar, currentZoomLevel);
	}

	// ─── Utilities & Query API ───────────────────────────────────

	async undo(): Promise<boolean> {
		return await this.bundle.undo();
	}

	async redo(): Promise<boolean> {
		return await this.bundle.redo();
	}

	getViewContext(): { viewType: string; currentStart: Date; currentEnd: Date } | null {
		if (!this.calendar?.view) return null;
		return {
			viewType: this.calendar.view.type,
			currentStart: this.calendar.view.currentStart,
			currentEnd: this.calendar.view.currentEnd,
		};
	}

	getBundle(): CalendarBundle {
		return this.bundle;
	}

	isInBatchSelectionMode(): boolean {
		return this.batchSelectionManager?.isInSelectionMode() ?? false;
	}

	private formatIntervalLabel(viewType: string, currentStart: Date, currentEnd: Date, locale: string): string {
		if (viewType.includes("Day")) {
			return new Date(currentStart).toLocaleDateString(locale, {
				weekday: "long",
				month: "short",
				day: "numeric",
				year: "numeric",
			});
		}
		if (viewType.includes("Week")) {
			const end = new Date(currentEnd);
			end.setDate(end.getDate() - 1);
			return `${formatLocaleMonthDay(new Date(currentStart), locale)} - ${formatLocaleMonthDay(end, locale, { withYear: true })}`;
		}
		if (viewType.includes("Month")) {
			return formatLocaleYearMonth(new Date(currentStart), locale);
		}
		return "Current View";
	}

	private isMobileView(): boolean {
		return shouldUseMobileLayout({
			isPlatformMobile: Platform.isMobile,
			width: window.innerWidth,
		});
	}
}
