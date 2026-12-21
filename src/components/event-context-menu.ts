import {
	calculateDuration,
	getObsidianLinkPath,
	intoDate,
	isObsidianLink,
	MacroCommand,
	parseIntoList,
	toLocalISOString,
	type Frontmatter,
} from "@real1ty/obsidian-plugins";
import {
	createCustomizableContextMenu,
	type ContextMenuState,
	type CustomizableContextMenuHandle,
	type CustomizableContextMenuItem,
	type PinnedContextMenuItem,
} from "@real1ty/obsidian-plugins-react";
import { Notice, type App } from "obsidian";

import { CSS_PREFIX, EVENT_HIGHLIGHT_DURATION_MS, GO_TO_SOURCE_HIGHLIGHT_DELAY_MS, MS_PER_DAY } from "../constants";
import { CONTEXT_MENU_BUTTON_LABELS, DEFAULT_CONTEXT_MENU_ITEMS } from "../context-menu-items";
import type { CalendarBundle } from "../core/calendar-bundle";
import {
	assignCategories,
	CloneEventCommand,
	DeleteEventCommand,
	fillTime,
	markAsDone,
	markAsUndone,
	moveEvent,
	MoveEventToCalendarCommand,
	toggleSkip,
	updateFrontmatter,
} from "../core/commands";
import { createIntegrationDeletionLifecycle } from "../core/integrations/deleted-event-tombstones";
import { MinimizedModalManager } from "../core/minimized-modal-manager";
import {
	openCategoryAssignModal,
	openDeleteRecurringEventsModal,
	openMoveByModal,
	openMoveToCalendarModal,
} from "../react/modals";
import { openEventSeriesModal } from "../react/modals/event-list";
import type { EventModalData } from "../react/modals/event/event-create-modal";
import { openEventEditModal } from "../react/modals/event/event-edit-modal";
import { toEventModalData } from "../react/modals/event/shared-modal-helpers";
import { isTimedEvent } from "../types";
import { isTimeUnitAllowedForAllDay, type CalendarEvent, type EventKind } from "../types/calendar";
import type { SingleCalendarConfig } from "../types/settings";
import { getEventKind, hasPhysicalRecurringSourceLink, isRecurringEventKind } from "../utils/events/classification";
import { isEventDone, parseCustomDoneProperty } from "../utils/events/frontmatter";
import { findAdjacentEvent } from "../utils/events/matching";
import { cleanupTitle, getEventName } from "../utils/events/naming";
import { getVirtualKind } from "../utils/frontmatter/extended-props";
import {
	emitHover,
	getCategoriesFromFilePath,
	getFileAndFrontmatter,
	getFileByPathOrThrow,
	openFileInNewWindow,
} from "../utils/obsidian";
import type { CalendarHost } from "./calendar-host";
import { showEventPreviewModal, type PreviewEventData } from "./modals";

interface CalendarEventInfo {
	title: string;
	start: string | Date | null;
	end?: string | Date | null;
	allDay?: boolean;
	extendedProps?: {
		filePath?: string | undefined;
		virtualKind?: string | undefined;
		virtualEventId?: string | undefined;
		frontmatterDisplayData?: Frontmatter | undefined;
	};
}

interface CommandMessages {
	success: string;
	error: string;
}

/** The configurable item each pinned mobile item stands in for — shown once, never twice. */
const PINNED_REPLACES: Record<string, string> = { pinnedOpen: "openFile", pinnedEdit: "editEvent" };

export function buildContextMenuHeading(
	event: Pick<CalendarEventInfo, "title" | "start" | "end" | "allDay">,
	settings: Pick<SingleCalendarConfig, "showDurationInContextMenuHeading">
): string | undefined {
	const name = cleanupTitle(event.title).trim();
	if (!name) return undefined;
	if (!settings.showDurationInContextMenuHeading || event.allDay) return name;
	const start = event.start ? intoDate(event.start) : null;
	const end = event.end ? intoDate(event.end) : null;
	if (!start || !end || end <= start) return name;
	return `${name} · ${calculateDuration(start, end)}`;
}

export class EventContextMenu {
	private app: App;
	private bundle: CalendarBundle;
	private calendarComponent: CalendarHost;
	private handle: CustomizableContextMenuHandle;
	private currentEvent: CalendarEventInfo | null = null;
	private currentTargetEl: HTMLElement | null = null;
	private currentContainerEl: HTMLElement | null = null;

	// ─── Lifecycle ────────────────────────────────────────────────

	constructor(app: App, bundle: CalendarBundle, calendarComponent: CalendarHost) {
		this.app = app;
		this.bundle = bundle;
		this.calendarComponent = calendarComponent;

		const settings = this.bundle.settingsStore.currentSettings;
		const currentState = this.resolveCurrentState(settings);
		const factoryDefault: ContextMenuState = { visibleItemIds: [...DEFAULT_CONTEXT_MENU_ITEMS] };

		this.handle = createCustomizableContextMenu({
			items: this.buildItemDefinitions(),
			cssPrefix: CSS_PREFIX,
			...(currentState ? { currentState } : {}),
			defaults: factoryDefault,
			editable: true,
			app,
			onStateChange: (state) => {
				void this.bundle.settingsStore.updateSettings((s) => ({
					...s,
					contextMenuState: state,
				}));
			},
		});

		// Eagerly persist migrated state so the legacy field is only read once
		if (!settings.contextMenuState && currentState) {
			void this.bundle.settingsStore.updateSettings((s) => ({
				...s,
				contextMenuState: currentState,
			}));
		}
	}

