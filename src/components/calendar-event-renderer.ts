import type { EventContentArg } from "@fullcalendar/core";
import {
	buildColorGradient,
	calculateDuration,
	extractContentAfterFrontmatter,
	getNotePreviewLines,
	hexToRgb,
	type IconEvaluator,
} from "@real1ty/obsidian-plugins";
import { TFile, type App } from "obsidian";

import { cls, CONNECTION_PATH_ATTR } from "../constants";
import type { CalendarEventData } from "../types/calendar";
import type { SingleCalendarConfig } from "../types/settings";
import { hasPhysicalRecurringSourceLink, isHolidayEvent } from "../utils/events/classification";
import { resolveTextColor } from "../utils/events/color";
import { cleanupTitle } from "../utils/events/naming";
import { normalizeFrontmatterForRuleEvaluation } from "../utils/filters/expressions";
import { buildEventTooltip } from "../utils/format";
import { getDisplayProperties, renderPropertyValue } from "../utils/frontmatter/display";
import { getFilePath } from "../utils/frontmatter/extended-props";

export interface EventRenderContext {
	app: App;
	settings: SingleCalendarConfig;
	isMobile: boolean;
	calendarIconCache: Map<string, string | undefined>;
	iconEvaluator?: IconEvaluator<SingleCalendarConfig> | undefined;
}

export interface TrackedTileState {
	tracked: boolean;
	onBreak: boolean;
}

/**
 * Whether a tile shows the tracking ring, and in which color: the session's own
 * file only, and the break color while that session is paused.
 */
export function resolveTrackedTileState(
	filePath: string | null,
	session: { filePath: string | null; stopwatch: { state: string } } | null
): TrackedTileState {
	const state = session?.stopwatch.state;
	const active = state === "running" || state === "paused";
	const tracked = Boolean(active && filePath && session?.filePath === filePath);
	return { tracked, onBreak: tracked && state === "paused" };
}

const MINUTE_MS = 60_000;
const MIN_TRACKED_DURATION_MS = 5 * MINUTE_MS;

/**
 * Where the tracked event's tile should end on screen right now: never shorter
 * than five minutes, otherwise one minute past the current minute, so the tile
 * grows with the clock and the now-line stays just inside it. Display only —
 * the file's End Date is written by the session on its own cadence.
 */
export function projectTrackedEnd(start: Date, now: number): Date {
	const currentMinute = Math.floor(now / MINUTE_MS) * MINUTE_MS;
	return new Date(Math.max(start.getTime() + MIN_TRACKED_DURATION_MS, currentMinute + MINUTE_MS));
}

const TRACKED_TILE_CLASSES = [cls("event-tracked"), cls("event-tracked-break")] as const;

/** Event extendedProp mirroring a tile's tracking classes; changing it makes FullCalendar re-render the tile. */
export const TRACKING_CLASSES_PROP = "trackingClasses";

type TrackedSession = {
	filePath: string | null;
	stopwatch: { state: string; startTime?: number | null; sessionStartTime?: number | null };
} | null;

/**
 * The tracking classes a tile carries. Returned from FullCalendar's
 * `eventClassNames` so they survive its re-renders (resize, viewport switch),
 * which rewrite `className` without re-firing `eventDidMount`.
 */
export function trackedTileClassNames(filePath: string | null, session: TrackedSession): string[] {
	const { tracked, onBreak } = resolveTrackedTileState(filePath, session);
	if (!tracked) return [];
	if (onBreak) return [...TRACKED_TILE_CLASSES];
	return [TRACKED_TILE_CLASSES[0]];
}

/**
 * Identifies one tracking session across its updates (renames, breaks, the
 * create→edit upgrade): only a new session changes it.
 */
export function trackedSessionKey(session: TrackedSession): string | null {
	const state = session?.stopwatch.state;
	if (state !== "running" && state !== "paused") return null;
	return String(session?.stopwatch.startTime ?? "");
}

/**
 * The time-grid slot (`data-time`, `HH:MM:SS`, ascending) that holds `at`: the
 * last slot starting at or before it, else the first one when `at` is before
 * the grid opens. Null for a grid with no slots.
 */
