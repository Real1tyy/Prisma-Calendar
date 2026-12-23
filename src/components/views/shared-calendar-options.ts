import type { Calendar, CalendarApi, CalendarOptions, EventContentArg } from "@fullcalendar/core";
import allLocales from "@fullcalendar/core/locales-all";
import type { DropArg } from "@fullcalendar/interaction";
import {
	batchCommand,
	calculateDuration,
	calculateEndTime,
	formatDuration,
	toLocalISOString,
	type ColorEvaluator,
	type IconEvaluator,
} from "@real1ty/obsidian-plugins";
import { Platform, TFile, type App } from "obsidian";

import { cls, tid, toggleCls } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { UpdateEventCommand, updateFrontmatter } from "../../core/commands";
import { log } from "../../core/logging";
import { openEventCreateModal } from "../../react/modals/event/event-create-modal";
import {
	isAnyVirtual,
	type CalendarEvent,
	type CalendarEventData,
	type EventDateTime,
	type EventUpdateInfo,
	type FCPrismaEventInput,
} from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import { lockDragScroll } from "../../utils/calendar/drag-scroll-lock";
import { stripZ } from "../../utils/dates/iso";
import { isPointInsideVisibleElement } from "../../utils/dom-utils";
import { isBatchSelectable, isFileBackedEvent } from "../../utils/events/classification";
import { resolveAllEventColors, resolveEventColor } from "../../utils/events/color";
import { hashFrontmatter } from "../../utils/events/diff";
import { cleanupTitle } from "../../utils/events/naming";
import { getDisplayProperties, renderPropertyValue } from "../../utils/frontmatter/display";
import { parseFCExtendedProps } from "../../utils/frontmatter/extended-props";
import { emitHover } from "../../utils/obsidian";
import { locateUntrackedPanel } from "../../utils/phone-sidebar-view";
import { shouldUseMobileLayout } from "../../utils/responsive";
import { findUntrackedGroupAt, type UntrackedGroupValue } from "../../utils/untracked-groups";
import type { BatchSelectionManager } from "../batch-selection-manager";
import {
	applyEventMountStyling,
	attachLazyNotePreview,
	getEventTimeAutoRootClass,
	renderEventMarker,
	renderEventTime,
} from "../calendar-event-renderer";
import type { CalendarHost } from "../calendar-host";
import { handleMoreLinkClick } from "../calendar-more-popover";
import type { EventContextMenu } from "../event-context-menu";
import { eventTileClassNames } from "../event-tile-classes";
import { showEventPreviewModal } from "../modals";
import { buildEventOverlapRule, type FindCalendarEvent } from "./event-overlap-rule";
import { applyOverlapLayout } from "./overlap-layout";
import { installStableDayRows } from "./stable-day-rows";

export interface ModalContext {
	app: App;
	bundle: CalendarBundle;
}

export interface SharedCalendarDeps extends ModalContext {
	container: HTMLElement;
	colorEvaluator: ColorEvaluator<SingleCalendarConfig>;
	iconEvaluator: IconEvaluator<SingleCalendarConfig>;
	calendarHost: CalendarHost;
	getCalendarIconCache: () => Map<string, string | undefined>;
}

/**
 * FullCalendar slides a refused drag's mirror back with a CSS transition and only
 * removes it — and only accepts the next drag — on `transitionend`. Mobile WebViews
 * can drop that event, leaving a frozen copy of the event floating over the
 * calendar. With no revert animation the teardown runs on a timer that always fires.
 * Desktop Chromium always fires `transitionend`, so it keeps the slide-back.
 */
export function buildDragRevertOptions(): Partial<CalendarOptions> {
	return Platform.isMobile ? { dragRevertDuration: 0 } : {};
}

export interface DragGuards {
	/** True from the start of an event drag or resize until it ends. */
	isActive(): boolean;
	dispose(): void;
}

/**
 * The touch-drag behaviour every Prisma calendar shares, next to
 * `buildDragRevertOptions` so no view can miss it: while an event is dragged or
 * resized, the calendar's scroll containers stop following the finger on mobile
 * (see `lockDragScroll`). Subscribes through `calendar.on`, so it never replaces
 * a view's own drag handlers.
 */