	// ─── Menu Display ─────────────────────────────────────────────

	/**
	 * `mobile`: the tap-opened menu is a sheet that covers the event and has no
	 * left-click to open the note, so it always names the event, and **Open** +
	 * **Edit event** are fixed at the top (their configurable twins are left out).
	 * See [[spec-mobile-event-tap-opens-a-pinned-open-and-hold-drags]] and
	 * [[spec-event-context-menu-heading-and-pinned-mobile-edit]].
	 */
	show(
		eOrPosition: MouseEvent | { x: number; y: number },
		info: { event: CalendarEventInfo },
		targetEl?: HTMLElement,
		containerEl?: HTMLElement,
		{ mobile = false }: { mobile?: boolean } = {}
	): void {
		const event = info.event;
		this.currentEvent = event;
		this.currentTargetEl = targetEl ?? null;
		this.currentContainerEl = containerEl ?? null;

		const kind = this.getEventKindForEvent(event);
		const isRecurring = this.isRecurringEvent(event);
		const isNormal = kind === "normal" || kind === "source" || kind === "physical";
		const isPhysical = kind === "physical";
		const filePath = event.extendedProps?.filePath;
		const isDone = this.isEventDone(event);
		const isDisabled = isRecurring ? this.isSourceEventDisabled(event) : false;

		const settings = this.bundle.settingsStore.currentSettings;
		const frontmatter = event.extendedProps?.frontmatterDisplayData;
		const hasCategories =
			!!settings.categoryProp && !!frontmatter && parseIntoList(frontmatter[settings.categoryProp]).length > 0;

		const titleOverrides: Record<string, string> = {};
		if (isDone) {
			titleOverrides["markDone"] = "Mark as undone";
		}
		if (isDisabled) {
			titleOverrides["toggleRecurring"] = "Enable recurring event";
		}
		if (MinimizedModalManager.isTrackingFile(filePath)) {
			titleOverrides["triggerStopwatch"] = "Stop stopwatch";
		}

		const pinned: PinnedContextMenuItem[] = [];
		if (mobile && isNormal && filePath) pinned.push(this.pinnedOpenItem(filePath));
		if (mobile && kind !== "virtual") pinned.push(this.pinnedEditItem());
		const pinnedIds = new Set(pinned.map((item) => PINNED_REPLACES[item.id]));

		const heading = mobile || settings.showContextMenuHeading ? buildContextMenuHeading(event, settings) : undefined;

		this.handle.show(eOrPosition, {
			pinned,
			titleOverrides,
			...(heading ? { heading } : {}),
			filter: (id) => {
				if (pinnedIds.has(id)) return false;
				switch (id) {
					case "preview":
						return isNormal && !!filePath && !!targetEl && !!containerEl;
					case "goToSource":
					case "editSourceEvent":
						return (isPhysical && hasPhysicalRecurringSourceLink(frontmatter, settings)) || kind === "virtual";
					case "editEvent":
						return kind !== "virtual";
					case "moveToCalendar":
						return isNormal && !!filePath && this.hasOtherCalendars();
					case "continueStopwatch":
						// Continuing needs a timed start to count from, and the tracked
						// event already offers Stop stopwatch in its place.
						return isNormal && !event.allDay && !MinimizedModalManager.isTrackingFile(filePath);
					case "triggerStopwatch":
					case "assignCategories":
					case "assignPrerequisites":
					case "duplicateEvent":
					case "duplicateRemainingWeekDays":
					case "moveBy":
					case "markDone":
					case "moveToNextWeek":
					case "cloneToNextWeek":
					case "moveToPreviousWeek":
					case "cloneToPreviousWeek":
					case "skipEvent":
						return isNormal;
					case "deleteEvent":
						return kind !== "virtual";
					case "fillStartTimeNow":
					case "fillEndTimeNow":
					case "fillStartTimePrevious":
					case "fillEndTimeNext":
						return isNormal && !event.allDay;
					case "openFile":
					case "openFileNewWindow":
						return isNormal && !!filePath;
					case "toggleRecurring":
					case "viewRecurringSeries":
						return isRecurring;
					case "viewCategorySeries":
						return hasCategories;
					case "makeVirtual":
						return isNormal;
					case "makeReal":
						return kind === "manual";
					case "makeUntracked":
						return isNormal && !!filePath;
					default:
						return true;
				}
			},
		});
	}

	hide(): void {
		this.handle.hide();
	}

	destroy(): void {
		this.handle.destroy();
	}

	private pinnedOpenItem(filePath: string): PinnedContextMenuItem {
		return {
			id: "pinnedOpen",
			label: "Open",
			icon: "file-text",
			onAction: () => void this.app.workspace.openLinkText(filePath, "", "tab"),
		};
	}

	private pinnedEditItem(): PinnedContextMenuItem {
		return {
			id: "pinnedEdit",
			label: CONTEXT_MENU_BUTTON_LABELS.editEvent,
			icon: "edit",
			onAction: () => this.openEditModal(this.requireCurrentEvent()),
		};
	}

