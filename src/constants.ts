import { buildUtmUrl, createCssUtils, type LeafPlacement } from "@real1ty/obsidian-plugins";

/** Obsidian plugin id (matches manifest) — used for full command palette ids. */
export const PRISMA_CALENDAR_PLUGIN_ID = "prisma-calendar" as const;

/** Base URL of the public Prisma Calendar documentation site (Docusaurus, custom domain). */
export const DOCS_BASE_URL = "https://prisma-calendar.matejvavroproductivity.com" as const;

/** Build a docs-site URL from a leading-slash path, e.g. `docsUrl("/features/free-vs-pro")`. */
export const docsUrl = (path = ""): string => `${DOCS_BASE_URL}${path}`;

// The real brand raster — the same `docs-site/static/brand/prisma_logo.png` the docs
// site, the README and showrunner's release cards use — served from the deployed docs
// site rather than inlined: base64 would add ~476 KB to a main.js already near Obsidian
// Sync Standard's 5 MB cap. The Pro feature previews are served the same way.
export const PRISMA_LOGO_SRC = `${DOCS_BASE_URL}/brand/prisma_logo.png`;

/**
 * Build a UTM-tracked docs-site link for a Settings-tab affordance. Binds the
 * plugin slug + `plugin`/`settings` UTM so callers pass only the doc `path` and
 * a short `content` tag (the settings element clicked) — keeps every settings →
 * docs link consistent without repeating the slug/source/medium boilerplate.
 */
export const settingsDocUrl = (path: string, content: string): string =>
	buildUtmUrl(docsUrl(path), PRISMA_CALENDAR_PLUGIN_ID, "plugin", "settings", content);

type ScreamingToKebab<S extends string> = S extends `${infer A}_${infer B}`
	? `${Lowercase<A>}-${ScreamingToKebab<B>}`
	: Lowercase<S>;

/**
 * Authoritative list of every palette command key. `PRISMA_PALETTE_COMMANDS`
 * in `./commands` is type-checked against this tuple so the two cannot drift.
 *
 * Lives here (not in `./commands`) to keep these ids importable from settings
 * and header-action modules without dragging in the heavy command handler
 * graph — which would trigger a circular import via `./core`.
 */
export const COMMAND_KEYS = [
	"CREATE_EVENT",
	"CREATE_EVENT_WITH_STOPWATCH",
	"CREATE_UNTRACKED_EVENT",
	"EDIT_CURRENT_NOTE_AS_EVENT",
	"ADD_ZETTEL_ID_TO_CURRENT_NOTE",
	"DUPLICATE_CURRENT_EVENT",
	"EDIT_LAST_FOCUSED_EVENT",
	"SET_LAST_FOCUSED_EVENT_START_TO_NOW",
	"SET_LAST_FOCUSED_EVENT_END_TO_NOW",
	"FILL_LAST_FOCUSED_EVENT_START_FROM_PREVIOUS",
	"FILL_LAST_FOCUSED_EVENT_END_FROM_NEXT",
	"SHOW_SKIPPED_EVENTS",
	"SHOW_RECURRING_EVENTS",
	"SHOW_FILTERED_EVENTS",
	"SHOW_UNTRACKED_EVENTS",
	"GLOBAL_SEARCH",
	"FOCUS_SEARCH",
	"FOCUS_EXPRESSION_FILTER",
	"OPEN_FILTER_PRESET_SELECTOR",
	"UNDO",
	"REDO",
	"SHOW_HISTORY",
	"TOGGLE_BATCH_SELECTION",
	"BATCH_SELECT_ALL",
	"BATCH_CLEAR_SELECTION",
	"BATCH_DUPLICATE_SELECTION",
	"BATCH_DELETE_SELECTION",
	"BATCH_SKIP_SELECTION",
	"BATCH_OPEN_SELECTION",
	"BATCH_CLONE_NEXT_WEEK",
	"BATCH_CLONE_PREV_WEEK",
	"BATCH_MOVE_NEXT_WEEK",
	"BATCH_MOVE_PREV_WEEK",
	"BATCH_MARK_AS_DONE",
	"BATCH_MARK_AS_NOT_DONE",
	"BATCH_ASSIGN_CATEGORIES",
	"BATCH_UPDATE_FRONTMATTER",
	"OPEN_CURRENT_NOTE_IN_CALENDAR",
	"SHOW_DAILY_STATS",
	"SHOW_WEEKLY_STATS",
	"SHOW_MONTHLY_STATS",
	"SHOW_ALLTIME_STATS",
	"REFRESH_CALENDAR",
	"HIGHLIGHT_EVENTS_WITHOUT_CATEGORIES",
	"HIGHLIGHT_EVENTS_WITH_CATEGORY",
	"RESTORE_MINIMIZED_MODAL",
	"ASSIGN_CATEGORIES_MINIMIZED_MODAL",
	"EXPORT_CALENDAR_ICS",
	"IMPORT_CALENDAR_ICS",
	"SYNC_CALDAV",
	"SYNC_ICS_SUBSCRIPTIONS",
	"NAVIGATE_BACK",
	"NAVIGATE_FORWARD",
	"SHOW_INTERVAL_BASES",
	"SCROLL_TO_NOW",
	"GO_TO_TODAY",
	"GO_TO_DATE",
	"SHOW_ALL_EVENTS_TIMELINE",
	"SHOW_ALL_EVENTS_HEATMAP",
	"OPEN_AI_CHAT",
	"OPEN_LOGS",
	"TOGGLE_PREREQUISITE_CONNECTIONS",
	"TRIGGER_CURRENT_EVENT_STOPWATCH",
	"RESTORE_TIME_TRACKING_SESSION",
	"OPEN_PRISMA_DATA_FILE",
	"NORMALIZE_PROPERTY_ORDER",
	"START_TUTORIAL",
	"SEND_FEEDBACK",
	"REPORT_A_BUG",
	"SCREENSHOT_AND_REPORT_A_BUG",
	"RESTORE_FEEDBACK_REPORT",
	"CAPTURE_INTO_FEEDBACK_REPORT",
	"OPEN_DOCTOR",
] as const;

