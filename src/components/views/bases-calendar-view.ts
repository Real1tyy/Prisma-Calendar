import { Calendar, type CalendarOptions } from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import timeGridPlugin from "@fullcalendar/timegrid";
import { ColorEvaluator, IconEvaluator, MS_PER_DAY } from "@real1ty/obsidian-plugins";
import { BasesView, Notice, type BasesQueryResult, type QueryController } from "obsidian";
import { distinctUntilChanged, skip, type Subscription } from "rxjs";

import { cls } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { PRO_FEATURES } from "../../core/license";
import type CustomCalendarPlugin from "../../main";
import { openBatchFrontmatterModal, openCategoryAssignModal } from "../../react/modals";
import type { CalendarEventData, ExtendedButtonInput, FCPrismaEventInput } from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import { getCalendarRenderingKey } from "../../utils/calendar/settings";
import { isBatchSelectable, isFileBackedEvent } from "../../utils/events/classification";
import { getCommonCategories } from "../../utils/events/frontmatter";
import { invalidatePropertyExtractionCache } from "../../utils/filters/expressions";
import { BASES_CALENDAR_ID_ATTR } from "../../utils/untracked-sidebar";
import { BatchSelectionManager } from "../batch-selection-manager";
import type { CalendarHost } from "../calendar-host";
import { EventContextMenu } from "../event-context-menu";
import { clearProUpgradeBanner, renderProUpgradeBanner } from "../settings/pro-upgrade-banner";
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
	type DragGuards,
	type SharedCalendarDeps,
	type UntrackedCalendarDragBridge,
} from "./shared-calendar-options";

export const BASES_CALENDAR_VIEW_ID = "prisma-calendar";

const DEFAULT_VIEW = "dayGridMonth";

// Obsidian skips onDataUpdated() when switching back to a view if data hasn't changed.
// Cache the last query result so new instances can render immediately.
let cachedQueryData: BasesQueryResult | null = null;

function eventOverlapsRange(event: FCPrismaEventInput, rangeStart: Date, rangeEnd: Date): boolean {
	const startMs = new Date(event.start as string).getTime();
	if (isNaN(startMs)) return false;

	const endMs = event.end ? new Date(event.end as string).getTime() : startMs + MS_PER_DAY;
	return startMs < rangeEnd.getTime() && endMs > rangeStart.getTime();
}

class PrismaBasesView extends BasesView {
	readonly type = BASES_CALENDAR_VIEW_ID;

	private calendar: Calendar | null = null;
	private dragGuards: DragGuards | null = null;
	private calendarContainerEl: HTMLElement | null = null;
	private colorEvaluator: ColorEvaluator<SingleCalendarConfig> | null = null;
	private iconEvaluator: IconEvaluator<SingleCalendarConfig> | null = null;
	private previousRenderingKey: string | null = null;
	private eventContextMenu: EventContextMenu | null = null;
	private batchSelectionManager: BatchSelectionManager | null = null;
	private untrackedDragBridge: UntrackedCalendarDragBridge | null = null;
	private calendarIconCache = new Map<string, string | undefined>();
	private cachedPrismaEvents: FCPrismaEventInput[] = [];
	private cachedNow = new Date();
	private cachedTodayStart = new Date(
		this.cachedNow.getFullYear(),
		this.cachedNow.getMonth(),
		this.cachedNow.getDate()
	);
	private mouseDownTime = 0;
	private isHandlingSelection = false;
	private hasNavigatedInitially = false;
	private currentViewType: string | null = null;
	private currentBundleId: string | null = null;
	private isProSub: Subscription | null = null;

	constructor(
		controller: QueryController,
		private readonly containerEl: HTMLElement,
		private readonly plugin: CustomCalendarPlugin
	) {
		super(controller);
	}

	override onload(): void {
		// Obsidian skips onDataUpdated() on view-switch when data hasn't changed.
		// this.data may not be assigned until after the first animation frame.
		const tryRender = (): void => {
			if (this.calendar) return;

			// Obsidian's types claim this.data is always set, but in practice it may be
			// undefined on view-switch before the first animation frame. Narrow defensively.
			if (!this.queryData && cachedQueryData) {
				this.data = cachedQueryData;
			}

			if (this.queryData) {
				this.onDataUpdated();
			}
		};

		window.requestAnimationFrame(() => tryRender());
		window.requestAnimationFrame(() => window.requestAnimationFrame(() => tryRender()));
		window.setTimeout(() => tryRender(), 100);

		this.isProSub = this.plugin.licenseManager.isPro$
			.pipe(skip(1), distinctUntilChanged())
			.subscribe(() => this.onDataUpdated());
	}