	// ─── State Resolution ─────────────────────────────────────────

	private resolveCurrentState(settings: {
		contextMenuState?: ContextMenuState | undefined;
		contextMenuItems?: string[] | undefined;
	}): ContextMenuState | undefined {
		if (settings.contextMenuState) return settings.contextMenuState;

		// Backward compatibility: migrate legacy contextMenuItems to contextMenuState
		if (settings.contextMenuItems && settings.contextMenuItems.length > 0) {
			return { visibleItemIds: settings.contextMenuItems };
		}

		return undefined;
	}

	// ─── Item Definitions ─────────────────────────────────────────

	// The action closures below run only while a context menu is open, where
	// `currentEvent` is guaranteed set — assert that invariant in one place
	// instead of a non-null assertion at every call site.
	private requireCurrentEvent(): CalendarEventInfo {
		if (!this.currentEvent) {
			throw new Error("Context menu action invoked without a current event");
		}
		return this.currentEvent;
	}

	private buildItemDefinitions(): CustomizableContextMenuItem[] {
		return [
			{
				id: "enlarge",
				label: CONTEXT_MENU_BUTTON_LABELS.enlarge,
				icon: "maximize-2",
				section: "navigation",
				onAction: () => this.openEventPreview(this.requireCurrentEvent()),
			},
			{
				id: "preview",
				label: CONTEXT_MENU_BUTTON_LABELS.preview,
				icon: "eye",
				section: "navigation",
				onAction: () => {
					const filePath = this.requireCurrentEvent().extendedProps?.filePath;
					if (filePath && this.currentTargetEl && this.currentContainerEl) {
						this.showHoverPreview(this.currentTargetEl, this.currentContainerEl, filePath);
					}
				},
			},
			{
				id: "goToSource",
				label: CONTEXT_MENU_BUTTON_LABELS.goToSource,
				icon: "corner-up-left",
				section: "navigation",
				onAction: () => this.goToSourceEvent(this.requireCurrentEvent()),
			},
			{
				id: "editSourceEvent",
				label: CONTEXT_MENU_BUTTON_LABELS.editSourceEvent,
				icon: "pencil",
				section: "navigation",
				onAction: () => this.editSourceEvent(this.requireCurrentEvent()),
			},
			{
				id: "viewEventGroups",
				label: CONTEXT_MENU_BUTTON_LABELS.viewEventGroups,
				icon: "list",
				section: "navigation",
				onAction: () => this.showEventSeries(this.requireCurrentEvent()),
			},
			{
				id: "viewNameSeries",
				label: CONTEXT_MENU_BUTTON_LABELS.viewNameSeries,
				icon: "text",
				section: "navigation",
				onAction: () => this.showEventSeries(this.requireCurrentEvent(), "name"),
			},
			{
				id: "viewCategorySeries",
				label: CONTEXT_MENU_BUTTON_LABELS.viewCategorySeries,
				icon: "tag",
				section: "navigation",
				onAction: () => this.showEventSeries(this.requireCurrentEvent(), "category"),
			},
			{
				id: "viewRecurringSeries",
				label: CONTEXT_MENU_BUTTON_LABELS.viewRecurringSeries,
				icon: "repeat",
				section: "navigation",
				onAction: () => this.showEventSeries(this.requireCurrentEvent(), "recurring"),
			},
			{
				id: "editEvent",
				label: CONTEXT_MENU_BUTTON_LABELS.editEvent,
				icon: "edit",
				section: "edit",
				onAction: () => this.openEditModal(this.requireCurrentEvent()),
			},
			{
				id: "triggerStopwatch",
				label: CONTEXT_MENU_BUTTON_LABELS.triggerStopwatch,
				icon: "timer",
				section: "edit",
				onAction: () => void this.triggerStopwatch(this.requireCurrentEvent()),
			},
			{
				id: "continueStopwatch",
				label: CONTEXT_MENU_BUTTON_LABELS.continueStopwatch,
				icon: "play",
				section: "edit",
				onAction: () => void this.continueStopwatch(this.requireCurrentEvent()),
			},
			{
				id: "assignCategories",
				label: CONTEXT_MENU_BUTTON_LABELS.assignCategories,
				icon: "tag",
				section: "edit",
				onAction: () => void this.openAssignCategoriesModal(this.requireCurrentEvent()),
			},
			{
				id: "assignPrerequisites",
				label: CONTEXT_MENU_BUTTON_LABELS.assignPrerequisites,
				icon: "workflow",
				section: "edit",
				onAction: () => void this.startPrerequisiteSelection(this.requireCurrentEvent()),
			},
			{
				id: "duplicateEvent",
				label: CONTEXT_MENU_BUTTON_LABELS.duplicateEvent,
				icon: "copy",
				section: "edit",
				onAction: () => void this.duplicateEvent(this.requireCurrentEvent()),
			},
			{
				id: "duplicateRemainingWeekDays",
				label: CONTEXT_MENU_BUTTON_LABELS.duplicateRemainingWeekDays,
				icon: "calendar-plus",
				section: "edit",
				onAction: () => void this.duplicateRemainingWeekDays(this.requireCurrentEvent()),
			},
			{
				id: "moveBy",
				label: CONTEXT_MENU_BUTTON_LABELS.moveBy,
				icon: "move",
				section: "move",
				onAction: () => this.moveEventBy(this.requireCurrentEvent()),
			},
			{
				id: "moveToCalendar",
				label: CONTEXT_MENU_BUTTON_LABELS.moveToCalendar,
				icon: "folder-tree",
				section: "move",
				onAction: () => void this.moveEventToCalendar(this.requireCurrentEvent()),
			},
			{
				id: "markDone",
				label: CONTEXT_MENU_BUTTON_LABELS.markDone,
				icon: "check",
				section: "move",
				onAction: () => {
					const isDone = this.isEventDone(this.requireCurrentEvent());
					if (isDone) {
						void this.markEventAsUndone(this.requireCurrentEvent());
					} else {
						void this.markEventAsDone(this.requireCurrentEvent());
					}
				},
			},
			{
				id: "moveToNextWeek",
				label: CONTEXT_MENU_BUTTON_LABELS.moveToNextWeek,
				icon: "arrow-right",
				section: "move",
				onAction: () => void this.moveEventByWeeks(this.requireCurrentEvent(), 1),
			},
			{
				id: "cloneToNextWeek",
				label: CONTEXT_MENU_BUTTON_LABELS.cloneToNextWeek,
				icon: "copy-plus",
				section: "move",
				onAction: () => void this.cloneEventByWeeks(this.requireCurrentEvent(), 1),
			},
			{
				id: "moveToPreviousWeek",
				label: CONTEXT_MENU_BUTTON_LABELS.moveToPreviousWeek,
				icon: "arrow-left",
				section: "move",
				onAction: () => void this.moveEventByWeeks(this.requireCurrentEvent(), -1),
			},
			{
				id: "cloneToPreviousWeek",
				label: CONTEXT_MENU_BUTTON_LABELS.cloneToPreviousWeek,
				icon: "copy-minus",
				section: "move",
				onAction: () => void this.cloneEventByWeeks(this.requireCurrentEvent(), -1),
			},
			{
				id: "fillStartTimeNow",
				label: CONTEXT_MENU_BUTTON_LABELS.fillStartTimeNow,
				icon: "clock",
				section: "move",
				onAction: () => void this.fillStartTimeFromNow(this.requireCurrentEvent()),
			},
			{
				id: "fillEndTimeNow",
				label: CONTEXT_MENU_BUTTON_LABELS.fillEndTimeNow,
				icon: "clock",
				section: "move",
				onAction: () => void this.fillEndTimeFromNow(this.requireCurrentEvent()),
			},
			{
				id: "fillStartTimePrevious",
				label: CONTEXT_MENU_BUTTON_LABELS.fillStartTimePrevious,
				icon: "arrow-left",
				section: "move",
				onAction: () => void this.fillStartTimeFromPrevious(this.requireCurrentEvent()),
			},
			{
				id: "fillEndTimeNext",
				label: CONTEXT_MENU_BUTTON_LABELS.fillEndTimeNext,
				icon: "arrow-right",
				section: "move",
				onAction: () => void this.fillEndTimeFromNext(this.requireCurrentEvent()),
			},
			{
				id: "deleteEvent",
				label: CONTEXT_MENU_BUTTON_LABELS.deleteEvent,
				icon: "trash",
				section: "danger",
				onAction: () => void this.deleteEvent(this.requireCurrentEvent()),
			},
			{
				id: "skipEvent",
				label: CONTEXT_MENU_BUTTON_LABELS.skipEvent,
				icon: "eye-off",
				section: "danger",
				onAction: () => void this.toggleSkipEvent(this.requireCurrentEvent()),
			},
			{
				id: "openFile",
				label: CONTEXT_MENU_BUTTON_LABELS.openFile,
				icon: "file-text",
				section: "danger",
				onAction: () => {
					const filePath = this.requireCurrentEvent().extendedProps?.filePath;
					if (filePath) void this.app.workspace.openLinkText(filePath, "", false);
				},
			},
			{
				id: "openFileNewWindow",
				label: CONTEXT_MENU_BUTTON_LABELS.openFileNewWindow,
				icon: "external-link",
				section: "danger",
				onAction: () => {
					const filePath = this.requireCurrentEvent().extendedProps?.filePath;
					if (filePath) void openFileInNewWindow(this.app, filePath);
				},
			},
			{
				id: "toggleRecurring",
				label: CONTEXT_MENU_BUTTON_LABELS.toggleRecurring,
				icon: "eye-off",
				section: "recurring",
				onAction: () => void this.toggleRecurringEvent(this.requireCurrentEvent()),
			},
			{
				id: "makeVirtual",
				label: CONTEXT_MENU_BUTTON_LABELS.makeVirtual,
				icon: "cloud",
				section: "edit",
				onAction: () => void this.makeEventVirtual(this.requireCurrentEvent()),
			},
			{
				id: "makeReal",
				label: CONTEXT_MENU_BUTTON_LABELS.makeReal,
				icon: "file-plus",
				section: "edit",
				onAction: () => void this.makeEventReal(this.requireCurrentEvent()),
			},
			{
				id: "makeUntracked",
				label: CONTEXT_MENU_BUTTON_LABELS.makeUntracked,
				icon: "calendar-off",
				section: "edit",
				onAction: () => void this.makeEventUntracked(this.requireCurrentEvent()),
			},
		];
	}