export function installDragGuards(calendar: Calendar, calendarEl: HTMLElement): DragGuards {
	let release: (() => void) | null = null;
	const begin = (): void => {
		release?.();
		release = lockDragScroll(calendarEl);
	};
	const end = (): void => {
		release?.();
		release = null;
	};
	calendar.on("eventDragStart", begin);
	calendar.on("eventResizeStart", begin);
	calendar.on("eventDragStop", end);
	calendar.on("eventResizeStop", end);
	return {
		isActive: () => release !== null,
		dispose: () => {
			calendar.off("eventDragStart", begin);
			calendar.off("eventResizeStart", begin);
			calendar.off("eventDragStop", end);
			calendar.off("eventResizeStop", end);
			end();
		},
	};
}

export function buildCoreCalendarOptions(
	settings: SingleCalendarConfig,
	findCalendarEvent: FindCalendarEvent
): Partial<CalendarOptions> {
	installStableDayRows();
	return {
		locales: allLocales,
		locale: settings.locale,
		timeZone: "local",
		nowIndicator: settings.nowIndicator,
		defaultTimedEventDuration: "00:01:00",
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
		slotMinTime: `${String(settings.hourStart).padStart(2, "0")}:00:00`,
		slotMaxTime: `${String(settings.hourEnd).padStart(2, "0")}:00:00`,
		slotDuration: formatDuration(settings.slotDurationMinutes),
		snapDuration: formatDuration(settings.snapDurationMinutes),
		weekends: !settings.hideWeekends,
		firstDay: settings.firstDayOfWeek,
		// Independent despite the names: `eventOverlap` is FullCalendar's drop rule, `slotEventOverlap` the layout.
		eventOverlap: buildEventOverlapRule(settings.eventOverlap, findCalendarEvent),
		slotEventOverlap: settings.slotEventOverlap,
		moreLinkClick: handleMoreLinkClick,
		...buildDragRevertOptions(),
	};
}

export function syncCalendarSettings(calendar: Calendar, settings: SingleCalendarConfig): void {
	calendar.setOption("locale", settings.locale);
	calendar.setOption("weekends", !settings.hideWeekends);
	calendar.setOption("firstDay", settings.firstDayOfWeek);
	calendar.setOption("nowIndicator", settings.nowIndicator);
	calendar.setOption("slotMinTime", `${String(settings.hourStart).padStart(2, "0")}:00:00`);
	calendar.setOption("slotMaxTime", `${String(settings.hourEnd).padStart(2, "0")}:00:00`);
	calendar.setOption("slotDuration", formatDuration(settings.slotDurationMinutes));
	calendar.setOption("snapDuration", formatDuration(settings.snapDurationMinutes));
	calendar.setOption(
		"eventOverlap",
		buildEventOverlapRule(settings.eventOverlap, (id) => calendar.getEventById(id))
	);
	calendar.setOption("slotEventOverlap", settings.slotEventOverlap);
}

export function applyContainerStyles(container: HTMLElement, settings: SingleCalendarConfig): void {
	toggleCls(container, "thicker-hour-lines", settings.thickerHourLines);
	toggleCls(container, "sticky-all-day-events", settings.stickyAllDayEvents);
	toggleCls(container, "sticky-day-headers", settings.stickyDayHeaders);
	container.style.setProperty("--all-day-event-height", `${settings.allDayEventHeight}px`);
	applyOverlapLayout(container, settings.slotEventOverlap);
}

export function buildSharedEventContent(
	deps: SharedCalendarDeps
): (arg: EventContentArg) => { domNodes: HTMLElement[] } {
	return (arg) => {
		const event = arg.event;
		const settings = deps.bundle.settingsStore.currentSettings;
		const displayData = parseFCExtendedProps(event).frontmatterDisplayData;
		const calendarIconCache = deps.getCalendarIconCache();

		const container = createDiv({ cls: cls("fc-event-content-wrapper") });
		renderEventMarker(container, event, displayData, settings, calendarIconCache, deps.iconEvaluator);

		const headerEl = container.createDiv({ cls: cls("fc-event-header") });

		renderEventTime(headerEl, arg, settings, {
			isMobile: shouldUseMobileLayout({ isPlatformMobile: Platform.isMobile, width: window.innerWidth }),
		});

		const titleEl = headerEl.createDiv({ cls: cls("fc-event-title-custom") });
		let title = cleanupTitle(event.title);

		if (settings.showDurationInTitle && !event.allDay && event.start && event.end) {
			const duration = calculateDuration(event.start, event.end);
			title = `${title} (${duration})`;
		}

		titleEl.textContent = title;

		const displayPropertiesList = event.allDay
			? settings.frontmatterDisplayPropertiesAllDay
			: settings.frontmatterDisplayProperties;

		const displayProperties = getDisplayProperties(displayData, displayPropertiesList);
		if (displayProperties.length > 0) {
			const propsContainer = container.createDiv({ cls: cls("fc-event-props") });

			for (const [prop, value] of displayProperties) {
				const propEl = propsContainer.createDiv({ cls: cls("fc-event-prop") });

				propEl.createSpan({ cls: cls("fc-event-prop-key"), text: `${prop}:` });

				const valueEl = propEl.createSpan({ cls: cls("fc-event-prop-value") });
				renderPropertyValue(valueEl, value, {
					app: deps.app,
					linkClassName: cls("fc-event-prop-link"),
					addSpacePrefixToText: true,
				});
			}
		}

		return { domNodes: [container] };
	};
}