export type CommandKey = (typeof COMMAND_KEYS)[number];

export const COMMAND_IDS = Object.fromEntries(
	COMMAND_KEYS.map((key) => [key, key.toLowerCase().replace(/_/g, "-")])
) as {
	readonly [K in CommandKey]: ScreamingToKebab<K>;
};

export const FULL_COMMAND_IDS = Object.fromEntries(
	Object.entries(COMMAND_IDS).map(([key, value]) => [key, `${PRISMA_CALENDAR_PLUGIN_ID}:${value}`])
) as {
	[K in CommandKey]: `${typeof PRISMA_CALENDAR_PLUGIN_ID}:${(typeof COMMAND_IDS)[K]}`;
};

export const CSS_PREFIX = "prisma-";

export const { cls, addCls, removeCls, toggleCls, hasCls, tid } = createCssUtils(CSS_PREFIX);

const CALENDAR_VIEW_TYPE = "custom-calendar-view";

export function getCalendarViewType(calendarId: string): string {
	return `${CALENDAR_VIEW_TYPE}-${calendarId}`;
}

/** Workspace view type of the calendar's untracked-events sidebar leaf. */
export function getUntrackedSidebarViewType(calendarId: string): string {
	return `${getCalendarViewType(calendarId)}-untracked`;
}

/** Map the per-calendar `untrackedSidebarPlacement` setting onto a workspace leaf placement. */
export function toSidebarLeafPlacement(placement: "left" | "right"): LeafPlacement {
	return placement === "left" ? "left-sidebar" : "right-sidebar";
}

// Concurrency control for parallel file processing
// Higher values = faster initial scan but more memory/CPU usage
export const SCAN_CONCURRENCY = 10;

// Interval for periodic scan that marks past events as done (5 minutes)
export const MARK_DONE_SCAN_INTERVAL_MS = 5 * 60 * 1000;

// Custom namespace UUID for Prisma Calendar events
// This ensures our event IDs are unique to this application
export const PRISMA_CALENDAR_NAMESPACE = "a8f9e6d4-7c2b-4e1a-9f3d-5b8c1a2e4d6f";

export const PROPAGATION_DEBOUNCE_MS = 3000;

export const DEFAULT_CATEGORY_PROP = "Category";
export const DEFAULT_EVENT_COLOR = "hsl(270, 70%, 50%)";
export const DEFAULT_CONNECTION_COLOR = "#7c3aed";
export const DEFAULT_CONNECTION_STROKE_WIDTH = 3;
export const DEFAULT_CONNECTION_ARROW_SIZE = 12;

/**
 * File-path attribute the connection renderer resolves arrow endpoints against.
 * Stamped on the event's *content* node (re-rendered on every update) rather
 * than the harness element (tagged once in `eventDidMount`, which FullCalendar
 * does not re-run when it recycles a pooled tile for a different event — that
 * leaves the harness `data-event-file-path` stale and mis-anchors arrows). The
 * content node always reflects the event currently shown, so it is the safe
 * source of truth for resolution.
 */