	// ─── Event Classification ─────────────────────────────────────

	private getEventKindForEvent(event: CalendarEventInfo): EventKind {
		return getEventKind(event, this.bundle.settingsStore.currentSettings);
	}

	private isRecurringEvent(event: CalendarEventInfo): boolean {
		return isRecurringEventKind(this.getEventKindForEvent(event));
	}

	private getRRuleId(event: CalendarEventInfo): string | null {
		const settings = this.bundle.settingsStore.currentSettings;
		const frontmatter = event.extendedProps?.frontmatterDisplayData;
		const kind = this.getEventKindForEvent(event);

		const rruleIdFromProp = frontmatter?.[settings.rruleIdProp];
		if (rruleIdFromProp && typeof rruleIdFromProp === "string") {
			return rruleIdFromProp;
		}

		if (kind === "virtual") {
			const virtualRruleId = frontmatter?.["rruleId"];
			return typeof virtualRruleId === "string" ? virtualRruleId : null;
		}

		return null;
	}

	private getSourceFilePath(event: CalendarEventInfo): string | null {
		const kind = this.getEventKindForEvent(event);

		if (kind === "source" || kind === "virtual") return event.extendedProps?.filePath || null;

		if (kind === "physical") {
			const settings = this.bundle.settingsStore.currentSettings;
			const frontmatter = event.extendedProps?.frontmatterDisplayData;
			const sourceLink = frontmatter?.[settings.sourceProp];

			if (!sourceLink || typeof sourceLink !== "string" || !isObsidianLink(sourceLink)) return null;

			const linkPath = getObsidianLinkPath(sourceLink);
			const sourceFile = this.app.metadataCache.getFirstLinkpathDest(linkPath, event.extendedProps?.filePath || "");

			return sourceFile?.path || null;
		}

		return null;
	}

