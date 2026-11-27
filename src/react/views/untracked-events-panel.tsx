import { Draggable } from "@fullcalendar/interaction";
import type { ColorEvaluator } from "@real1ty/obsidian-plugins";
import {
	PropertyValue,
	useApp,
	useColorEvaluator,
	useSettingsFields,
	useSubscription,
	VirtualList,
} from "@real1ty/obsidian-plugins-react";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { debounceTime } from "rxjs";

import { cls, tid } from "../../constants";
import { openCreateUntrackedEventModal } from "../../core/api/modal-actions";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { MinimizedModalManager } from "../../core/minimized-modal-manager";
import type { ParsedEvent } from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import { removeZettelId } from "../../utils/events/zettel-id";
import { normalizeFrontmatterForColorEvaluation } from "../../utils/filters/expressions";
import { getDisplayProperties } from "../../utils/frontmatter/display";

const REFRESH_DEBOUNCE_MS = 300;
const DROPDOWN_ITEM_ESTIMATE_PX = 60;
const SIDEBAR_ITEM_ESTIMATE_PX = 84;

/**
 * Which host the panel is rendered into. Drives row density only — the
 * dropdown keeps its compact single-line properties, the sidebar has the room
 * to stack them un-truncated and show the note's folder.
 */
export type UntrackedPanelVariant = "dropdown" | "sidebar";

export interface UntrackedEventsPanelProps {
	bundle: CalendarBundle;
	variant: UntrackedPanelVariant;
	searchQuery: string;
	onSearchQueryChange: (query: string) => void;
	searchInputRef?: React.RefObject<HTMLInputElement | null>;
	/**
	 * Fires after the store pushes a refresh. The dropdown uses it to suppress
	 * the synthetic outside-click a drop produces; the sidebar ignores it.
	 */
	onEventsRefreshed?: () => void;
	/**
	 * Fires when an action inside the panel should dismiss its host — creating
	 * an event, starting a tracking session, following a property link. The
	 * sidebar is persistent, so it passes nothing.
	 */
	onDismissHost?: () => void;
}

/**
 * The untracked-events list itself: create button, search, virtualized rows,
 * colour evaluation, display properties, start-tracking, and the FullCalendar
 * `Draggable` registration that makes rows droppable onto the grid.
 *
 * Rendered by both surfaces — the `⋮` toolbar dropdown and the sidebar leaf.
 * Host-specific chrome (the `⋮` button, outside-click close, escape handling,
 * the hide-on-hover-during-drag machine) lives in the dropdown wrapper and
 * must not leak in here. See [[spec-untracked-events-sidebar-panel]].
 */
export const UntrackedEventsPanel = memo(function UntrackedEventsPanel({
	bundle,
	variant,
	searchQuery,
	onSearchQueryChange,
	searchInputRef,
	onEventsRefreshed,
	onDismissHost,
}: UntrackedEventsPanelProps) {
	const app = useApp();
	const [settings] = useSettingsFields(bundle.settingsStore, [
		"colorRules",
		"frontmatterDisplayPropertiesUntracked",
	]);
	const deferredQuery = useDeferredValue(searchQuery);
	const [allEvents, setAllEvents] = useState<ParsedEvent[]>(() => bundle.untrackedEventStore.getUntrackedEvents());

	const panelRef = useRef<HTMLDivElement>(null);
	const colorEvaluator = useColorEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);

	const untrackedChanges$ = useMemo(
		() => bundle.untrackedEventStore.changes$.pipe(debounceTime(REFRESH_DEBOUNCE_MS)),
		[bundle]
	);
	useSubscription(untrackedChanges$, () => {
		onEventsRefreshed?.();
		setAllEvents(bundle.untrackedEventStore.getUntrackedEvents());
	});

	const filteredEvents = useMemo(() => {
		if (!deferredQuery) return allEvents;
		const lower = deferredQuery.toLowerCase();
		return allEvents.filter((e) => removeZettelId(e.title).toLowerCase().includes(lower));
	}, [allEvents, deferredQuery]);

	useEffect(() => {
		const panelEl = panelRef.current;
		if (!panelEl) return;
		const draggable = new Draggable(panelEl, {
			itemSelector: `.${cls("untracked-item")}`,
			eventData: (eventEl) => {
				const filePath = eventEl.getAttribute("data-file-path");
				const titleEl = eventEl.querySelector(`.${cls("untracked-item-title")}`);
				const title = titleEl?.textContent || "Untitled";
				return {
					title,
					extendedProps: { filePath, isUntrackedDrop: true },
				};
			},
		});
		return () => draggable.destroy();
	}, []);

	const handleCreate = useCallback(() => {
		onDismissHost?.();
		openCreateUntrackedEventModal(bundle.plugin);
	}, [bundle, onDismissHost]);

	const handleStartStopwatch = useCallback(
		(event: ParsedEvent) => {
			onDismissHost?.();
			MinimizedModalManager.startStopwatchSession(app, bundle, {
				title: removeZettelId(event.title),
				start: new Date(),
				allDay: false,
				extendedProps: { filePath: event.ref.filePath },
			});
		},
		[app, bundle, onDismissHost]
	);

	const handleDoubleClick = useCallback(
		(filePath: string) => void app.workspace.openLinkText(filePath, "", false),
		[app]
	);

	const renderItem = useCallback(
		(event: ParsedEvent) => (
			<UntrackedEventItem
				event={event}
				variant={variant}
				settings={settings}
				colorEvaluator={colorEvaluator}
				onStartStopwatch={handleStartStopwatch}
				onDoubleClick={handleDoubleClick}
				onDismissHost={onDismissHost}
			/>
		),
		[variant, settings, colorEvaluator, handleStartStopwatch, handleDoubleClick, onDismissHost]
	);

	const getKey = useCallback((event: ParsedEvent) => event.ref.filePath, []);

	return (
		<div ref={panelRef} className={cls("untracked-panel", `untracked-panel-${variant}`)}>
			<button
				type="button"
				className={cls("untracked-panel-create-btn")}
				data-testid={tid("untracked-create")}
				onClick={(e) => {
					e.stopPropagation();
					handleCreate();
				}}
			>
				+ Create untracked event
			</button>

			<div className={cls("untracked-panel-search")}>
				<input
					ref={searchInputRef}
					type="text"
					className={cls("untracked-panel-search-input")}
					placeholder="Search untracked events..."
					value={searchQuery}
					onChange={(e) => onSearchQueryChange(e.target.value)}
					onClick={(e) => e.stopPropagation()}
					data-testid={tid("untracked-search")}
				/>
			</div>

			{filteredEvents.length === 0 ? (
				<div className={cls("untracked-panel-list")}>
					<div className={cls("untracked-panel-empty")}>
						{allEvents.length === 0 ? "No untracked events" : "No events match your search"}
					</div>
				</div>
			) : (
				<VirtualList
					items={filteredEvents}
					estimateSize={variant === "sidebar" ? SIDEBAR_ITEM_ESTIMATE_PX : DROPDOWN_ITEM_ESTIMATE_PX}
					renderItem={renderItem}
					getKey={getKey}
					className={cls("untracked-panel-list")}
					style={{ flex: 1, minHeight: 0, overflow: "hidden auto" }}
				/>
			)}
		</div>
	);
});

