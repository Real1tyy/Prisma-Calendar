import { Draggable } from "@fullcalendar/interaction";
import { includesFolded, type ColorEvaluator } from "@real1ty/obsidian-plugins";
import {
	MOBILE_MEDIA_QUERY,
	ObsidianIcon,
	PropertyValue,
	shouldAutoFocus,
	useApp,
	useColorEvaluator,
	useMediaQuery,
	useObservable,
	useSettingsFields,
	useSubscription,
	VirtualList,
} from "@real1ty/obsidian-plugins-react";
import {
	memo,
	useCallback,
	useDeferredValue,
	useEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
} from "react";
import { debounceTime, type Observable } from "rxjs";

import { cls, tid } from "../../constants";
import { openCreateUntrackedEventModal } from "../../core/api/modal-actions";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { updateFrontmatter } from "../../core/commands";
import { MinimizedModalManager } from "../../core/minimized-modal-manager";
import type { ParsedEvent } from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import {
	moveMirrorToMainView,
	remeasureExternalDropTargets,
	supportPhoneSidebarView,
} from "../../utils/calendar/external-drop-targets";
import { removeZettelId } from "../../utils/events/zettel-id";
import { normalizeFrontmatterForColorEvaluation } from "../../utils/filters/expressions";
import { getDisplayProperties } from "../../utils/frontmatter/display";
import {
	encodeGroupValue,
	groupLabel,
	groupUntrackedEvents,
	UNTRACKED_GROUP_ATTR,
	type UntrackedGroupValue,
} from "../../utils/untracked-groups";
import { useUntrackedDragOut, type CalendarDropTargets } from "./hooks/use-untracked-drag-out";
import { useUntrackedGroupDrag } from "./hooks/use-untracked-group-drag";

const REFRESH_DEBOUNCE_MS = 300;
const ITEM_ESTIMATE_PX = 84;
/** The selected-tab key for "every group". Group keys are encoded property values, which never contain NUL. */
const ALL_TAB = "\u0000all";
/** Everything FullCalendar can drag out of the panel: rows, and the headers of non-empty groups. */
const DRAGGABLE_SELECTOR = `.${cls("untracked-item")}, .${cls("untracked-group-header")}[data-group-file-paths]`;

export interface UntrackedEventsPanelProps {
	bundle: CalendarBundle;
	/** Emits when the user navigated to the panel on purpose; the search box takes focus. */
	focus$: Observable<void>;
}

/** Case- and accent-insensitive title match, ignoring the ZettelID; an empty query matches everything. */
function matchesTitle(query: string): (event: ParsedEvent) => boolean {
	const lower = query.trim().toLowerCase();
	return (e) => !lower || includesFolded(removeZettelId(e.title), lower);
}

/**
 * The untracked-events list: create button, search, virtualized rows, colour
 * evaluation, display properties, start-tracking, and the FullCalendar
 * `Draggable` registration that makes rows droppable onto the grid. Rendered
 * in the calendar's sidebar tab. See [[spec-untracked-events-sidebar-panel]].
 */