	private isSourceEventDisabled(event: CalendarEventInfo): boolean {
		const settings = this.bundle.settingsStore.currentSettings;
		const sourceFilePath = this.getSourceFilePath(event);
		if (!sourceFilePath) return false;

		const { frontmatter } = getFileAndFrontmatter(this.app, sourceFilePath);
		return frontmatter[settings.skipProp] === true;
	}

	private isEventDone(event: CalendarEventInfo): boolean {
		const settings = this.bundle.settingsStore.currentSettings;
		const filePath = event.extendedProps?.filePath;
		if (!filePath) return false;

		const virtualKind = getVirtualKind(event);
		if (virtualKind !== "none") return false;

		const customProp = parseCustomDoneProperty(settings.customDoneProperty);
		if (customProp) {
			try {
				const { frontmatter } = getFileAndFrontmatter(this.app, filePath);
				return frontmatter[customProp.key] === customProp.value;
			} catch {
				return false;
			}
		}

		return isEventDone(this.app, filePath, settings.statusProperty, settings.doneValue);
	}

	// ─── Navigation ───────────────────────────────────────────────

	private openEventPreview(event: CalendarEventInfo): void {
		const previewEvent: PreviewEventData = {
			title: event.title,
			start: intoDate(event.start),
			end: event.end ? intoDate(event.end) : undefined,
			allDay: event.allDay || false,
			extendedProps: event.extendedProps,
		};
		showEventPreviewModal(this.app, this.bundle, previewEvent);
	}

	private showHoverPreview(targetEl: HTMLElement, containerEl: HTMLElement, filePath: string): void {
		const rect = targetEl.getBoundingClientRect();
		const syntheticEvent = new MouseEvent("mouseover", {
			clientX: rect.left + rect.width / 2,
			clientY: rect.top + rect.height / 2,
			bubbles: true,
			cancelable: true,
			ctrlKey: true,
			view: window,
		});

		targetEl.dispatchEvent(syntheticEvent);
		emitHover(this.app, containerEl, targetEl, syntheticEvent, filePath, this.bundle.calendarId);
	}

	openEditModal(event: EventModalData): void {
		openEventEditModal(this.app, this.bundle, event);
	}

	private goToSourceEvent(event: CalendarEventInfo): void {
		this.withSourceEvent(event, (sourceEvent, sourceFilePath) => {
			const eventDate = new Date(sourceEvent.start);
			this.calendarComponent.navigateToDate(eventDate, "timeGridWeek");

			window.setTimeout(
				() => this.calendarComponent.highlightEventByPath(sourceFilePath, EVENT_HIGHLIGHT_DURATION_MS),
				GO_TO_SOURCE_HIGHLIGHT_DELAY_MS
			);

			new Notice("Navigated to source event");
		});
	}

	private editSourceEvent(event: CalendarEventInfo): void {
		this.withSourceEvent(event, (sourceEvent) => {
			this.openEditModal(toEventModalData(sourceEvent));
		});
	}