export function pickTrackedSlotTime(slotTimes: readonly string[], at: Date): string | null {
	const pad = (n: number) => String(n).padStart(2, "0");
	const target = `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
	let picked: string | null = slotTimes[0] ?? null;
	for (const time of slotTimes) {
		if (time > target) break;
		picked = time;
	}
	return picked;
}

type EventTimeDisplayDecision = "omit" | "render" | "render-small" | "render-auto";

interface EventTimeDisplayContext {
	allDay: boolean;
	hasStart: boolean;
	isMobile: boolean;
	viewType: string;
}

interface EventTimeRenderContext {
	isMobile: boolean;
}

function isMonthGridView(viewType: string): boolean {
	return viewType === "dayGridMonth" || viewType === "multiMonthYear";
}

function isTimeGridView(viewType: string): boolean {
	return viewType === "timeGridDay" || viewType === "timeGridWeek";
}

/** Resolve the DOM treatment before rendering so both FullCalendar renderers stay in lockstep. */
export function getEventTimeDisplayDecision(
	settings: Pick<SingleCalendarConfig, "timeGridEventTimeDisplay" | "monthEventTimeDisplay">,
	{ allDay, hasStart, isMobile, viewType }: EventTimeDisplayContext
): EventTimeDisplayDecision {
	if (allDay || !hasStart || (isMobile && isMonthGridView(viewType))) return "omit";

	const mode = isTimeGridView(viewType)
		? settings.timeGridEventTimeDisplay
		: isMonthGridView(viewType)
			? settings.monthEventTimeDisplay
			: "normal";

	if (mode === "hidden") return "omit";
	if (mode === "small") return "render-small";
	if (mode === "auto") return "render-auto";
	return "render";
}

/**
 * The root class an "auto" event's FullCalendar event element (`.fc-timegrid-event` /
 * `.fc-daygrid-event`) needs so the `@container` query in `_events.scss` can shrink its
 * time label — computed here (not `:has()` in CSS) so a container-query ancestor is
 * plain class matching, never a whole-subtree invalidation.
 */
export function getEventTimeAutoRootClass(
	settings: Pick<SingleCalendarConfig, "timeGridEventTimeDisplay" | "monthEventTimeDisplay">,
	context: EventTimeDisplayContext
): string | null {
	const decision = getEventTimeDisplayDecision(settings, context);
	if (decision !== "render-auto") return null;
	return cls(isTimeGridView(context.viewType) ? "fc-event-time-auto-timegrid" : "fc-event-time-auto-month");
}

export function renderEventTime(
	headerEl: HTMLElement,
	arg: EventContentArg,
	settings: SingleCalendarConfig,
	context: EventTimeRenderContext
): boolean {
	const decision = getEventTimeDisplayDecision(settings, {
		allDay: arg.event.allDay,
		hasStart: Boolean(arg.event.start),
		isMobile: context.isMobile,
		viewType: arg.view.type,
	});
	if (decision === "omit") return false;

	const timeEl = headerEl.createDiv({ cls: cls("fc-event-time"), text: arg.timeText });
	if (decision === "render-small") {
		timeEl.addClass(cls("fc-event-time-small"));
	}
	if (decision === "render-auto") {
		timeEl.addClass(cls("fc-event-time-auto"));
	}
	return true;
}

export function renderEventContent(arg: EventContentArg, context: EventRenderContext): { domNodes: HTMLElement[] } {
	const event = arg.event;
	const { settings, isMobile, calendarIconCache, iconEvaluator } = context;
	const isMonthView = arg.view.type === "dayGridMonth" || arg.view.type === "multiMonthYear";

	const contentClasses = ["fc-event-content-wrapper"];
	if (settings.eventTextAlignment !== "left") {
		contentClasses.push(`fc-event-text-align-${settings.eventTextAlignment}`);
	}
	const container = createDiv({ cls: cls(...contentClasses) });

	// Stamp the file path on this freshly-rendered content node so the
	// connection renderer can resolve arrow endpoints against an attribute that
	// always reflects the event currently shown — unlike the harness's
	// `data-event-file-path`, which goes stale on a recycled tile. See
	// CONNECTION_PATH_ATTR.
	const filePath = getFilePath(event);
	if (filePath) container.setAttribute(CONNECTION_PATH_ATTR, filePath);

	const displayData = event.extendedProps["frontmatterDisplayData"] as Record<string, unknown> | undefined;
	renderEventMarker(container, event, displayData, settings, calendarIconCache, iconEvaluator);

	const headerEl = container.createDiv({ cls: cls("fc-event-header") });

	const hasRenderedTime = renderEventTime(headerEl, arg, settings, { isMobile });
	const hideTitleSeparator =
		settings.eventTitleSeparatorDisplay === "always-hidden" ||
		(!hasRenderedTime && settings.eventTitleSeparatorDisplay === "when-time-hidden");

	const titleEl = headerEl.createDiv({
		cls: hideTitleSeparator
			? cls("fc-event-title-custom", "fc-event-title-separator-hidden")
			: cls("fc-event-title-custom"),
	});
	let title = cleanupTitle(event.title);

	if (settings.showDurationInTitle && !event.allDay && event.start && event.end) {
		const duration = calculateDuration(event.start, event.end);
		title = `${title} (${duration})`;
	}

	titleEl.textContent = title;

	// On mobile only: hide display properties to save space (monthly)
	const hideProperties = isMobile && isMonthView;
	if (!hideProperties) {
		const displayPropertiesList = event.allDay
			? settings.frontmatterDisplayPropertiesAllDay
			: settings.frontmatterDisplayProperties;

		const displayProperties = displayData ? getDisplayProperties(displayData, displayPropertiesList) : [];
		if (displayProperties.length > 0) {
			const propsContainer = container.createDiv({ cls: cls("fc-event-props") });

			for (const [prop, value] of displayProperties) {
				const propEl = propsContainer.createDiv({ cls: cls("fc-event-prop") });

				propEl.createSpan({ cls: cls("fc-event-prop-key"), text: `${prop}:` });

				const valueEl = propEl.createSpan({ cls: cls("fc-event-prop-value") });
				renderPropertyValue(valueEl, value, {
					app: context.app,
					linkClassName: cls("fc-event-prop-link"),
					addSpacePrefixToText: true,
				});
			}
		}
	}

	return { domNodes: [container] };
}

export function applyEventMountStyling(
	element: HTMLElement,
	event: CalendarEventData,
	settings: SingleCalendarConfig,
	eventColor: string,
	allColors: string[]
): void {
	element.style.setProperty("--event-color", eventColor);

	// Color gradient for multi-color mode
	const colorModeCount = settings.colorMode === "off" ? 0 : Number(settings.colorMode);

	if (colorModeCount >= 2 && allColors.length >= 2) {
		const appliedColors = allColors.slice(0, colorModeCount);
		element.style.setProperty("background-image", buildColorGradient(appliedColors));
		element.style.setProperty("border-color", appliedColors[0]);
	}

	// Overflow color dots
	if (settings.showEventColorDots) {
		const appliedCount = settings.colorMode === "off" ? 0 : Math.min(colorModeCount, allColors.length);
		const overflowColors = allColors.slice(appliedCount);
		if (overflowColors.length > 0) {
			appendEventColorDots(element, overflowColors);
		}
	}

	const textColor = resolveTextColor(eventColor, settings);
	if (textColor) element.style.setProperty("--event-text-color", textColor);

	// Past event opacity
	const now = new Date();
	const eventEnd = event.end || event.start;
	let isPast: boolean;

	if (eventEnd === null) {
		isPast = false;
	} else if (event.allDay) {
		const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
		const eventDate = new Date(eventEnd.getFullYear(), eventEnd.getMonth(), eventEnd.getDate());
		isPast = eventDate < today;
	} else {
		isPast = eventEnd < now;
	}

	if (isPast) {
		const contrast = settings.pastEventContrast;
		const opacity = contrast / 100;
		element.style.setProperty("--past-event-opacity", opacity.toString());
	}

	const tooltip = isHolidayEvent(event) ? "Holiday (read-only)" : buildEventTooltip(event, settings);
	element.setAttribute("title", tooltip);
}

function appendEventColorDots(element: HTMLElement, colors: string[]): void {
	element.querySelector(`.${cls("event-color-dots")}`)?.remove();
	const container = buildColorDotsContainer(colors, 6);
	container.classList.add(cls("event-color-dots"));
	element.appendChild(container);
}

export function attachLazyNotePreview(element: HTMLElement, filePath: string, app: App): void {
	element.addEventListener("mouseenter", () => {
		const baseTitle = element.dataset["baseTitle"] ?? element.getAttribute("title") ?? "";
		if (!element.dataset["baseTitle"]) {
			element.dataset["baseTitle"] = baseTitle;
		}
		element.removeAttribute("title");
		void (async () => {
			try {
				const file = app.vault.getAbstractFileByPath(filePath);
				if (!(file instanceof TFile)) {
					element.setAttribute("title", baseTitle);
					return;
				}
				const fullContent = await app.vault.cachedRead(file);
				const body = extractContentAfterFrontmatter(fullContent);
				const preview = getNotePreviewLines(body, 3);
				element.setAttribute("title", preview ? baseTitle + "\n---\n" + preview : baseTitle);
			} catch {
				element.setAttribute("title", baseTitle);
			}
		})();
	});
}

export function buildColorDotsContainer(colors: string[], maxDots: number): HTMLDivElement {
	const container = createDiv({ cls: cls("day-color-dots") });
	for (const color of colors.slice(0, maxDots)) {
		const dot = container.createDiv({ cls: cls("day-color-dot") });
		dot.style.setProperty("--dot-color", color);
	}
	return container;
}

export function injectOverflowDots(
	parent: HTMLElement,
	colors: string[],
	containerClass: string,
	dotClass: string,
	maxDots = 6
): void {
	parent.querySelector(`.${containerClass}`)?.remove();
	if (colors.length === 0) return;
	const container = parent.createDiv({ cls: containerClass });
	for (const color of colors.slice(0, maxDots)) {
		const dot = container.createDiv({ cls: dotClass });
		dot.style.setProperty("--dot-color", color);
	}
}

export { buildColorGradient } from "@real1ty/obsidian-plugins";

export function applyMultiColorIndicators(
	element: HTMLElement,
	allColors: string[],
	settings: Pick<SingleCalendarConfig, "colorMode" | "showEventColorDots">,
	options?: { maxDots?: number; colorMixRatio?: number }
): void {
	const colorModeCount = settings.colorMode === "off" ? 0 : Number(settings.colorMode);

	if (colorModeCount >= 2 && allColors.length >= 2) {
		const ratio = options?.colorMixRatio ?? 1;
		const gradientColors =
			ratio < 1
				? allColors.slice(0, colorModeCount).map((c) => {
						const rgb = hexToRgb(c);
						return rgb ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${ratio})` : c;
					})
				: allColors.slice(0, colorModeCount);
		element.style.setProperty("background-image", buildColorGradient(gradientColors));
		element.style.setProperty("border-color", allColors[0]);
	}

	if (settings.showEventColorDots) {
		const appliedCount = settings.colorMode === "off" ? 0 : Math.min(colorModeCount, allColors.length);
		const overflowColors = allColors.slice(appliedCount);
		if (overflowColors.length > 0) {
			const container = buildColorDotsContainer(overflowColors, options?.maxDots ?? 6);
			container.classList.add(cls("inline-color-dots"));
			element.appendChild(container);
		}
	}
}