export const UntrackedEventsPanel = memo(function UntrackedEventsPanel({ bundle, focus$ }: UntrackedEventsPanelProps) {
	const app = useApp();
	const [searchQuery, setSearchQuery] = useState("");
	const [settings] = useSettingsFields(bundle.settingsStore, [
		"colorRules",
		"frontmatterDisplayPropertiesUntracked",
		"untrackedGroupByProperty",
		"untrackedGroupValues",
		"untrackedShowEmptyNoValueGroup",
	]);
	const deferredQuery = useDeferredValue(searchQuery);
	const [allEvents, setAllEvents] = useState<ParsedEvent[]>(() => bundle.untrackedEventStore.getUntrackedEvents());

	const panelRef = useRef<HTMLDivElement>(null);
	const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
	const locked = useObservable(bundle.untrackedDrag.locked$, bundle.untrackedDrag.locked);
	const searchRef = useRef<HTMLInputElement>(null);
	useSubscription(focus$, () => {
		if (shouldAutoFocus("desktop")) searchRef.current?.focus();
	});
	const colorEvaluator = useColorEvaluator<SingleCalendarConfig>(bundle.settingsStore.settings$);

	const untrackedChanges$ = useMemo(
		() => bundle.untrackedEventStore.changes$.pipe(debounceTime(REFRESH_DEBOUNCE_MS)),
		[bundle]
	);
	useSubscription(untrackedChanges$, () => {
		setAllEvents(bundle.untrackedEventStore.getUntrackedEvents());
	});

	const matchesQuery = useMemo(() => matchesTitle(deferredQuery), [deferredQuery]);
	const filteredEvents = useMemo(() => allEvents.filter(matchesQuery), [allEvents, matchesQuery]);

	const groupBy = settings.untrackedGroupByProperty.trim();
	const grouped = groupBy !== "";
	// Groups come from every event, so a search narrows each group's rows (and count)
	// rather than regrouping; `visibleGroups` then drops the ones left empty.
	const groups = useMemo(
		() =>
			grouped
				? groupUntrackedEvents(allEvents, groupBy, settings.untrackedGroupValues, {
						showEmptyNoValueGroup: settings.untrackedShowEmptyNoValueGroup,
					}).map((g) => ({
						key: encodeGroupValue(g.value),
						value: g.value,
						label: groupLabel(g.value, groupBy),
						events: g.events.filter(matchesQuery),
					}))
				: [],
		[grouped, allEvents, groupBy, settings.untrackedGroupValues, settings.untrackedShowEmptyNoValueGroup, matchesQuery]
	);
	const [selectedTab, setSelectedTab] = useState(ALL_TAB);
	const activeTab = groups.some((g) => g.key === selectedTab) ? selectedTab : ALL_TAB;
	const searching = deferredQuery.trim() !== "";
	// While searching, only groups with a match are offered — plus the open tab,
	// so typing never yanks the user back to All.
	const visibleGroups = useMemo(
		() => (searching ? groups.filter((g) => g.events.length > 0 || g.key === selectedTab) : groups),
		[searching, groups, selectedTab]
	);
	const [groupQueries, setGroupQueries] = useState<ReadonlyMap<string, string>>(() => new Map());
	const setGroupQuery = useCallback(
		(key: string, query: string) =>
			setGroupQueries((prev) => {
				const next = new Map(prev);
				if (query) next.set(key, query);
				else next.delete(key);
				return next;
			}),
		[]
	);
	const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
	const toggleGroup = useCallback(
		(key: string) =>
			setCollapsed((prev) => {
				const next = new Set(prev);
				if (next.has(key)) next.delete(key);
				else next.add(key);
				return next;
			}),
		[]
	);
	const allCollapsed = groups.length > 0 && groups.every((g) => collapsed.has(g.key));
	const toggleAll = useCallback(
		() => setCollapsed(allCollapsed ? new Set() : new Set(groups.map((g) => g.key))),
		[allCollapsed, groups]
	);

	const handleGroupDrop = useCallback(
		(filePath: string, value: UntrackedGroupValue) => {
			// Optimistically move the item in local state so it jumps straight into
			// the target group without waiting on disk writes or REFRESH_DEBOUNCE_MS.
			setAllEvents((prev) =>
				prev.map((ev) => {
					if (ev.ref.filePath !== filePath) return ev;
					const nextMeta = { ...ev.meta };
					if (value === null) {
						Reflect.deleteProperty(nextMeta, groupBy);
					} else {
						nextMeta[groupBy] = value;
					}
					return { ...ev, meta: nextMeta };
				})
			);
			const command = updateFrontmatter(bundle, filePath, new Map([[groupBy, value]]));
			void Promise.resolve(bundle.commandManager.executeCommand(command)).catch(() => {
				setAllEvents(bundle.untrackedEventStore.getUntrackedEvents());
			});
		},
		[bundle, groupBy]
	);
	const calendarDragActive = useObservable(bundle.untrackedDrag.calendarDrag$, false);
	const draggableRef = useRef<Draggable | null>(null);
	const isRowPickedUp = useCallback(() => draggableRef.current?.dragging.isDragging ?? false, []);
	const getCalendarDragTarget = useCallback(() => bundle.untrackedDrag.calendarDragTarget, [bundle]);
	const dropTarget = useUntrackedGroupDrag(panelRef, {
		rowSelector: `.${cls("untracked-item")}`,
		enabled: grouped,
		onDrop: handleGroupDrop,
		calendarDragActive,
		isRowPickedUp,
		getCalendarDragTarget,
	});
	const calendarDropTargets = useMemo<CalendarDropTargets>(
		() => ({
			remeasure: (x, y, isTouch) => {
				if (draggableRef.current) remeasureExternalDropTargets(draggableRef.current, x, y, isTouch);
			},
			enterMainView: () => {
				if (draggableRef.current) moveMirrorToMainView(draggableRef.current);
			},
		}),
		[]
	);
	useUntrackedDragOut(
		panelRef,
		DRAGGABLE_SELECTOR,
		bundle.calendarId,
		bundle.untrackedDrag,
		isMobile,
		calendarDropTargets
	);
	useEffect(() => bundle.untrackedDrag.attachPanel(panelRef.current), [bundle]);

	useEffect(() => {
		const panelEl = panelRef.current;
		if (!panelEl) return;
		const draggable = new Draggable(panelEl, {
			itemSelector: DRAGGABLE_SELECTOR,
			eventData: (eventEl) => {
				const groupPathsAttr = eventEl.getAttribute("data-group-file-paths");
				if (groupPathsAttr) {
					const labelEl = eventEl.querySelector(`.${cls("untracked-group-label")}`);
					const title = labelEl?.textContent || "Group";
					return {
						title,
						extendedProps: { groupFilePaths: groupPathsAttr, isUntrackedDrop: true },
					};
				}
				const filePath = eventEl.getAttribute("data-file-path");
				const titleEl = eventEl.querySelector(`.${cls("untracked-item-title")}`);
				const title = titleEl?.textContent || "Untitled";
				return {
					title,
					extendedProps: { filePath, isUntrackedDrop: true },
				};
			},
		});
		draggableRef.current = draggable;
		const stopPhoneSupport = supportPhoneSidebarView(draggable, panelEl);
		return () => {
			draggableRef.current = null;
			stopPhoneSupport();
			draggable.destroy();
		};
	}, []);

	const handleCreate = useCallback(() => {
		openCreateUntrackedEventModal(bundle.plugin);
	}, [bundle]);

	const handleStartStopwatch = useCallback(
		(event: ParsedEvent) => {
			MinimizedModalManager.startStopwatchSession(app, bundle, {
				title: removeZettelId(event.title),
				start: new Date(),
				allDay: false,
				extendedProps: { filePath: event.ref.filePath },
			});
		},
		[app, bundle]
	);

	const handleDoubleClick = useCallback(
		(filePath: string) => void app.workspace.openLinkText(filePath, "", false),
		[app]
	);

	const renderItem = useCallback(
		(event: ParsedEvent) => (
			<UntrackedEventItem
				event={event}
				settings={settings}
				colorEvaluator={colorEvaluator}
				onStartStopwatch={handleStartStopwatch}
				onDoubleClick={handleDoubleClick}
			/>
		),
		[settings, colorEvaluator, handleStartStopwatch, handleDoubleClick]
	);

	const getKey = useCallback((event: ParsedEvent) => event.ref.filePath, []);

	return (
		<div ref={panelRef} className={cls("untracked-panel")}>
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
					ref={searchRef}
					type="text"
					className={cls("untracked-panel-search-input")}
					placeholder="Search untracked events..."
					value={searchQuery}
					onChange={(e) => setSearchQuery(e.target.value)}
					onClick={(e) => e.stopPropagation()}
					data-testid={tid("untracked-search")}
				/>
				{grouped && activeTab === ALL_TAB && groups.length > 0 && (
					<button
						type="button"
						className={cls("untracked-groups-toggle-all")}
						data-testid={tid("untracked-groups-toggle-all")}
						aria-label={allCollapsed ? "Expand all" : "Collapse all"}
						title={allCollapsed ? "Expand all" : "Collapse all"}
						onClick={(e) => {
							e.stopPropagation();
							toggleAll();
						}}
					>
						<ObsidianIcon icon={allCollapsed ? "chevrons-up-down" : "chevrons-down-up"} />
					</button>
				)}
				{isMobile && (
					<label
						className={cls("untracked-lock")}
						title="While locked, carrying an event to this side opens the sidebar instead of changing the week"
					>
						<input
							type="checkbox"
							checked={locked}
							onChange={(e) => bundle.untrackedDrag.setLocked(e.target.checked)}
							onClick={(e) => e.stopPropagation()}
							data-testid={tid("untracked-lock")}
						/>
						Lock
					</label>
				)}
			</div>

			{grouped && (
				<div className={cls("untracked-group-tabs")} role="tablist" data-testid={tid("untracked-group-tabs")}>
					<GroupTab
						label="All"
						count={filteredEvents.length}
						active={activeTab === ALL_TAB}
						onSelect={() => setSelectedTab(ALL_TAB)}
					/>
					{visibleGroups.map((g) => (
						<GroupTab
							key={g.key}
							groupKey={g.key}
							label={g.label}
							count={g.events.length}
							active={activeTab === g.key}
							dropTarget={dropTarget === g.key}
							onSelect={() => setSelectedTab(g.key)}
						/>
					))}
				</div>
			)}

			{!grouped && (
				<EventList
					events={filteredEvents}
					emptyText={allEvents.length === 0 ? "No untracked events" : "No events match your search"}
					renderItem={renderItem}
					getKey={getKey}
				/>
			)}

			{grouped && activeTab !== ALL_TAB && (
				<div
					className={cls("untracked-group-pane")}
					{...{ [UNTRACKED_GROUP_ATTR]: activeTab }}
					data-testid={tid("untracked-group-pane")}
				>
					<EventList
						events={groups.find((g) => g.key === activeTab)?.events ?? []}
						emptyText="Drop events here"
						renderItem={renderItem}
						getKey={getKey}
					/>
				</div>
			)}

			{grouped && activeTab === ALL_TAB && (
				<div className={cls("untracked-group-list")}>
					{visibleGroups.map((g) => (
						<GroupSection
							key={g.key}
							groupKey={g.key}
							label={g.label}
							events={g.events}
							collapsed={collapsed.has(g.key)}
							query={groupQueries.get(g.key) ?? ""}
							onQueryChange={setGroupQuery}
							dropTarget={dropTarget === g.key}
							onToggle={toggleGroup}
							renderItem={renderItem}
						/>
					))}
				</div>
			)}
		</div>
	);
});