	private withSourceEvent(
		event: CalendarEventInfo,
		action: (sourceEvent: CalendarEvent, sourceFilePath: string) => void
	): void {
		const sourceFilePath = this.getSourceFilePath(event);

		if (!sourceFilePath) {
			new Notice("Source event not found");
			return;
		}

		const sourceEvent = this.bundle.eventStore.getEventByPath(sourceFilePath);
		if (!sourceEvent) {
			new Notice("Source event not found in calendar");
			return;
		}

		action(sourceEvent, sourceFilePath);
	}

	private showEventSeries(event: CalendarEventInfo, preferredTab?: "name" | "category" | "recurring"): void {
		const settings = this.bundle.settingsStore.currentSettings;
		const frontmatter = event.extendedProps?.frontmatterDisplayData;
		const filePath = event.extendedProps?.filePath ?? null;

		const nameKey =
			getEventName(settings.titleProp, frontmatter ?? {}, filePath, settings.calendarTitleProp)?.toLowerCase() ?? null;
		const rruleId = this.isRecurringEvent(event) ? this.getRRuleId(event) : null;
		const categoryValues =
			settings.categoryProp && frontmatter ? parseIntoList(frontmatter[settings.categoryProp]) : [];

		openEventSeriesModal(
			this.app,
			this.bundle,
			nameKey,
			rruleId,
			categoryValues.length > 0 ? categoryValues : null,
			preferredTab ?? null
		);
	}

	// ─── Event Actions ────────────────────────────────────────────

	async markEventAsDone(event: CalendarEventInfo): Promise<void> {
		await this.toggleDoneState(event, true);
	}

	async markEventAsUndone(event: CalendarEventInfo): Promise<void> {
		await this.toggleDoneState(event, false);
	}

	private async toggleDoneState(event: CalendarEventInfo, done: boolean): Promise<void> {
		const label = done ? "done" : "undone";
		const command = done ? markAsDone : markAsUndone;
		await this.withFilePath(event, `mark event as ${label}`, async (filePath) => {
			await this.runCommand(() => command(this.bundle, filePath), {
				success: `Event marked as ${label}`,
				error: `Failed to mark event as ${label}`,
			});
		});
	}