interface SharedEventMountInfo {
	el: HTMLElement;
	event: CalendarEventData & { id: string };
	view: { calendar: Pick<CalendarApi, "getEventById"> };
}

/**
 * A resize or drag mutates FullCalendar's store but keeps the rendered
 * element, so an `EventApi` captured at mount or hover still holds the
 * pre-drag times until the written note is re-indexed and the block is
 * re-rendered. Re-read it by id so every action sees what the user sees.
 */
export function toLiveEvent(
	calendar: Pick<CalendarApi, "getEventById"> | null | undefined,
	event: CalendarEventData & { id: string }
): CalendarEventData {
	return calendar?.getEventById(event.id) ?? event;
}

export function buildSharedEventDidMount(
	deps: SharedCalendarDeps,
	eventContextMenu: EventContextMenu,
	getBatchSelectionManager: () => BatchSelectionManager | null
): (info: SharedEventMountInfo) => void {
	return (info) => {
		// FullCalendar rewrites tile className on redraw; styling classes belong in eventClassNames.
		const { el, event } = info;

		const ep = parseFCExtendedProps(event);
		const virtualKind = ep.virtualKind;
		const eventFilePath = ep.filePath || undefined;
		const computedColors = ep.computedColors ?? [];

		if (isAnyVirtual(virtualKind)) {
			if (virtualKind === "holiday") {
				el.title = "Holiday (read-only)";
			} else if (virtualKind === "manual") {
				el.title = "Virtual event (no backing file)";
			} else if (virtualKind === "recurring") {
				el.title = "Virtual recurring event (read-only)";
			}
		}
		if (isBatchSelectable(event)) {
			getBatchSelectionManager()?.handleEventMount(event.id, el);
		}

		el.setAttribute("data-testid", tid("cal-event"));
		if (event.title) el.setAttribute("data-event-title", event.title);
		if (eventFilePath) el.setAttribute("data-event-file-path", eventFilePath);

		const eventColor =
			computedColors[0] || resolveEventColor(ep.frontmatterDisplayData, deps.bundle, deps.colorEvaluator);
		const settings = deps.bundle.settingsStore.currentSettings;

		applyEventMountStyling(el, event, settings, eventColor, computedColors);

		if (eventFilePath && !isAnyVirtual(virtualKind)) {
			attachLazyNotePreview(el, eventFilePath, deps.app);
		}

		// Context menu
		el.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			eventContextMenu.show(e, { event: toLiveEvent(info.view.calendar, event) }, el, deps.container);
		});

		// Hover preview
		if (!isAnyVirtual(virtualKind) && eventFilePath) {
			el.addEventListener("mouseenter", (e) => {
				if (settings.enableEventPreview) {
					emitHover(deps.app, deps.container, el, e, eventFilePath, deps.bundle.calendarId);
				}
			});
		}
	};
}

export function buildSharedEventClassNames(
	deps: SharedCalendarDeps,
	getCachedTimestamps: () => { now: Date; todayStart: Date }
): (arg: { event: CalendarEventData; view: { type: string } }) => string[] {
	return (arg) => {
		const settings = deps.bundle.settingsStore.currentSettings;
		const classes = eventTileClassNames(arg.event);

		const autoRootClass = getEventTimeAutoRootClass(settings, {
			allDay: arg.event.allDay,
			hasStart: Boolean(arg.event.start),
			isMobile: shouldUseMobileLayout({ isPlatformMobile: Platform.isMobile, width: window.innerWidth }),
			viewType: arg.view.type,
		});
		if (autoRootClass) classes.push(autoRootClass);

		const eventEnd = arg.event.end || arg.event.start;
		if (!eventEnd) return classes;

		const { now, todayStart } = getCachedTimestamps();
		const isAllDay = arg.event.allDay;
		let isPast: boolean;

		if (isAllDay) {
			const eventDate = new Date(eventEnd.getFullYear(), eventEnd.getMonth(), eventEnd.getDate());
			isPast = eventDate < todayStart;
		} else {
			isPast = eventEnd < now;
		}

		if (!isPast) return classes;

		const contrast = settings.pastEventContrast;
		if (contrast === 0) classes.push(cls("past-event-hidden"));
		else if (contrast < 100) classes.push(cls("past-event-faded"));
		return classes;
	};
}