interface EventListProps {
	events: ParsedEvent[];
	emptyText: string;
	renderItem: (event: ParsedEvent) => ReactNode;
	getKey: (event: ParsedEvent) => string;
}

function EventList({ events, emptyText, renderItem, getKey }: EventListProps) {
	if (events.length === 0) {
		return (
			<div className={cls("untracked-panel-list")}>
				<div className={cls("untracked-panel-empty")}>{emptyText}</div>
			</div>
		);
	}
	return (
		<VirtualList
			items={events}
			estimateSize={ITEM_ESTIMATE_PX}
			renderItem={renderItem}
			getKey={getKey}
			className={cls("untracked-panel-list")}
			style={{ flex: 1, minHeight: 0, overflow: "hidden auto" }}
		/>
	);
}

interface GroupTabProps {
	label: string;
	count: number;
	active: boolean;
	/** Absent on "All", which is not a drop target. */
	groupKey?: string;
	dropTarget?: boolean;
	onSelect: () => void;
}

function GroupTab({ label, count, active, groupKey, dropTarget = false, onSelect }: GroupTabProps) {
	return (
		<button
			type="button"
			role="tab"
			aria-selected={active}
			className={cls(
				"untracked-group-tab",
				active ? "untracked-group-tab-active" : "",
				dropTarget ? "untracked-group-drop-target" : ""
			)}
			{...(groupKey === undefined ? {} : { [UNTRACKED_GROUP_ATTR]: groupKey })}
			data-testid={tid("untracked-group-tab")}
			onClick={onSelect}
		>
			{label}
			<span className={cls("untracked-group-count")}>{count}</span>
		</button>
	);
}