export const CONNECTION_PATH_ATTR = "data-conn-event-path";
export const DEFAULT_EXPORT_FOLDER = "Prisma-Exports";
export const VIRTUAL_EVENTS_CODE_FENCE = "prisma-virtual-events";
export const DELETED_EVENTS_CODE_FENCE = "prisma-deleted-events";
export const BASE_NAME = "calendar";

export const INTERNAL_FRONTMATTER_PROPERTIES = [
	"position", // Internal Obsidian property
] as const;

export const CALDAV_DEFAULTS = {
	SYNC_FOLDER: "CalDAV",
	SYNC_INTERVAL_MINUTES: 15,
	MAX_ACCOUNTS: 10,
} as const;

export const ICS_SUBSCRIPTION_DEFAULTS = {
	SYNC_INTERVAL_MINUTES: 60,
	MAX_SUBSCRIPTIONS: 20,
} as const;

const BATCH_BUTTONS = {
	"Select All": "batchSelectAll",
	Clear: "batchClear",
	Duplicate: "batchDuplicate",
	"Move By": "batchMoveBy",
	"Mark as Done": "batchMarkAsDone",
	"Mark as Not Done": "batchMarkAsNotDone",
	Categories: "batchCategories",
	Frontmatter: "batchFrontmatter",
	"Clone Next": "batchCloneNext",
	"Clone Prev": "batchClonePrev",
	"Move Next": "batchMoveNext",
	"Move Prev": "batchMovePrev",
	"Open All": "batchOpenAll",
	Skip: "batchSkip",
	"Make Virtual": "batchMakeVirtual",
	"Make Real": "batchMakeReal",
	Delete: "batchDelete",
} as const;

export const BATCH_BUTTON_IDS = Object.values(BATCH_BUTTONS);

export const BATCH_BUTTON_LABELS = Object.fromEntries(
	Object.entries(BATCH_BUTTONS).map(([label, id]) => [id, label])
) as Record<string, string>;

export const DEFAULT_BATCH_ACTION_BUTTONS = BATCH_BUTTON_IDS.filter(
	(id) =>
		![
			"batchMoveBy",
			"batchOpenAll",
			"batchMovePrev",
			"batchMoveNext",
			"batchClonePrev",
			"batchCloneNext",
			"batchFrontmatter",
		].includes(id)
);

const TOOLBAR_BUTTONS = {
	"Previous/Next": "prevNext",
	Today: "today",
	Now: "now",
	"Create Event": "createEvent",
	"Zoom Level": "zoomLevel",
	"Filter Presets": "filterPresets",
	"Search Input": "searchInput",
	"Expression Filter": "expressionFilter",
	"Untracked Events": "untrackedEvents",
} as const;

export const TOOLBAR_BUTTON_IDS = Object.values(TOOLBAR_BUTTONS);

export const TOOLBAR_BUTTON_LABELS = Object.fromEntries(
	Object.entries(TOOLBAR_BUTTONS).map(([label, id]) => [id, label])
) as Record<string, string>;

export const DEFAULT_TOOLBAR_BUTTONS = [...TOOLBAR_BUTTON_IDS];

/**
 * Maximum time after an event starts before notifications are suppressed.
 * Prevents notification spam when opening Obsidian after being away.
 *
 * - Timed events: 5 hours (covers a typical work session)
 * - All-day events: 1 day (gives grace period for same-day events)
 */
export const MAX_PAST_NOTIFICATION_THRESHOLD = {
	TIMED_EVENTS_MS: 5 * 60 * 60 * 1000, // 5 hours in milliseconds
	ALL_DAY_EVENTS_MS: 24 * 60 * 60 * 1000, // 1 day in milliseconds
} as const;

export const NOTIFICATION_CHECK_INTERVAL_MS = 60_000;

// ─── Calendar View Timing Constants ──────────────────────────────
export const CLICK_THRESHOLD_MS = 150;
export const RESTORATION_DELAY_MS = 500;
export const INITIAL_SIZE_UPDATE_DELAY_MS = 100;
export const UPCOMING_EVENT_CHECK_INTERVAL_MS = 60_000;
export const TRACKED_END_SYNC_MS = 15_000;
export const CATEGORY_HIGHLIGHT_DURATION_MS = 10_000;
export const EVENT_HIGHLIGHT_DURATION_MS = 5_000;
export const GO_TO_SOURCE_HIGHLIGHT_DELAY_MS = 300;
export const DOUBLE_TAP_DELAY_MS = 300;
export const DRAG_EDGE_THRESHOLD_PX = 50;
/** Per-animation-frame scroll step (px) when an event drag rests near the time grid's top/bottom edge. */
export const DRAG_VERTICAL_SCROLL_SPEED_PX = 8;
export const POINTER_UP_IGNORE_CLICKS_DELAY_MS = 1_500;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