export function mapEventToPrismaInput(
	event: CalendarEvent,
	bundle: CalendarBundle,
	colorEvaluator: ColorEvaluator<SingleCalendarConfig>
): FCPrismaEventInput {
	const allColors = resolveAllEventColors(event.meta, bundle, colorEvaluator);
	const eventColor = allColors[0] ?? bundle.settingsStore.currentSettings.defaultNodeColor;
	const start = stripZ(event.start);
	const end = event.end ? stripZ(event.end) : undefined;

	const classNames = ["regular-event"];

	const folder = event.meta["folder"];
	const folderStr = typeof folder === "string" ? folder : "";
	const meta = event.meta;

	const input: FCPrismaEventInput = {
		id: event.id,
		title: event.title,
		start,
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
		backgroundColor: eventColor,
		borderColor: eventColor,
		className: classNames.join(" "),
	};
	if (end !== undefined) {
		input.end = end;
	}
	return input;
}

export function buildCalendarIconCache(bundle: CalendarBundle): Map<string, string | undefined> {
	const cache = new Map<string, string | undefined>();

	const caldavSettings = bundle.getCalDAVSettings();
	for (const account of caldavSettings.accounts) {
		if (account.icon) {
			cache.set(`caldav:${account.id}`, account.icon);
		}
	}

	const icsSubscriptionSettings = bundle.getICSSubscriptionSettings();
	for (const subscription of icsSubscriptionSettings.subscriptions) {
		if (subscription.icon) {
			cache.set(`ics:${subscription.id}`, subscription.icon);
		}
	}

	return cache;
}

// ─── Shared Interaction Handlers ─────────────────────────────────

export const CLICK_THRESHOLD_MS = 150;
export const SELECTION_GUARD_DELAY_MS = 50;

export function handleSharedEventClick(
	app: App,
	bundle: CalendarBundle,
	event: Pick<CalendarEventData, "title" | "extendedProps" | "start" | "end" | "allDay">
): void {
	const filePath = event.extendedProps.filePath;
	const virtualKind = event.extendedProps.virtualKind;

	if (virtualKind === "holiday") return;

	if (virtualKind === "recurring" && filePath && typeof filePath === "string") {
		showEventPreviewModal(app, bundle, {
			title: event.title,
			start: null,
			end: null,
			allDay: false,
			extendedProps: {
				filePath,
				frontmatterDisplayData: event.extendedProps.frontmatterDisplayData,
			},
		});
		return;
	}

	if (filePath && typeof filePath === "string") {
		void app.workspace.openLinkText(filePath, "", false);
	}
}

export function handleSharedDateClick(
	app: App,
	bundle: CalendarBundle,
	calendar: Calendar,
	info: { date: Date; allDay: boolean }
): void {
	const settings = bundle.settingsStore.currentSettings;
	const endDate = new Date(info.date);
	endDate.setMinutes(endDate.getMinutes() + settings.defaultDurationMinutes);

	openEventCreateModal(app, bundle, {
		title: "",
		start: toLocalISOString(info.date),
		end: info.allDay ? null : toLocalISOString(endDate),
		allDay: info.allDay,
		extendedProps: { filePath: null as string | null },
	});
	calendar.unselect();
}

export function handleSharedDateSelection(
	app: App,
	bundle: CalendarBundle,
	calendar: Calendar,
	info: { start: Date; end: Date; allDay: boolean }
): void {
	openEventCreateModal(app, bundle, {
		title: "",
		start: toLocalISOString(info.start),
		end: toLocalISOString(info.end),
		allDay: info.allDay,
		extendedProps: { filePath: null as string | null },
	});
	calendar.unselect();
}