	override onunload(): void {
		this.isProSub?.unsubscribe();
		this.isProSub = null;
		this.destroyCalendar();
	}

	private destroyCalendar(): void {
		// The container outlives the calendar until Obsidian removes it, so drop the
		// marker first: the untracked tab's rule must stop matching right away.
		this.calendarContainerEl?.removeAttribute(BASES_CALENDAR_ID_ATTR);
		if (this.currentBundleId) this.plugin.getBundleById(this.currentBundleId)?.refreshUntrackedSidebar();
		this.untrackedDragBridge?.destroy();
		this.untrackedDragBridge = null;
		this.batchSelectionManager = null;
		this.dragGuards?.dispose();
		this.dragGuards = null;
		this.calendar?.destroy();
		this.calendar = null;
		this.colorEvaluator?.destroy();
		this.colorEvaluator = null;
		this.iconEvaluator?.destroy();
		this.iconEvaluator = null;
		this.previousRenderingKey = null;
		this.eventContextMenu = null;
		this.calendarContainerEl = null;
		this.cachedPrismaEvents = [];
		this.currentViewType = null;
		this.currentBundleId = null;
		this.hasNavigatedInitially = false;
	}

	// Obsidian types `data` as always-present, but in practice it can be undefined
	// mid view-switch before the first animation frame — expose the honest type so
	// the defensive guards below are real, not flagged as unnecessary.
	private get queryData(): BasesQueryResult | undefined {
		const data: unknown = this.data;
		return data as BasesQueryResult | undefined;
	}

	onDataUpdated(): void {
		clearProUpgradeBanner(this.containerEl);
		// Obsidian's types claim this.data is always set, but in practice it may be
		// undefined before the first animation frame. Narrow defensively.
		if (this.queryData) {
			cachedQueryData = this.data;
		}

		if (!this.plugin.licenseManager.isPro) {
			this.containerEl.empty();
			renderProUpgradeBanner(this, this.app, this.containerEl, {
				featureName: PRO_FEATURES.BASES_VIEW,
				description:
					"Query and display your events using Obsidian Bases, allowing you to embed your calendar right alonside your personal notes.",
				previewKey: "BASES_VIEW",
			});
			return;
		}

		const bundle = this.resolveBundle();
		if (!bundle) {
			this.containerEl.empty();
			this.containerEl.createDiv({
				cls: cls("bases-view-empty"),
				text: "No calendar configured. Select a calendar in the view options.",
			});
			return;
		}

		// Re-initialize if: bundle changed, calendar container detached/removed, or container emptied by Obsidian
		const calendarGone =
			this.calendar &&
			(!this.calendarContainerEl || !this.calendarContainerEl.isConnected || this.containerEl.childElementCount === 0);

		if (this.currentBundleId !== bundle.calendarId || calendarGone) {
			this.destroyCalendar();
		}

		if (!this.calendar) {
			this.initializeCalendar(bundle);
			this.currentBundleId = bundle.calendarId;
			bundle.refreshUntrackedSidebar();
		}

		if (!this.calendar || !this.colorEvaluator) return;

		// Switch view type if changed
		const desiredView = this.resolveView();
		if (this.currentViewType !== desiredView) {
			this.currentViewType = desiredView;
			this.calendar.changeView(desiredView);
		}

		// Build the full event list but only feed visible-range events to FullCalendar
		const colorEvaluator = this.colorEvaluator;
		this.cachedPrismaEvents = this.data.data
			.map((entry) => bundle.eventStore.getEventByPath(entry.file.path))
			.filter((e) => e !== null)
			.map((event) => mapEventToPrismaInput(event, bundle, colorEvaluator));

		this.calendar.refetchEvents();

		if (!this.hasNavigatedInitially) {
			this.hasNavigatedInitially = true;
			this.navigateToInitialDate();
		}

		if (this.cachedPrismaEvents.length === 0) {
			this.ensureEmptyMessage();
		} else {
			this.removeEmptyMessage();
		}
	}