	async duplicateEvent(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "duplicate event", async (filePath) => {
			await this.runCommand(() => new CloneEventCommand(this.app, this.bundle, filePath), {
				success: "Event duplicated",
				error: "Failed to duplicate event",
			});
		});
	}

	async duplicateRemainingWeekDays(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "duplicate remaining week days", async (filePath) => {
			const startDate = event.start ? new Date(event.start) : null;
			if (!startDate) {
				new Notice("Cannot duplicate: event has no start date");
				return;
			}

			// JS getDay(): 0=Sun, 1=Mon, ..., 6=Sat — Sunday has 0 remaining days
			const dayOfWeek = startDate.getDay();
			const remainingDays = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;

			if (remainingDays === 0) {
				new Notice("No remaining days in the week to duplicate to");
				return;
			}

			const cloneCommands = Array.from({ length: remainingDays }, (_, i) => {
				const offsetMs = (i + 1) * MS_PER_DAY;
				return new CloneEventCommand(this.app, this.bundle, filePath, offsetMs, offsetMs);
			});

			const macro = new MacroCommand(cloneCommands);
			await this.runCommand(() => macro, {
				success: `Event duplicated to ${remainingDays} remaining day${remainingDays > 1 ? "s" : ""} of the week`,
				error: "Failed to duplicate event to remaining week days",
			});
		});
	}

	private hasOtherCalendars(): boolean {
		return this.bundle.plugin.calendarBundles.some((b) => b.calendarId !== this.bundle.calendarId);
	}

	async moveEventToCalendar(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "move event", async (filePath) => {
			const targetId = await openMoveToCalendarModal(
				this.app,
				this.bundle.calendarId,
				this.bundle.plugin.calendarBundles
			);
			if (!targetId) return;

			const target = this.bundle.plugin.getBundleById(targetId);
			if (!target) {
				new Notice("Destination planning system not found");
				return;
			}

			await this.runCommand(
				() =>
					new MoveEventToCalendarCommand(
						this.app,
						{ settings: this.bundle.settingsStore.currentSettings, repository: this.bundle.fileRepository },
						{ settings: target.settingsStore.currentSettings, repository: target.fileRepository },
						filePath
					),
				{
					success: `Event moved to ${target.settingsStore.currentSettings.name}`,
					error: "Failed to move event to planning system",
				}
			);
		});
	}

	moveEventBy(event: CalendarEventInfo): void {
		const isAllDay = event.allDay || false;

		void this.withFilePath(event, "move event", async (filePath) => {
			const result = await openMoveByModal(this.app);
			if (!result) return;

			if (isAllDay && !isTimeUnitAllowedForAllDay(result.unit)) {
				console.warn(
					`[ContextMenu] Skipping MoveBy operation: Time unit "${result.unit}" is not allowed for all-day events. Only days, weeks, months, and years are supported.`
				);
				new Notice(`Cannot move all-day event by ${result.unit}. Please use days, weeks, months, or years.`, 5000);
				return;
			}

			const offset = { [result.unit]: result.value };
			await this.runCommand(() => moveEvent(this.bundle, filePath, offset, offset), {
				success: `Event moved by ${result.value} ${result.unit}`,
				error: "Failed to move event",
			});
		});
	}

	async moveEventByWeeks(event: CalendarEventInfo, weeks: number): Promise<void> {
		await this.eventByWeeks(event, weeks, "move");
	}

	async cloneEventByWeeks(event: CalendarEventInfo, weeks: number): Promise<void> {
		await this.eventByWeeks(event, weeks, "clone");
	}

	private async eventByWeeks(event: CalendarEventInfo, weeks: number, mode: "move" | "clone"): Promise<void> {
		const direction = weeks > 0 ? "next" : "previous";
		await this.withFilePath(event, `${mode} event`, async (filePath) => {
			const offset = { weeks };
			const command =
				mode === "move"
					? () => moveEvent(this.bundle, filePath, offset, offset)
					: () => new CloneEventCommand(this.app, this.bundle, filePath, offset, offset);
			await this.runCommand(command, {
				success: `Event ${mode === "move" ? "moved" : "cloned"} to ${direction} week`,
				error: `Failed to ${mode} event`,
			});
		});
	}

	async deleteEvent(event: CalendarEventInfo): Promise<void> {
		const kind = this.getEventKindForEvent(event);

		if (kind === "manual") {
			const virtualEventId = event.extendedProps?.virtualEventId;
			if (virtualEventId) {
				await this.bundle.deleteVirtualEvent(virtualEventId);
			}
			return;
		}

		await this.withFilePath(event, "delete event", async (filePath) => {
			const isSourceRecurring = kind === "source";
			const rruleId = isSourceRecurring ? this.getRRuleId(event) : null;

			await this.handlePhysicalInstancesIfNeeded(rruleId, async () => {
				await this.runCommand(
					() =>
						new DeleteEventCommand(
							this.bundle.fileRepository,
							filePath,
							createIntegrationDeletionLifecycle(this.bundle)
						),
					{
						success: "Event deleted successfully",
						error: "Failed to delete event",
					}
				);
			});
		});
	}

	async toggleRecurringEvent(event: CalendarEventInfo): Promise<void> {
		await this.withSourceFilePath(event, "toggle recurring event", async (sourceFilePath) => {
			const isCurrentlyDisabled = this.isSourceEventDisabled(event);
			const willBeDisabled = !isCurrentlyDisabled;
			const rruleId = willBeDisabled ? this.getRRuleId(event) : null;

			await this.handlePhysicalInstancesIfNeeded(rruleId, async () => {
				await this.runCommand(() => toggleSkip(this.bundle, sourceFilePath), {
					success: "Recurring event toggled",
					error: "Failed to toggle recurring event",
				});
			});
		});
	}

	private async handlePhysicalInstancesIfNeeded(
		rruleId: string | null,
		onComplete: () => void | Promise<void>
	): Promise<void> {
		if (!rruleId) {
			await onComplete();
			return;
		}

		const physicalInstances = this.bundle.recurringEventManager.getPhysicalInstancesByRRuleId(rruleId);
		if (physicalInstances.length > 0) {
			const confirmed = await openDeleteRecurringEventsModal(this.app);
			if (confirmed) {
				await this.bundle.recurringEventManager.deleteAllPhysicalInstances(rruleId);
			}
			await onComplete();
		} else {
			await onComplete();
		}
	}

	async toggleSkipEvent(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "toggle skip event", async (filePath) => {
			await this.runCommand(() => toggleSkip(this.bundle, filePath), {
				success: "Event skip toggled",
				error: "Failed to toggle skip event",
			});
		});
	}

	private async triggerStopwatch(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "trigger stopwatch", (filePath) => {
			if (MinimizedModalManager.isTrackingFile(filePath)) {
				MinimizedModalManager.stopAndSaveCurrentEvent(this.app, this.bundle.plugin.calendarBundles);
				new Notice("Time tracker stopped");
				return;
			}
			MinimizedModalManager.startStopwatchSession(this.app, this.bundle, event);
		});
	}

	private async continueStopwatch(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "continue stopwatch", () => {
			MinimizedModalManager.continueStopwatchSession(this.app, this.bundle, event);
		});
	}

	private async openAssignCategoriesModal(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "assign categories", async (filePath) => {
			getFileByPathOrThrow(this.app, filePath);

			const settings = this.bundle.settingsStore.currentSettings;
			const currentCategories = getCategoriesFromFilePath(this.app, filePath, settings.categoryProp);
			const categories = this.bundle.categoryTracker.getCategoriesWithColors();

			const selected = await openCategoryAssignModal(
				this.app,
				categories,
				settings.defaultNodeColor,
				currentCategories
			);
			if (selected) {
				await this.runCommand(() => assignCategories(this.bundle, filePath, selected), {
					success: "Categories updated",
					error: "Failed to assign categories",
				});
			}
		});
	}

	private async startPrerequisiteSelection(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "assign prerequisites", (filePath) => {
			getFileByPathOrThrow(this.app, filePath);
			this.calendarComponent.enterPrerequisiteSelectionMode(filePath);
		});
	}

	// ─── Fill Time Actions ────────────────────────────────────────

	async fillEndTimeFromNext(event: CalendarEventInfo): Promise<void> {
		const settings = this.bundle.settingsStore.currentSettings;
		await this.fillTimeFromAdjacent(event, {
			direction: "next",
			propertyName: settings.endDateProp,
			getTimeValue: (adj) => adj.start,
			successMessage: "End time filled from next event",
			errorMessage: "Failed to fill end time",
		});
	}

	async fillStartTimeFromPrevious(event: CalendarEventInfo): Promise<void> {
		const settings = this.bundle.settingsStore.currentSettings;
		await this.fillTimeFromAdjacent(event, {
			direction: "previous",
			propertyName: settings.startDateProp,
			getTimeValue: (adj) => (isTimedEvent(adj) ? adj.end : undefined),
			successMessage: "Start time filled from previous event",
			errorMessage: "Failed to fill start time",
		});
	}

	async fillStartTimeFromNow(event: CalendarEventInfo): Promise<void> {
		await this.fillTimeFromNow(event, "start");
	}

	async fillEndTimeFromNow(event: CalendarEventInfo): Promise<void> {
		await this.fillTimeFromNow(event, "end");
	}

	private async fillTimeFromNow(event: CalendarEventInfo, field: "start" | "end"): Promise<void> {
		const settings = this.bundle.settingsStore.currentSettings;
		const propName = field === "start" ? settings.startDateProp : settings.endDateProp;
		await this.withFilePath(event, `fill ${field} time`, async (filePath) => {
			const now = toLocalISOString(new Date());
			await this.runCommand(() => fillTime(this.bundle, filePath, propName, now), {
				success: `${field === "start" ? "Start" : "End"} time filled from current time`,
				error: `Failed to fill ${field} time`,
			});
		});
	}

	private async fillTimeFromAdjacent(
		event: CalendarEventInfo,
		config: {
			direction: "next" | "previous";
			propertyName: string;
			getTimeValue: (adj: CalendarEvent) => string | undefined;
			successMessage: string;
			errorMessage: string;
		}
	): Promise<void> {
		await this.withFilePath(event, "fill time", async (filePath) => {
			const originalEvent = this.bundle.eventStore.getEventByPath(filePath);
			const currentStartISO = originalEvent?.start ?? null;

			const adjacentEvent = findAdjacentEvent(
				this.bundle.eventStore,
				currentStartISO,
				event.extendedProps?.filePath,
				config.direction
			);

			if (!adjacentEvent) {
				new Notice(`No ${config.direction} event found`);
				return;
			}

			const timeValue = config.getTimeValue(adjacentEvent);
			if (!timeValue) {
				new Notice(
					`${config.direction === "previous" ? "Previous" : "Next"} event has no ${config.direction === "previous" ? "end" : "start"} time`
				);
				return;
			}

			await this.runCommand(() => fillTime(this.bundle, filePath, config.propertyName, timeValue), {
				success: config.successMessage,
				error: config.errorMessage,
			});
		});
	}

	// ─── Command Helpers ──────────────────────────────────────────

	private async runCommand(createCommand: () => unknown, messages: CommandMessages): Promise<void> {
		try {
			const command = createCommand();
			const entry = await this.bundle.commandManager.executeCommand(
				command as Parameters<typeof this.bundle.commandManager.executeCommand>[0]
			);
			// No Open here: across these actions the note may be gone (delete),
			// duplicated (clone) or a different instance — only the history row is
			// unambiguous.
			this.bundle.operationNotices({ message: messages.success, entry });
		} catch (error) {
			console.error(messages.error, error);
			new Notice(messages.error);
		}
	}

	private async withFilePath(
		event: CalendarEventInfo,
		operation: string,
		fn: (filePath: string) => void | Promise<void>
	): Promise<void> {
		const filePath = event.extendedProps?.filePath;
		if (!filePath) {
			new Notice(`Failed to ${operation}: No file path found`);
			return;
		}
		await fn(filePath);
	}

	private async withSourceFilePath(
		event: CalendarEventInfo,
		operation: string,
		fn: (sourceFilePath: string) => void | Promise<void>
	): Promise<void> {
		const sourceFilePath = this.getSourceFilePath(event);
		if (!sourceFilePath) {
			new Notice(`Failed to ${operation}: source event not found`);
			return;
		}
		await fn(sourceFilePath);
	}

	// ─── Virtual Event Conversion ────────────────────────────────

	private async makeEventVirtual(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "make virtual", async (filePath) => {
			await this.bundle.convertToVirtual(filePath);
		});
	}

	private async makeEventUntracked(event: CalendarEventInfo): Promise<void> {
		await this.withFilePath(event, "make event untracked", async (filePath) => {
			const settings = this.bundle.settingsStore.currentSettings;
			const propertyUpdates = new Map<string, string | null>([
				[settings.startDateProp, null],
				[settings.endDateProp, null],
				[settings.startDayProp, null],
				[settings.allDayProp, null],
			]);
			await this.runCommand(() => updateFrontmatter(this.bundle, filePath, propertyUpdates), {
				success: "Event moved to untracked",
				error: "Failed to move event to untracked",
			});
		});
	}

	private async makeEventReal(event: CalendarEventInfo): Promise<void> {
		const virtualEventId = event.extendedProps?.virtualEventId;
		if (!virtualEventId) {
			new Notice("Failed to make real: no virtual event ID found");
			return;
		}

		await this.bundle.convertToReal(virtualEventId);
	}
}