export function extractSharedEventUpdateInfo(info: {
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

export async function handleSharedEventUpdate(
	app: App,
	bundle: CalendarBundle,
	info: EventUpdateInfo | null,
	errorMessage: string,
	logPrefix: string
): Promise<void> {
	if (!info) return;

	if (isAnyVirtual(info.event.extendedProps.virtualKind)) {
		info.revert();
		return;
	}

	const filePath = info.event.extendedProps.filePath;
	if (!filePath || typeof filePath !== "string") {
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
		const command = new UpdateEventCommand(app, bundle, filePath, newDateTime, oldDateTime);
		await bundle.commandManager.executeCommand(command);
	} catch (error) {
		log.error("commands", errorMessage, { view: logPrefix, error });
		info.revert();
	}
}

function buildScheduledFrontmatterUpdates(
	settings: SingleCalendarConfig,
	date: Date,
	allDay: boolean
): Map<string, string | null> {
	const localISO = toLocalISOString(date);
	const dateStr = localISO.split("T")[0];
	const timeStr = localISO.split("T")[1];
	const propertyUpdates = new Map<string, string | null>();

	if (allDay) {
		propertyUpdates.set(settings.startDayProp, dateStr);
		propertyUpdates.set(settings.endDayProp, null);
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

	return propertyUpdates;
}

function parseGroupFilePaths(raw: string): string[] {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
	} catch {
		return [];
	}
}

/**
 * Schedules a single untracked row (`data-file-path`) or an entire group header
 * (`data-group-file-paths`) dropped from the untracked sidebar onto any
 * FullCalendar grid.
 */
export async function handleSharedExternalUntrackedDrop(
	app: App,
	bundle: CalendarBundle,
	info: DropArg,
	logPrefix: string
): Promise<void> {
	try {
		const settings = bundle.settingsStore.currentSettings;
		const groupPathsRaw = info.draggedEl.getAttribute("data-group-file-paths");
		if (groupPathsRaw) {
			const validPaths = parseGroupFilePaths(groupPathsRaw).filter(
				(fp) => app.vault.getAbstractFileByPath(fp) instanceof TFile
			);
			if (validPaths.length === 0) return;
			const propertyUpdates = buildScheduledFrontmatterUpdates(settings, info.date, info.allDay);
			const command = batchCommand(validPaths, (fp) => updateFrontmatter(bundle, fp, propertyUpdates));
			await bundle.commandManager.executeCommand(command);
			return;
		}

		const filePath = info.draggedEl.getAttribute("data-file-path");
		if (!filePath) return;
		if (!(app.vault.getAbstractFileByPath(filePath) instanceof TFile)) return;

		const propertyUpdates = buildScheduledFrontmatterUpdates(settings, info.date, info.allDay);
		const command = updateFrontmatter(bundle, filePath, propertyUpdates);
		await bundle.commandManager.executeCommand(command);
	} catch (error) {
		log.error("commands", "Failed to schedule an untracked drop", { view: logPrefix, error });
	}
}

/**
 * Unschedules an event and, when dropped on a group of a grouped panel, sets
 * that group's value in the same undoable command.
 */
export async function moveCalendarEventToUntracked(
	bundle: CalendarBundle,
	filePath: string,
	group?: UntrackedGroupValue
): Promise<void> {
	const settings = bundle.settingsStore.currentSettings;

	const propertyUpdates = new Map<string, string | null>();
	propertyUpdates.set(settings.startDateProp, null);
	propertyUpdates.set(settings.endDateProp, null);
	propertyUpdates.set(settings.startDayProp, null);
	propertyUpdates.set(settings.endDayProp, null);
	propertyUpdates.set(settings.allDayProp, null);
	const groupBy = settings.untrackedGroupByProperty.trim();
	if (group !== undefined && groupBy) propertyUpdates.set(groupBy, group);

	const command = updateFrontmatter(bundle, filePath, propertyUpdates);
	await bundle.commandManager.executeCommand(command);
}

export interface UntrackedCalendarDragBridge {
	/** `sourceTarget` is the drag start's `jsEvent.target` — where a touch drag's `touchend` is delivered. */
	onEventDragStart: (event: Pick<CalendarEventData, "extendedProps">, sourceTarget?: EventTarget | null) => void;
	onEventDragStop: () => void;
	destroy: () => void;
}

/** Hide FullCalendar drag mirrors via CSS classes so obsidianmd lint stays clean. */
export function hideDragMirrors(doc: Document, immediate = false): void {
	const selector = immediate ? ".fc-event-dragging, .fc-mirror" : ".fc-event-dragging";
	const hiddenClass = cls(immediate ? "drag-mirror-suppressed" : "drag-mirror-hidden");
	for (const mirror of doc.body.querySelectorAll<HTMLElement>(selector)) {
		mirror.classList.add(hiddenClass);
	}
}

export interface UntrackedCalendarDragBridgeParams {
	container: HTMLElement;
	bundle: CalendarBundle;
	onDropped?: () => void;
}

/**
 * Bridges scheduled FullCalendar event drags back onto this calendar's open
 * untracked sidebar panel (and optional group drop target). Listens at the
 * document level in capture phase because FullCalendar's `eventDragStop`
 * `jsEvent` can carry stale coordinates outside the grid.
 */
export function attachSharedUntrackedCalendarDragBridge({
	container,
	bundle,
	onDropped,
}: UntrackedCalendarDragBridgeParams): UntrackedCalendarDragBridge {
	let draggingFilePath: string | null = null;
	let touchTarget: EventTarget | null = null;
	let pendingClear: number | null = null;
	const doc = container.ownerDocument;
	const win = doc.defaultView ?? window;

	const release = (x: number, y: number): void => {
		if (!draggingFilePath) return;

		// Only this calendar's own panel, open and not collapsed, takes the drop.
		const located = locateUntrackedPanel(doc, bundle.calendarId, bundle.untrackedDrag.panelEl);
		if (!located) return;
		const { panel, shift } = located;
		const panelX = x + shift;
		const overPanel = isPointInsideVisibleElement(panelX, y, panel);
		// The two phone web views only exist on a device, so record what one reported.
		if (shift !== 0)
			log.info("commands", "Released a calendar drag beside the phone sidebar", { x, y, shift, overPanel });
		if (!overPanel) return;

		const group = findUntrackedGroupAt(panel.ownerDocument, panel, panelX, y);
		// Hide FullCalendar's mirror immediately via opacity (never `display: none`
		// or `transition: none`, which would suppress `transitionend` in FC's
		// `whenTransitionDone` cleanup and wedge future drags).
		hideDragMirrors(doc, false);

		const filePath = draggingFilePath;
		draggingFilePath = null;
		onDropped?.();
		moveCalendarEventToUntracked(bundle, filePath, group?.value).catch((error: unknown) => {
			log.error("commands", "Failed to park a calendar event in the untracked panel", { filePath, error });
		});
	};

	const handlePointerUp = (e: PointerEvent): void => release(e.clientX, e.clientY);
	// A touch drag's pointer stream is cancelled once the browser hands the
	// gesture to FullCalendar's touch handling, so no `pointerup` ever comes:
	// the release only arrives as `touchend`.
	const handleTouchEnd = (e: TouchEvent): void => {
		const touch = e.changedTouches.item(0);
		if (touch) release(touch.clientX, touch.clientY);
	};

	const detachTouchTarget = (): void => {
		touchTarget?.removeEventListener("touchend", handleTouchEnd as EventListener);
		touchTarget = null;
	};

	const reset = (): void => {
		if (pendingClear !== null) win.clearTimeout(pendingClear);
		pendingClear = null;
		draggingFilePath = null;
		detachTouchTarget();
		bundle.untrackedDrag.setCalendarDrag(false);
	};

	doc.addEventListener("pointerup", handlePointerUp, true);
	doc.addEventListener("touchend", handleTouchEnd, true);

	return {
		onEventDragStart: (event, sourceTarget) => {
			reset();
			const filePath = event.extendedProps.filePath;
			const filePathString = typeof filePath === "string" ? filePath : "";
			draggingFilePath = isFileBackedEvent(event) && filePathString.length > 0 ? filePathString : null;
			if (draggingFilePath) bundle.untrackedDrag.setCalendarDrag(true, sourceTarget);
			// Touch events stay targeted at the element the finger went down on; if
			// FullCalendar re-renders it out of the document, `touchend` never
			// bubbles to `doc`, so also listen on that element itself.
			if (draggingFilePath && sourceTarget && sourceTarget !== doc) {
				touchTarget = sourceTarget;
				touchTarget.addEventListener("touchend", handleTouchEnd as EventListener);
			}
		},
		onEventDragStop: () => {
			// FullCalendar reports the stop from inside the same release dispatch,
			// possibly before a listener on the touch target has run; clearing a
			// task later lets that listener still see the drag.
			if (pendingClear !== null) win.clearTimeout(pendingClear);
			pendingClear = win.setTimeout(reset, 0);
		},
		destroy: () => {
			reset();
			doc.removeEventListener("pointerup", handlePointerUp, true);
			doc.removeEventListener("touchend", handleTouchEnd, true);
		},
	};
}