export function renderEventMarker(
	container: HTMLElement,
	event: CalendarEventData,
	displayData: Record<string, unknown> | undefined,
	settings: SingleCalendarConfig,
	calendarIconCache: Map<string, string | undefined>,
	iconEvaluator?: IconEvaluator<SingleCalendarConfig>
): void {
	const isSourceRecurring = displayData?.[settings.rruleProp];
	const isPhysicalRecurring = hasPhysicalRecurringSourceLink(displayData, settings);
	const holiday = isHolidayEvent(event);

	const { userIcon, integrationIcon } = getEventIcon(event, settings, calendarIconCache, iconEvaluator);

	const hasRecurringMarker =
		(Boolean(isSourceRecurring) && settings.showSourceRecurringMarker) ||
		(isPhysicalRecurring && settings.showPhysicalRecurringMarker);

	if (!userIcon && !hasRecurringMarker && !integrationIcon && !holiday) {
		return;
	}

	const markerEl = container.createDiv({ cls: cls("event-marker") });

	if (userIcon) {
		markerEl.textContent = userIcon;
	} else if (isSourceRecurring && settings.showSourceRecurringMarker) {
		markerEl.textContent = settings.sourceRecurringMarker;
	} else if (isPhysicalRecurring && settings.showPhysicalRecurringMarker) {
		markerEl.textContent = settings.physicalRecurringMarker;
	} else if (integrationIcon) {
		markerEl.textContent = integrationIcon;
	} else if (holiday) {
		markerEl.textContent = "🏳️";
	}
}