interface GroupSectionProps {
	groupKey: string;
	label: string;
	events: ParsedEvent[];
	collapsed: boolean;
	/** This section's own filter, applied on top of the panel's search. */
	query: string;
	onQueryChange: (key: string, query: string) => void;
	dropTarget: boolean;
	onToggle: (key: string) => void;
	renderItem: (event: ParsedEvent) => ReactNode;
}

const GroupSection = memo(function GroupSection({
	groupKey,
	label,
	events,
	collapsed,
	query,
	onQueryChange,
	dropTarget,
	onToggle,
	renderItem,
}: GroupSectionProps) {
	const shown = useMemo(() => (query ? events.filter(matchesTitle(query)) : events), [events, query]);
	return (
		<section
			className={cls("untracked-group", dropTarget ? "untracked-group-drop-target" : "")}
			{...{ [UNTRACKED_GROUP_ATTR]: groupKey }}
			data-testid={tid("untracked-group")}
		>
			<div className={cls("untracked-group-header-row")}>
				<button
					type="button"
					className={cls("untracked-group-header")}
					aria-expanded={!collapsed}
					data-testid={tid("untracked-group-header")}
					data-group-file-paths={shown.length > 0 ? JSON.stringify(shown.map((e) => e.ref.filePath)) : undefined}
					onClick={() => onToggle(groupKey)}
				>
					<ObsidianIcon
						icon={collapsed ? "chevron-right" : "chevron-down"}
						className={cls("untracked-group-chevron")}
					/>
					<span className={cls("untracked-group-label")}>{label}</span>
					<span className={cls("untracked-group-count")} data-testid={tid("untracked-group-count")}>
						{shown.length}
					</span>
				</button>
				{!collapsed && (
					<input
						type="search"
						className={cls("untracked-group-search")}
						placeholder="Filter…"
						aria-label={`Filter ${label}`}
						value={query}
						onChange={(e) => onQueryChange(groupKey, e.target.value)}
						onClick={(e) => e.stopPropagation()}
						data-testid={tid("untracked-group-search")}
					/>
				)}
			</div>
			{!collapsed && (
				<div className={cls("untracked-group-items")}>
					{shown.length === 0 ? (
						<div className={cls("untracked-panel-empty")}>
							{events.length > 0 ? "No events match this filter" : "Drop events here"}
						</div>
					) : (
						shown.map((event) => <div key={event.ref.filePath}>{renderItem(event)}</div>)
					)}
				</div>
			)}
		</section>
	);
});

type UntrackedEventItemSettings = Pick<SingleCalendarConfig, "colorRules" | "frontmatterDisplayPropertiesUntracked">;

interface UntrackedEventItemProps {
	event: ParsedEvent;
	settings: UntrackedEventItemSettings;
	colorEvaluator: ColorEvaluator<SingleCalendarConfig>;
	onStartStopwatch: (event: ParsedEvent) => void;
	onDoubleClick: (filePath: string) => void;
}

const UntrackedEventItem = memo(function UntrackedEventItem({
	event,
	settings,
	colorEvaluator,
	onStartStopwatch,
	onDoubleClick,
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

	const parentFolder = getParentFolder(event.ref.filePath);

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
								<PropertyValue value={value} linkClassName={cls("prop-link")} />
							</span>
						</span>
					))}
				</div>
			)}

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
		</div>
	);
});

/** Vault-relative folder holding the note, or "" for a note at the vault root. */
function getParentFolder(filePath: string): string {
	const lastSlash = filePath.lastIndexOf("/");
	return lastSlash === -1 ? "" : filePath.slice(0, lastSlash);
}