	private resolveBundle(): CalendarBundle | null {
		const bundles = this.plugin.calendarBundles;
		if (bundles.length === 0) return null;

		const calendarId = this.config.get("calendarId");
		if (typeof calendarId === "string" && calendarId) {
			return this.plugin.getBundleById(calendarId) ?? bundles[0];
		}
		return bundles[0];
	}

	private navigateToInitialDate(): void {
		if (!this.calendar) return;

		const initialDate = this.config.get("initialDate");
		if (typeof initialDate === "string" && initialDate.trim()) {
			const parsed = new Date(initialDate.trim());
			if (!isNaN(parsed.getTime())) {
				this.calendar.gotoDate(parsed);
				return;
			}
		}

		this.calendar.today();
	}

	private initializeCalendar(bundle: CalendarBundle): void {
		this.containerEl.empty();

		this.calendarContainerEl = this.containerEl.createDiv({
			cls: cls("calendar-container"),
			attr: { [BASES_CALENDAR_ID_ATTR]: bundle.calendarId },
		});

		this.colorEvaluator = new ColorEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);
		this.iconEvaluator = new IconEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);
		this.previousRenderingKey = getCalendarRenderingKey(bundle.settingsStore.currentSettings);
		this.calendarIconCache = buildCalendarIconCache(bundle);

		const calendarHost: CalendarHost = {
			navigateToDate: (date) => this.calendar?.gotoDate(date),
			highlightEventByPath: () => {},
			enterPrerequisiteSelectionMode: () => {},
		};

		this.eventContextMenu = new EventContextMenu(this.app, bundle, calendarHost);

		const deps: SharedCalendarDeps = {
			app: this.app,
			bundle,
			container: this.calendarContainerEl,
			colorEvaluator: this.colorEvaluator,
			iconEvaluator: this.iconEvaluator,
			calendarHost,
			getCalendarIconCache: () => this.calendarIconCache,
		};

		const eventContentCallback = buildSharedEventContent(deps);
		const eventClassNamesCallback = buildSharedEventClassNames(deps, () => ({
			now: this.cachedNow,
			todayStart: this.cachedTodayStart,
		}));
		const eventDidMountCallback = buildSharedEventDidMount(
			deps,
			this.eventContextMenu,
			() => this.batchSelectionManager
		);

		const settings = bundle.settingsStore.currentSettings;
		const coreOptions = buildCoreCalendarOptions(settings, (id) => this.calendar?.getEventById(id) ?? null);
		const viewType = this.resolveView();
		this.currentViewType = viewType;

		this.untrackedDragBridge = attachSharedUntrackedCalendarDragBridge({
			container: this.calendarContainerEl,
			bundle,
		});

		const calendarOptions: CalendarOptions = {
			...coreOptions,
			plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
			initialView: viewType,
			headerToolbar: { left: "prev,next today", center: "title", right: "batchSelect" },
			customButtons: {
				batchSelect: {
					text: "Batch Select",
					click: () => this.toggleBatchSelection(bundle),
				},
			},
			events: (fetchInfo: { start: Date; end: Date }, successCallback: (events: FCPrismaEventInput[]) => void) => {
				const visible = this.cachedPrismaEvents.filter((ev) => eventOverlapsRange(ev, fetchInfo.start, fetchInfo.end));
				successCallback(visible);
			},
			editable: true,
			eventStartEditable: true,
			eventDurationEditable: true,
			eventResizableFromStart: true,
			selectable: true,
			selectMirror: true,
			unselectAuto: true,
			droppable: true,
			dropAccept: () => !bundle.untrackedDrag.rowOverSidebar,
			fixedMirrorParent: activeDocument.body,
			eventReceive: (info) => {
				info.revert();
			},
			eventAllow: (_dropInfo: unknown, draggedEvent: { extendedProps: Record<string, unknown> } | null) =>
				draggedEvent ? isFileBackedEvent(draggedEvent) : false,
			eventContent: eventContentCallback,
			eventClassNames: eventClassNamesCallback,
			eventDidMount: eventDidMountCallback,
			eventDragStart: (info) => this.untrackedDragBridge?.onEventDragStart(info.event, info.jsEvent.target),
			eventDragStop: () => this.untrackedDragBridge?.onEventDragStop(),
			drop: (info) => void handleSharedExternalUntrackedDrop(this.app, bundle, info, "BasesCalendarView"),
			eventClick: (info: { event: CalendarEventData & { id: string } }) => {
				if (this.batchSelectionManager?.isInSelectionMode()) {
					if (isBatchSelectable(info.event)) {
						this.batchSelectionManager.handleEventClick(info.event.id);
					}
				} else {
					handleSharedEventClick(this.app, bundle, info.event);
				}
			},
			eventDrop: (info: { event: CalendarEventData; oldEvent: CalendarEventData; revert: () => void }) =>
				void handleSharedEventUpdate(
					this.app,
					bundle,
					extractSharedEventUpdateInfo(info),
					"Error updating event dates:",
					"BasesCalendarView"
				),
			eventResize: (info: { event: CalendarEventData; oldEvent: CalendarEventData; revert: () => void }) =>
				void handleSharedEventUpdate(
					this.app,
					bundle,
					extractSharedEventUpdateInfo(info),
					"Error updating event duration:",
					"BasesCalendarView"
				),
			dateClick: (info: { date: Date; allDay: boolean }) => {
				if (!this.isHandlingSelection && this.calendar) handleSharedDateClick(this.app, bundle, this.calendar, info);
				window.setTimeout(() => {
					this.isHandlingSelection = false;
				}, SELECTION_GUARD_DELAY_MS);
			},
			select: (info: { start: Date; end: Date; allDay: boolean }) => {
				if (Date.now() - this.mouseDownTime < CLICK_THRESHOLD_MS) {
					this.calendar?.unselect();
				} else {
					this.isHandlingSelection = true;
					if (this.calendar) handleSharedDateSelection(this.app, bundle, this.calendar, info);
				}
			},
			eventsSet: () => this.batchSelectionManager?.refreshSelectionStyling(),
			datesSet: () => {
				this.cachedNow = new Date();
				this.cachedTodayStart = new Date(
					this.cachedNow.getFullYear(),
					this.cachedNow.getMonth(),
					this.cachedNow.getDate()
				);
			},
			height: "auto",
		};

		this.calendar = new Calendar(this.calendarContainerEl, calendarOptions);
		this.dragGuards = installDragGuards(this.calendar, this.calendarContainerEl);
		this.calendar.render();

		this.batchSelectionManager = new BatchSelectionManager(this.app, this.calendar, bundle);
		this.batchSelectionManager.setOnSelectionChangeCallback(() => this.updateToolbar(bundle));

		this.calendarContainerEl.addEventListener("mousedown", () => (this.mouseDownTime = Date.now()));

		applyContainerStyles(this.calendarContainerEl, settings);

		const settingsSub = bundle.settingsStore.settings$.subscribe((s: SingleCalendarConfig) => {
			if (this.calendar) syncCalendarSettings(this.calendar, s);
			if (this.calendarContainerEl) applyContainerStyles(this.calendarContainerEl, s);
			const nextKey = getCalendarRenderingKey(s);
			if (nextKey !== this.previousRenderingKey) {
				this.previousRenderingKey = nextKey;
				invalidatePropertyExtractionCache();
				if (this.calendar && this.colorEvaluator && this.queryData) {
					const colorEvaluator = this.colorEvaluator;
					this.cachedPrismaEvents = this.queryData.data
						.map((entry) => bundle.eventStore.getEventByPath(entry.file.path))
						.filter((e) => e !== null)
						.map((event) => mapEventToPrismaInput(event, bundle, colorEvaluator));
					this.calendar.refetchEvents();
				}
			}
		});
		this.register(() => settingsSub.unsubscribe());

		const mainSettingsSub = bundle.settingsStore.mainSettingsStore.settings$.subscribe(
			() => (this.calendarIconCache = buildCalendarIconCache(bundle))
		);
		this.register(() => mainSettingsSub.unsubscribe());
	}

	// ─── Batch Selection Toolbar ─────────────────────────────────

	private toggleBatchSelection(bundle: CalendarBundle): void {
		const wasInSelectionMode = this.batchSelectionManager?.isInSelectionMode() ?? false;
		this.batchSelectionManager?.toggleSelectionMode();
		if (wasInSelectionMode) {
			this.updateToolbar(bundle);
		}
	}

	private updateToolbar(bundle: CalendarBundle): void {
		if (!this.calendar || !this.batchSelectionManager) return;

		const inSelectionMode = this.batchSelectionManager.isInSelectionMode();

		if (inSelectionMode) {
			const batchSettings = bundle.settingsStore.currentSettings;
			const rightButtons = ["batchCounter", ...batchSettings.batchActionButtons, "batchExit"];

			this.calendar.setOption("headerToolbar", {
				left: "prev,next today",
				center: "title",
				right: rightButtons.join(" "),
			});
			this.calendar.setOption("customButtons", this.buildBatchButtons(bundle));
		} else {
			this.calendar.setOption("headerToolbar", {
				left: "prev,next today",
				center: "title",
				right: "batchSelect",
			});
			this.calendar.setOption("customButtons", {
				batchSelect: {
					text: "Batch Select",
					click: () => this.toggleBatchSelection(bundle),
				},
			});
		}
	}

	private buildBatchButtons(bundle: CalendarBundle): Record<string, ExtendedButtonInput> {
		const bsm = this.batchSelectionManager;
		if (!bsm) return {};
		const clsBase = cls("batch-action-btn");

		return {
			batchCounter: {
				text: `${bsm.getSelectionCount()} selected`,
				click: () => {},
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
				click: () => void this.openCategoryAssignModal(bundle),
				className: `${clsBase} ${cls("categories-btn")}`,
			},
			batchFrontmatter: {
				text: "Frontmatter",
				click: () => void this.openBatchFrontmatterModal(bundle),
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
				click: () => this.toggleBatchSelection(bundle),
				className: `${clsBase} ${cls("exit-btn")}`,
			},
		};
	}

	private async openCategoryAssignModal(bundle: CalendarBundle): Promise<void> {
		if (!this.batchSelectionManager) return;

		const categories = bundle.categoryTracker.getCategoriesWithColors();
		const settings = bundle.settingsStore.currentSettings;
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

	private async openBatchFrontmatterModal(bundle: CalendarBundle): Promise<void> {
		if (!this.batchSelectionManager) return;

		const settings = bundle.settingsStore.currentSettings;
		const selectedEvents = this.batchSelectionManager.getSelectedEvents();

		const propertyUpdates = await openBatchFrontmatterModal(this.app, settings, selectedEvents);
		if (propertyUpdates) {
			this.batchSelectionManager.executeUpdateFrontmatter(propertyUpdates);
		}
	}

	// ─── Helpers ─────────────────────────────────────────────────

	private resolveView(): string {
		const view = this.config.get("view");
		if (typeof view === "string" && view) return view;
		return DEFAULT_VIEW;
	}

	private ensureEmptyMessage(): void {
		if (this.calendarContainerEl?.querySelector(`.${cls("bases-view-empty")}`)) return;
		new Notice(
			"Prisma Calendar: No events found for this query. Ensure the base's folder filter matches the calendar's directory.",
			6000
		);
		this.calendarContainerEl?.createDiv({
			cls: cls("bases-view-empty"),
			text: "No events found. Ensure the folder matches your calendar directory.",
		});
	}

	private removeEmptyMessage(): void {
		this.calendarContainerEl?.querySelector(`.${cls("bases-view-empty")}`)?.remove();
	}
}

export function registerPrismaBasesView(plugin: CustomCalendarPlugin): boolean {
	return plugin.registerBasesView(BASES_CALENDAR_VIEW_ID, {
		name: "Prisma Calendar",
		icon: "calendar",
		factory: (controller, containerEl) => {
			return new PrismaBasesView(controller, containerEl, plugin);
		},
		options: () => {
			const calendars = plugin.calendarBundles;
			const calendarOptions: Record<string, string> = {};
			for (const bundle of calendars) {
				calendarOptions[bundle.calendarId] = bundle.settingsStore.currentSettings.name;
			}

			return [
				{
					type: "dropdown" as const,
					displayName: "Calendar",
					key: "calendarId",
					default: calendars[0]?.calendarId ?? "",
					options: calendarOptions,
				},
				{
					type: "dropdown" as const,
					displayName: "View",
					key: "view",
					default: DEFAULT_VIEW,
					options: {
						dayGridMonth: "Month",
						timeGridWeek: "Week",
						timeGridDay: "Day",
					},
				},
				{
					type: "text" as const,
					displayName: "Initial Date",
					key: "initialDate",
					default: "",
				},
			];
		},
	});
}