export function getEventIcon(
	event: CalendarEventData,
	settings: SingleCalendarConfig,
	calendarIconCache: Map<string, string | undefined>,
	iconEvaluator?: IconEvaluator<SingleCalendarConfig>
): { userIcon: string | undefined; integrationIcon: string | undefined } {
	const displayData = event.extendedProps.frontmatterDisplayData;
	let userIcon: string | undefined;
	let integrationIcon: string | undefined;

	const iconValue = settings.iconProp ? displayData?.[settings.iconProp] : undefined;
	if (typeof iconValue === "string" && iconValue.trim()) {
		userIcon = iconValue.trim();
	} else if (iconEvaluator) {
		const normalized = normalizeFrontmatterForRuleEvaluation(displayData ?? {}, settings.iconRules);
		userIcon = iconEvaluator.evaluateIcon(normalized);
	}

	const caldavMetadata = displayData?.[settings.caldavProp] as { accountId?: string } | undefined;
	const icsSubscriptionMetadata = displayData?.[settings.icsSubscriptionProp] as
		| { subscriptionId?: string }
		| undefined;

	if (caldavMetadata?.accountId) {
		integrationIcon = calendarIconCache.get(`caldav:${caldavMetadata.accountId}`);
	} else if (icsSubscriptionMetadata?.subscriptionId) {
		integrationIcon = calendarIconCache.get(`ics:${icsSubscriptionMetadata.subscriptionId}`);
	}

	return { userIcon, integrationIcon };
}
