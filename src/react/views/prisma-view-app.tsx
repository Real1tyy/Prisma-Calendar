import {
	createPageHeader,
	MountImperative,
	registerPageHeaderCommands,
	registerTabCommands,
	renderReactInHost,
	TabbedContainer,
	useApp,
	type PageHeaderHandle,
	type PageHeaderState,
	type TabbedContainerHandle,
	type TabbedContainerState,
	type TabDefinition,
	type TabEntry,
} from "@real1ty/obsidian-plugins-react";
import { DateTime } from "luxon";
import type { App, WorkspaceLeaf } from "obsidian";
import { createElement, memo, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { z } from "zod";

import { CalendarComponent } from "../../components/calendar-view";
import { cls, CSS_PREFIX } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import type CustomCalendarPlugin from "../../main";
import { getLeafContainerEl } from "../../utils/obsidian";
import type { ReflectionInterval } from "../../utils/reflection/reflection-navigation";
import { BundleContext } from "../contexts/bundle-context";
import { PluginContext } from "../contexts/plugin-context";
import { ActiveSessionIndicator } from "./active-session-indicator";
import { CapacityIndicator, type CapacityIndicatorHandle } from "./capacity-indicator";
import { DailyStatsTab, type DailyStatsTabHandle } from "./daily-stats-tab";
import { buildDashboardChildren } from "./dashboard-tab";
import { DualDailyTab, type DualDailyTabHandle } from "./dual-daily-tab";
import { GanttTab } from "./gantt-tab";
import { HeaderExpandChevron } from "./header-expand-chevron";
import { HeaderNavToggle, HeaderTabsToggle, HeaderToolbarToggle, TAB_BAR_COLLAPSE_STORAGE_KEY } from "./header-toggles";
import { HeatmapMonthlyStatsTab, type HeatmapMonthlyStatsTabHandle } from "./heatmap-monthly-stats-tab";
import { HeatmapTab, type HeatmapTabHandle } from "./heatmap-tab";
import { makeReactTab } from "./make-react-tab";
import { MonthlyCalendarStatsTab, type MonthlyCalendarStatsTabHandle } from "./monthly-calendar-stats-tab";
import { buildPageHeaderActions, DEFAULT_ORDERED_ACTION_IDS } from "./page-header-actions";
import { ReflectionTab, type ReflectionTabHandle } from "./reflection/reflection-tab";
import { TimelineTab } from "./timeline-tab";

const DEFAULT_VISIBLE_TAB_IDS: readonly string[] = [
	"calendar",
	"timeline",
	"heatmap",
	"gantt",
	"daily-stats",
	"monthly-calendar-stats",
	"dual-daily",
	"reflection",
	"dashboard",
];

// Every tab that shipped before saved layouts recorded `knownTabIds`. A layout
// saved earlier has seen these; any default-visible tab outside this list is
// new to it and gets appended. Never add a tab here — new tabs are detected.
const TABS_BEFORE_NEW_TAB_TRACKING: readonly string[] = [
	"calendar",
	"timeline",
	"heatmap",
	"gantt",
	"daily-stats",
	"monthly-calendar-stats",
	"dual-daily",
	"dashboard",
	"heatmap-monthly-stats",
];

export const PrismaViewRefSchema = z.object({
	calendarComponent: z.custom<CalendarComponent>().nullable(),
	tabbedHandle: z.custom<TabbedContainerHandle>().nullable(),
	pageHeaderHandle: z.custom<PageHeaderHandle>().nullable(),
	capacityIndicatorHandle: z.custom<CapacityIndicatorHandle>().nullable(),
	viewConfig: z.object({ displayText: z.string() }).nullable(),
});
export type PrismaViewRef = z.infer<typeof PrismaViewRefSchema>;

interface PrismaViewAppProps {
	plugin: CustomCalendarPlugin;
	bundle: CalendarBundle;
	leaf: WorkspaceLeaf;
	headerEl: HTMLElement;
	el: HTMLElement;
	viewRef: PrismaViewRef;
}

type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** Forwards arrow keys to a ref-held handle's methods. Skips undefined entries. */
function arrowKeyHandlers<H>(
	ref: RefObject<H | null>,
	kinds: Partial<Record<ArrowKey, (handle: H) => void>>
): NonNullable<TabDefinition["keyHandlers"]> {
	const out: Record<string, (e: KeyboardEvent) => void> = {};
	for (const key of Object.keys(kinds) as ArrowKey[]) {
		const fn = kinds[key];
		if (!fn) continue;
		out[key] = () => {
			const handle = ref.current;
			if (handle) fn(handle);
		};
	}
	return out;
}

interface TabHandleRefs {
	heatmap: RefObject<HeatmapTabHandle | null>;
	heatmapMonthly: RefObject<HeatmapMonthlyStatsTabHandle | null>;
	dailyStats: RefObject<DailyStatsTabHandle | null>;
	monthlyStats: RefObject<MonthlyCalendarStatsTabHandle | null>;
	dualDaily: RefObject<DualDailyTabHandle | null>;
	reflection: RefObject<ReflectionTabHandle | null>;
}

interface MountCtx {
	app: App;
	plugin: CustomCalendarPlugin;
	bundle: CalendarBundle;
	leaf: WorkspaceLeaf;
}

/** The interval the calendar tab shows — a day, week, month… — as wall-clock days. */
function calendarReflectionInterval(viewRef: PrismaViewRef): ReflectionInterval | null {
	const context = viewRef.calendarComponent?.getViewContext();
	if (!context) return null;
	const start = DateTime.fromJSDate(context.currentStart).toISODate();
	const end = DateTime.fromJSDate(context.currentEnd).toISODate();
	return start && end ? { start, end } : null;
}

function buildTabs(ctx: MountCtx, viewRef: PrismaViewRef, refs: TabHandleRefs): TabEntry[] {
	const { app, plugin, bundle, leaf } = ctx;
	const hostEl = getLeafContainerEl(leaf);
	const tabCtx = { app, plugin, bundle };

	const calendarTab: TabDefinition = {
		id: "calendar",
		label: "Calendar",
		icon: "calendar",
		content: createElement(MountImperative, {
			render: (tabEl) => {
				viewRef.calendarComponent = new CalendarComponent(app, bundle, tabEl, hostEl, leaf);
				viewRef.calendarComponent.load();
			},
			cleanup: () => {
				viewRef.calendarComponent?.unload();
				viewRef.calendarComponent = null;
			},
		}),
	};

	const dashboardChildren = buildDashboardChildren(app, bundle).map(
		(child): TabDefinition =>
			makeReactTab(tabCtx, {
				id: child.id,
				label: child.label,
				testId: `${CSS_PREFIX}${child.id}`,
				render: () => child.component(),
			})
	);

	return [
		calendarTab,
		makeReactTab(tabCtx, {
			id: "timeline",
			label: "Timeline",
			icon: "clock",
			testId: `${CSS_PREFIX}timeline-tab`,
			render: () => createElement(TimelineTab),
		}),
		makeReactTab(tabCtx, {
			id: "heatmap",
			label: "Heatmap",
			icon: "flame",
			testId: `${CSS_PREFIX}heatmap-tab`,
			keyHandlers: arrowKeyHandlers(refs.heatmap, {
				ArrowLeft: (h) => h.handleArrow("left"),
				ArrowRight: (h) => h.handleArrow("right"),
				ArrowUp: (h) => h.handleArrow("up"),
				ArrowDown: (h) => h.handleArrow("down"),
			}),
			render: () => createElement(HeatmapTab, { handleRef: refs.heatmap }),
		}),
		makeReactTab(tabCtx, {
			id: "gantt",
			label: "Gantt",
			icon: "gantt-chart",
			testId: `${CSS_PREFIX}gantt-tab`,
			render: () => createElement(GanttTab),
		}),
		makeReactTab(tabCtx, {
			id: "daily-stats",
			label: "Daily + Stats",
			icon: "bar-chart-3",
			testId: `${CSS_PREFIX}daily-stats-tab`,
			keyHandlers: arrowKeyHandlers(refs.dailyStats, {
				ArrowLeft: (h) => h.prev(),
				ArrowRight: (h) => h.next(),
			}),
			render: () => createElement(DailyStatsTab, { handleRef: refs.dailyStats }),
		}),
		makeReactTab(tabCtx, {
			id: "monthly-calendar-stats",
			label: "Monthly + Stats",
			icon: "calendar-range",
			testId: `${CSS_PREFIX}monthly-calendar-stats-tab`,
			keyHandlers: arrowKeyHandlers(refs.monthlyStats, {
				ArrowLeft: (h) => h.prev(),
				ArrowRight: (h) => h.next(),
			}),
			render: () => createElement(MonthlyCalendarStatsTab, { handleRef: refs.monthlyStats }),
		}),
		makeReactTab(tabCtx, {
			id: "dual-daily",
			label: "Dual Daily",
			icon: "columns-2",
			testId: `${CSS_PREFIX}dual-daily`,
			keyHandlers: arrowKeyHandlers(refs.dualDaily, {
				ArrowLeft: (h) => h.prev(),
				ArrowRight: (h) => h.next(),
			}),
			render: () => createElement(DualDailyTab, { handleRef: refs.dualDaily }),
		}),
		makeReactTab(tabCtx, {
			id: "reflection",
			label: "Reflection",
			icon: "book-open-text",
			testId: `${CSS_PREFIX}reflection-tab`,
			keyHandlers: arrowKeyHandlers(refs.reflection, {
				ArrowLeft: (h) => h.prev(),
				ArrowRight: (h) => h.next(),
			}),
			render: () =>
				createElement(ReflectionTab, {
					handleRef: refs.reflection,
					calendarInterval: () => calendarReflectionInterval(viewRef),
				}),
		}),
		{
			id: "dashboard",
			label: "Dashboard",
			icon: "layout-dashboard",
			children: dashboardChildren,
		},
		makeReactTab(tabCtx, {
			id: "heatmap-monthly-stats",
			label: "Heatmap Monthly + Stats",
			icon: "flame",
			testId: `${CSS_PREFIX}heatmap-monthly-stats-tab`,
			keyHandlers: arrowKeyHandlers(refs.heatmapMonthly, {
				ArrowLeft: (h) => h.handleArrow("left"),
				ArrowRight: (h) => h.handleArrow("right"),
				ArrowUp: (h) => h.handleArrow("up"),
				ArrowDown: (h) => h.handleArrow("down"),
			}),
			render: () => createElement(HeatmapMonthlyStatsTab, { handleRef: refs.heatmapMonthly }),
		}),
	];
}

interface SetupTabbedContainerCtx {
	el: HTMLElement;
	headerEl: HTMLElement;
	titleContainer: HTMLElement | null;
	mountCtx: MountCtx;
	viewRef: PrismaViewRef;
	refs: TabHandleRefs;
}

function setupTabbedContainer({
	el,
	headerEl,
	titleContainer,
	mountCtx,
	viewRef,
	refs,
}: SetupTabbedContainerCtx): () => void {
	const { app, plugin, bundle } = mountCtx;
	const tabs = buildTabs(mountCtx, viewRef, refs);
	const savedState = bundle.settingsStore.currentSettings.activeTab;
	const defaultState: TabbedContainerState = { visibleTabIds: [...DEFAULT_VISIBLE_TAB_IDS] };

	const tabbedHandleRef: { current: TabbedContainerHandle | null } = {
		get current() {
			return viewRef.tabbedHandle;
		},
		set current(value: TabbedContainerHandle | null) {
			viewRef.tabbedHandle = value;
		},
	};

	// Never mount straight into `el`: the outer root hosting PrismaViewApp already owns it.
	const unmount = renderReactInHost(
		el,
		createElement(TabbedContainer, {
			tabs,
			cssPrefix: CSS_PREFIX,
			tabBarContainer: headerEl,
			...(titleContainer ? { tabBarInsertBefore: titleContainer } : {}),
			editable: true,
			// The calendar toolbar owns the mobile tabs affordance (its own "Tabs"
			// button drives the handle), so the container must not render a second
			// chip above the header.
			showMobileTabBarToggle: false,
			tabBarCollapseStorageKey: TAB_BAR_COLLAPSE_STORAGE_KEY,
			app,
			...(savedState ? { currentState: savedState } : {}),
			defaults: defaultState,
			baselineTabIds: TABS_BEFORE_NEW_TAB_TRACKING,
			onStateChange: (state) => {
				void bundle.settingsStore.updateSettings((s) => ({ ...s, activeTab: state }));
				const handle = tabbedHandleRef.current;
				if (handle) tabCommandUpdater.updateLabels(handle.getVisibleLabels());
				window.requestAnimationFrame(() => bundle.refreshUntrackedSidebar());
			},
			// First activation mounts the tab, which syncs itself; later ones land here.
			onTabChange: (tabId) => {
				if (tabId === "reflection") refs.reflection.current?.syncToCalendar();
				// Defer past React's DOM commit so `.prisma-tab-panel-hidden` is updated
				// before `untrackedSidebarRule` inspects mounted calendar grids.
				window.requestAnimationFrame(() => bundle.refreshUntrackedSidebar());
			},
			handleRef: tabbedHandleRef,
		}),
		app,
		{ cssPrefix: CSS_PREFIX, hostClass: cls("tabbed-host") }
	);

	const tabCommandUpdater = registerTabCommands(
		plugin,
		"prisma-calendar",
		"Prisma Calendar",
		() => tabbedHandleRef.current,
		tabs.map((t) => t.label)
	);

	return () => {
		unmount();
		tabbedHandleRef.current = null;
	};
}

/** Mounts a header widget into its own host inside the view title, under the plugin + bundle contexts. */
function mountTitleWidget(
	titleContainer: HTMLElement,
	mountCtx: MountCtx,
	hostClass: string,
	widget: ReactNode
): () => void {
	const { app, plugin, bundle } = mountCtx;
	return renderReactInHost(
		titleContainer,
		<PluginContext value={plugin}>
			<BundleContext value={bundle}>{widget}</BundleContext>
		</PluginContext>,
		app,
		{ cssPrefix: CSS_PREFIX, hostClass }
	);
}

function setupTitleWidgets(titleContainer: HTMLElement, mountCtx: MountCtx, viewRef: PrismaViewRef): () => void {
	const teardowns = [
		mountTitleWidget(
			titleContainer,
			mountCtx,
			cls("capacity-indicator-host"),
			<CapacityIndicator
				ref={(handle: CapacityIndicatorHandle | null) => {
					viewRef.capacityIndicatorHandle = handle;
				}}
			/>
		),
		mountTitleWidget(titleContainer, mountCtx, cls("active-session-indicator-host"), <ActiveSessionIndicator />),
		mountTitleWidget(
			titleContainer,
			mountCtx,
			cls("header-expand-chevron-host"),
			<HeaderExpandChevron onExpand={() => viewRef.calendarComponent?.expandHeader()} />
		),
		mountTitleWidget(titleContainer, mountCtx, cls("header-toggle-host"), <HeaderToolbarToggle />),
		mountTitleWidget(titleContainer, mountCtx, cls("header-toggle-host"), <HeaderNavToggle />),
		mountTitleWidget(titleContainer, mountCtx, cls("header-toggle-host"), <HeaderTabsToggle />),
	];
	return () => {
		for (const teardown of teardowns) teardown();
		viewRef.capacityIndicatorHandle = null;
	};
}

function setupPageHeader(mountCtx: MountCtx, viewRef: PrismaViewRef): () => void {
	const { app, plugin, bundle, leaf } = mountCtx;
	const savedState = bundle.settingsStore.currentSettings.pageHeaderState;
	const factoryDefault: PageHeaderState = { visibleActionIds: DEFAULT_ORDERED_ACTION_IDS };
	const handle = createPageHeader({
		actions: buildPageHeaderActions(app),
		cssPrefix: CSS_PREFIX,
		app,
		editable: true,
		...(savedState ? { currentState: savedState } : {}),
		defaults: factoryDefault,
		onStateChange: (state) => {
			void bundle.settingsStore.updateSettings((s) => ({ ...s, pageHeaderState: state }));
		},
	});
	viewRef.pageHeaderHandle = handle;
	handle.apply(leaf);
	registerPageHeaderCommands(plugin, "prisma-calendar", "Prisma Calendar", handle);
	return () => handle.destroy();
}

export const PrismaViewApp = memo(function PrismaViewApp({
	plugin,
	bundle,
	leaf,
	headerEl,
	el,
	viewRef,
}: PrismaViewAppProps) {
	const app = useApp();
	const heatmapRef = useRef<HeatmapTabHandle>(null);
	const heatmapMonthlyRef = useRef<HeatmapMonthlyStatsTabHandle>(null);
	const dailyStatsRef = useRef<DailyStatsTabHandle>(null);
	const monthlyStatsRef = useRef<MonthlyCalendarStatsTabHandle>(null);
	const dualDailyRef = useRef<DualDailyTabHandle>(null);
	const reflectionRef = useRef<ReflectionTabHandle>(null);

	useEffect(() => {
		const titleContainer = headerEl.querySelector<HTMLElement>(".view-header-title-container") ?? null;
		const refs: TabHandleRefs = {
			heatmap: heatmapRef,
			heatmapMonthly: heatmapMonthlyRef,
			dailyStats: dailyStatsRef,
			monthlyStats: monthlyStatsRef,
			dualDaily: dualDailyRef,
			reflection: reflectionRef,
		};
		const mountCtx: MountCtx = { app, plugin, bundle, leaf };

		const teardownTabs = setupTabbedContainer({
			el,
			headerEl,
			titleContainer,
			mountCtx,
			viewRef,
			refs,
		});
		const teardownTitleWidgets = titleContainer ? setupTitleWidgets(titleContainer, mountCtx, viewRef) : null;
		const teardownPageHeader = setupPageHeader(mountCtx, viewRef);

		return () => {
			viewRef.calendarComponent?.unload();
			viewRef.calendarComponent = null;
			teardownTitleWidgets?.();
			teardownPageHeader();
			viewRef.pageHeaderHandle = null;
			teardownTabs();
			viewRef.tabbedHandle = null;
		};
	}, [el, headerEl, plugin, app, bundle, leaf, viewRef]);

	return null;
});