type UntrackedEventItemSettings = Pick<SingleCalendarConfig, "colorRules" | "frontmatterDisplayPropertiesUntracked">;

interface UntrackedEventItemProps {
	event: ParsedEvent;
	variant: UntrackedPanelVariant;
	settings: UntrackedEventItemSettings;
	colorEvaluator: ColorEvaluator<SingleCalendarConfig>;
	onStartStopwatch: (event: ParsedEvent) => void;
	onDoubleClick: (filePath: string) => void;
	onDismissHost?: (() => void) | undefined;
}

const UntrackedEventItem = memo(function UntrackedEventItem({
	event,
	variant,
	settings,
	colorEvaluator,
	onStartStopwatch,
	onDoubleClick,
	onDismissHost,
}: UntrackedEventItemProps) {
	const color = useMemo(() => {
		const normalized = normalizeFrontmatterForColorEvaluation(
			event.meta,
			settings.colorRules.map((r) => ({ expression: r.expression, enabled: r.enabled }))
		);
		return colorEvaluator.evaluateColor(normalized);
	}, [event.meta, settings.colorRules, colorEvaluator]);

	const displayProps = useMemo(
		() => getDisplayProperties(event.meta, settings.frontmatterDisplayPropertiesUntracked),
		[event.meta, settings.frontmatterDisplayPropertiesUntracked]
	);

	const parentFolder = variant === "sidebar" ? getParentFolder(event.ref.filePath) : "";

	return (
		<div
			className={`${cls("untracked-item")} fc-event`}
			style={color ? ({ "--event-color": color } as CSSProperties) : undefined}
			data-testid={tid("untracked-item")}
			data-file-path={event.ref.filePath}
			onDoubleClick={(e) => {
				e.stopPropagation();
				onDoubleClick(event.ref.filePath);
			}}
		>
			<div className={cls("untracked-item-title")}>{removeZettelId(event.title)}</div>

			{parentFolder && (
				<div className={cls("untracked-item-folder")} data-testid={tid("untracked-item-folder")}>
					{parentFolder}
				</div>
			)}

			{displayProps.length > 0 && (
				<div className={cls("untracked-item-props")}>
					{displayProps.map(([key, value]) => (
						<span key={key} className={cls("untracked-item-prop")}>
							<span className={cls("prop-key")}>{key}: </span>
							<span
								className={cls("prop-value")}
								onPointerDown={(e) => e.stopPropagation()}
								onMouseDown={(e) => e.stopPropagation()}
								onTouchStart={(e) => e.stopPropagation()}
							>
								<PropertyValue value={value} linkClassName={cls("prop-link")} onLinkClick={onDismissHost} />
							</span>
						</span>
					))}
				</div>
			)}

			{(
				<button
					type="button"
					className={cls("untracked-item-stopwatch")}
					title="Start tracking"
					aria-label="Start tracking"
					data-testid={tid("untracked-item-start")}
					onPointerDown={(e) => e.stopPropagation()}
					onMouseDown={(e) => e.stopPropagation()}
					onTouchStart={(e) => e.stopPropagation()}
					onClick={(e) => {
						e.stopPropagation();
						onStartStopwatch(event);
					}}
				>
					▶
				</button>
			)}
		</div>
	);
});

/** Vault-relative folder holding the note, or "" for a note at the vault root. */
function getParentFolder(filePath: string): string {
	const lastSlash = filePath.lastIndexOf("/");
	return lastSlash === -1 ? "" : filePath.slice(0, lastSlash);
}
