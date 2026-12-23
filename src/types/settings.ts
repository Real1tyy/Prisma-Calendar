import {
	ColorSchema,
	LoggingSettingsSchema,
	normalizeDirectoryPath,
	RELEASE_NOTICE_FREQUENCIES,
	RELEASE_NOTICE_FREQUENCY_LABELS,
	type SettingsStore,
} from "@real1ty/obsidian-plugins";
import {
	ContextMenuStateSchema,
	gridStateField,
	gridStateRecordField,
	PageHeaderStateSchema,
	TabbedContainerStateSchema,
} from "@real1ty/obsidian-plugins-react";
import { z } from "zod";

import {
	BATCH_BUTTON_IDS,
	DEFAULT_BATCH_ACTION_BUTTONS,
	DEFAULT_CATEGORY_PROP,
	DEFAULT_TOOLBAR_BUTTONS,
} from "../constants";
import {
	DEFAULT_CONTEXT_MENU_ITEMS,
	DEFAULT_FILE_MENU_EXPLORER_ACTIONS,
	DEFAULT_FILE_MENU_HEADER_ACTIONS,
} from "../context-menu-items";
import { EXPORT_TIME_RANGES } from "../core/integrations/ics-export-range";
import {
	computeDedicatedUIPropKeys,
	computeNotificationDedicatedUIPropKeys,
	computeNotificationSystemPropKeys,
	computeSystemPropKeys,
} from "../utils/frontmatter/classifications";
import { REFLECTION_SCOPE_LABELS, ReflectionScopeSchema } from "../utils/reflection/reflection-navigation";
import { AI_DEFAULTS } from "./ai";
import { CalDAVSettingsSchema, ICSSubscriptionSettingsSchema } from "./integrations";
import {
	CALENDAR_VIEW_OPTIONS,
	CalendarViewTypeSchema,
	COLOR_MODE_OPTIONS,
	ContextMenuItemSchema,
	DAY_CELL_COLORING_OPTIONS,
	DENSITY_OPTIONS,
	FileMenuActionSchema,
	LOCALE_KEYS,
	LOCALE_OPTIONS,
	TEXT_CONTRAST_MODE_OPTIONS,
	ToolbarButtonListSchema,
} from "./view";

// Use library's HolidayType definition
export const HolidayTypeSchema = z.enum(["public", "bank", "school", "observance", "optional"]);

const HolidaySettingsSchema = z
	.object({
		enabled: z.boolean().catch(false),
		country: z.string().catch("US"), // ISO country code (HolidaysTypes.Country)
		state: z.string().optional(), // State/province code - ISO 3166-2 (HolidaysTypes.Country)
		region: z.string().optional(), // Region code (HolidaysTypes.Country)
		types: z.array(HolidayTypeSchema).catch(["public"]), // Holiday types (HolidaysTypes.Options)
		timezone: z.string().optional(), // Timezone, e.g. America/New_York (HolidaysTypes.Options)
	})
	.strip();

const EventPresetSchema = z
	.object({
		id: z.string(),
		name: z.string(),
		title: z.string().optional(), // Event title to pre-fill
		allDay: z.boolean().optional(), // Whether this is an all-day event
		categories: z.string().optional(), // Event categories (comma-separated string)
		location: z.string().optional(), // Event location (single string)
		participants: z.string().optional(), // Event participants (comma-separated string)
		breakMinutes: z.number().nonnegative().optional(), // Break time in minutes to subtract from duration
		notifyBefore: z.number().int().nonnegative().optional(), // Override notification timing (minutes for timed, days for all-day)
		markAsDone: z.boolean().optional(), // Mark event as done
		skip: z.boolean().optional(), // Skip/hide event from calendar
		icon: z.string().optional(), // Event icon override (emoji or text)
		rruleType: z.string().optional(), // Recurrence type
		rruleSpec: z.string().optional(), // Weekdays for recurring events
		futureInstancesCount: z.number().int().positive().optional(), // Per-preset override of future instances count
		customProperties: z.record(z.string(), z.unknown()).optional(), // Additional frontmatter properties
		createdAt: z.number().int().positive(), // Timestamp when preset was created
		updatedAt: z.number().int().positive().optional(), // Timestamp when preset was last modified
	})
	.strip();

const GeneralSettingsSchema = z
	.object({
		directory: z
			.string()
			.catch("Tasks")
			.transform(normalizeDirectoryPath)
			.describe("Folder to scan for events and create new events in")
			.meta({ placeholder: "e.g., tasks, calendar, events" }),
		defaultDurationMinutes: z
			.number()
			.int()
			.positive()
			.catch(60)
			.describe("Default event duration when only start time is provided")
			.meta({ title: "Default duration (minutes)" }),
		showDurationField: z
			.boolean()
			.catch(true)
			.describe(
				"Display a duration field in the event creation/edit modal for quick editing — minutes for timed events, days for all-day events. Changes to duration automatically update the end, and vice versa."
			),
		stopwatchColor: ColorSchema.catch("#22c55e")
			.describe("Color of the active session button in the view header and of the ring around the tracked event")
			.meta({ title: "Tracking color", widget: "color" }),
		stopwatchBreakColor: ColorSchema.catch("#f59e0b")
			.describe(
				"Replaces the tracking color on the header button and the tracked event's ring while you are on a break"
			)
			.meta({ title: "Break color", widget: "color" }),
		showRibbonIcon: z
			.boolean()
			.catch(true)
			.describe("Display an icon in the left sidebar to quickly open this planning system"),
		showFileMenuActions: z
			.boolean()
			.catch(true)
			.describe(
				"Add Prisma actions (edit, time tracker, mark done, skip) to Obsidian's own right-click menu for notes that are events in this planning system. Notes that aren't events are never touched."
			)
			.meta({ title: "Show event actions in the file menu" }),
		showUntrackedSidebar: z
			.boolean()
			.catch(true)
			.describe(
				"Show the untracked events panel in a sidebar while this calendar, or a Bases calendar set to it, is open. It is removed when you switch to anything else."
			)
			.meta({ title: "Show untracked events sidebar" }),
		untrackedSidebarPlacement: z
			.enum(["left", "right"])
			.catch("right")
			.describe("Which sidebar the untracked events panel appears in. Changes apply immediately.")
			.meta({
				title: "Sidebar placement",
				enumLabels: { left: "Left sidebar", right: "Right sidebar" },
			}),
		untrackedGroupByProperty: z
			.string()
			.catch("")
			.describe(
				"Group the untracked events panel by this frontmatter property (for example Status). Dragging an event onto another group writes that group's value. Leave empty for one list."
			)
			.meta({ title: "Group by property", placeholder: "e.g., Status" }),
		untrackedGroupValues: z
			.array(z.string())
			.catch([])
			.describe(
				"Comma-separated values always shown as groups, in this order, even when empty — so you can drag events onto them. Other values found in your notes follow."
			)
			.meta({ title: "Group values" }),
		untrackedShowEmptyNoValueGroup: z
			.boolean()
			.catch(true)
			.describe(
				'Keep the "No <property>" group visible even when empty so events can always be dragged into it to clear the property.'
			)
			.meta({ title: 'Always show "No <property>" group' }),
		showOperationNoticeActions: z
			.boolean()
			.catch(true)
			.describe(
				"After you create, edit or delete an event, the confirmation notice stays up a little longer and offers icon buttons to open the note in a new tab, undo, redo, or view the operation in Operation history. When off, the notice is a short plain message."
			)
			.meta({ title: "Show actions in event notices" }),
		locale: z
			.enum(LOCALE_KEYS)
			.catch("en")
			.describe("Language and date format for headings, day names, month names, toolbar labels, and date displays")
			.meta({ enumLabels: LOCALE_OPTIONS }),
		templatePath: z
			.string()
			.optional()
			.describe("Path to Templater template file for new events (optional, requires Templater plugin)")
			.meta({ placeholder: "e.g., Templates/event-template.md" }),
		markPastInstancesAsDone: z
			.boolean()
			.catch(false)
			.describe(
				"Automatically mark past events as done during startup by updating their status property. Configure the status property and done value in the Properties section."
			)
			.meta({ title: "Mark past events as done" }),
		virtualEventsFileName: z
			.string()
			.catch("Virtual Events")
			.describe("File name for the virtual events storage file (without .md extension)"),
		eventPresets: z.array(EventPresetSchema).catch([]),
		defaultPresetId: z.string().optional(),
		exportFolder: z.string().catch("Prisma-Exports").describe("Folder where exported .ics files are saved"),
		defaultExportTimeRange: EXPORT_TIME_RANGES.schema
			.catch("all")
			.describe("Default time range pre-selected when opening the ICS export modal")
			.meta({ title: "Default export time range" }),
		defaultExportFilterPreset: z
			.string()
			.catch("")
			.describe("Filter preset automatically pre-filled in the filter expression when opening the ICS export modal"),
		enableKeyboardNavigation: z
			.boolean()
			.catch(true)
			.describe(
				"Use left/right arrow keys to navigate between intervals. Automatically disabled when search or expression filter inputs are focused."
			),
		autoAssignZettelId: z
			.enum(["disabled", "calendarEvents", "allEvents"])
			.catch("disabled")
			.describe(
				"Automatically add a Zettel ID timestamp to filenames of events in the planning system directory that don't have one. Files are renamed from 'My Event.md' to 'My Event-20260216120000.md'."
			)
			.meta({
				title: "Auto-assign Zettel ID",
				enumLabels: { disabled: "Disabled", calendarEvents: "Calendar events only", allEvents: "All events" },
			}),
		indexSubdirectories: z
			.boolean()
			.catch(true)
			.describe(
				"Index event files in all subdirectories of the configured folder, not just the immediate children. When enabled, events stored at any depth (e.g., courses/CS101/assignments/HW1.md) appear in the planning system. When disabled, only files directly inside the configured folder are indexed."
			),
	})
	.strip();

const PropsSettingsSchema = z
	.object({
		startDateProp: z
			.string()
			.catch("Start Date")
			.describe("Frontmatter property for the start date and time of timed events")
			.meta({ title: "Start date property" }),
		endDateProp: z
			.string()
			.catch("End Date")
			.describe("Frontmatter property for the end date and time of timed events")
			.meta({ title: "End date property" }),
		startDayProp: z
			.string()
			.catch("Start Day")
			.describe("Frontmatter property for the first day of all-day events (date only, no time)")
			.meta({ title: "Start day property" }),
		endDayProp: z
			.string()
			.catch("End Day")
			.describe("Frontmatter property for the exclusive end day of multi-day all-day events")
			.meta({ title: "End day property" }),
		allDayProp: z.string().catch("All Day").describe("Frontmatter property name for all-day flag"),
		sortingStrategy: z
			.enum(["none", "startDate", "endDate", "allDayOnly", "allStartDate", "allEndDate"])
			.catch("none")
			.describe(
				"Write a normalized datetime to a dedicated sort property so external tools (Bases, Dataview) can sort all event types by a single field. Timed events use the full datetime. All-day events get T00:00:00 appended for consistent cross-type sorting. The value is written to the sort date property configured below."
			)
			.meta({
				title: "Sorting normalization strategy",
				enumLabels: {
					none: "None",
					startDate: "Timed events only — start datetime",
					endDate: "Timed events only — end datetime",
					allDayOnly: "All-day events only",
					allStartDate: "All events — start datetime (Recommended)",
					allEndDate: "All events — end datetime",
				},
			}),
		sortDateProp: z
			.string()
			.catch("Sort Date")
			.describe(
				"Frontmatter property to write the normalized datetime to. This is a dedicated sorting property, separate from the Start Day property used by all-day events."
			),
		titleProp: z
			.string()
			.optional()
			.describe("Frontmatter property name for event title (optional, defaults to file name)")
			.meta({ placeholder: "Title" }),
		calendarTitleProp: z
			.string()
			.catch("Calendar Title")
			.describe(
				"Auto-computed display title property (wiki link with ZettelID stripped from filename). Used for clean rendering in planning system and Bases views. The value is always kept up to date automatically."
			),
		zettelIdProp: z
			.string()
			.optional()
			.describe(
				"Frontmatter property name for auto-generated ZettelID (optional, generates timestamp-based ID on creation/cloning)"
			)
			.meta({ title: "ZettelID property", placeholder: "ZettelID" }),
		skipProp: z
			.string()
			.catch("Skip")
			.describe("Frontmatter property name to hide events from the planning system (when set to true)"),
		rruleProp: z
			.string()
			.catch("RRule")
			.meta({ title: "RRule property" })
			.describe("Frontmatter property name for recurring event type (daily, weekly, monthly, etc.)"),
		rruleSpecProp: z
			.string()
			.catch("RRuleSpec")
			.meta({ title: "RRule specification property" })
			.describe("Frontmatter property name for recurring event specification (weekdays for weekly/bi-weekly events)"),
		rruleUntilProp: z
			.string()
			.catch("RRuleUntil")
			.meta({ title: "RRule until property" })
			.describe("Frontmatter property name for recurring event end date (inclusive last occurrence day)"),
		rruleIdProp: z
			.string()
			.catch("RRuleID")
			.meta({ title: "RRule ID property" })
			.describe("Frontmatter property name for recurring event unique identifier"),
		sourceProp: z
			.string()
			.catch("Source")
			.describe("Frontmatter property name for linking recurring event instances to their source event file"),
		instanceDateProp: z
			.string()
			.catch("Recurring Instance Date")
			.meta({ title: "Recurring instance date property" })
			.describe("Frontmatter property name for the date of a physical recurring event instance"),
		frontmatterDisplayProperties: z
			.array(z.string())
			.catch([DEFAULT_CATEGORY_PROP])
			.meta({ title: "Display properties (timed events)" })
			.describe(
				"Comma-separated list of frontmatter property names to display in timed events (events with start and end times). Properties are shown in weekly and daily views, but hidden in monthly view to save space."
			),
		frontmatterDisplayPropertiesAllDay: z
			.array(z.string())
			.catch([DEFAULT_CATEGORY_PROP])
			.meta({ title: "Display properties (all-day events)" })
			.describe(
				"Comma-separated list of frontmatter property names to display in all-day events. Properties are shown in weekly and daily views, but hidden in monthly view to save space."
			),
		frontmatterDisplayPropertiesUntracked: z
			.array(z.string())
			.catch([DEFAULT_CATEGORY_PROP])
			.meta({ title: "Display properties (untracked events)" })
			.describe(
				"Comma-separated list of frontmatter property names to display in untracked events (events without dates). These appear in the untracked events sidebar."
			),
		frontmatterDisplayPropertiesHeatmap: z
			.array(z.string())
			.catch([DEFAULT_CATEGORY_PROP])
			.meta({ title: "Display properties (heatmap)" })
			.describe(
				"Comma-separated list of frontmatter property names to display in the heatmap day detail panel when inspecting events. Properties appear below each event title with links rendered interactively."
			),
		statusProperty: z
			.string()
			.catch("Status")
			.describe("Frontmatter property name for event status (used when automatically marking past events as done)"),
		doneValue: z.string().catch("Done").describe("Value to set in the status property when marking an event as done"),
		notDoneValue: z
			.string()
			.catch("Not Done")
			.describe("Value to set in the status property when marking an event as not done"),
		customDoneProperty: z
			.string()
			.catch("")
			.describe(
				'Overrides the status property for manual mark-as-done actions. Format: "propertyName value" (e.g., "archived true"). When set, this is used instead of the status property. Leave empty to use the default behavior.'
			)
			.meta({ placeholder: "archived true" }),
		customUndoneProperty: z
			.string()
			.catch("")
			.describe(
				'Overrides what happens when marking as undone. Format: "propertyName value" (e.g., "archived false"). Requires "Custom done property" to be configured. If empty, the custom done property key is removed on undone instead.'
			)
			.meta({ placeholder: "archived false" }),
		categoryProp: z
			.string()
			.catch(DEFAULT_CATEGORY_PROP)
			.describe("Frontmatter property name for event categories (used for grouping in statistics)"),
		locationProp: z.string().catch("Location").describe("Frontmatter property name for event location (single string)"),
		participantsProp: z
			.string()
			.catch("Participants")
			.describe(
				"Frontmatter property name for event participants (array of strings, supports comma-separated in YAML)"
			),
		breakProp: z
			.string()
			.catch("Break")
			.describe(
				"Frontmatter property name for break time in minutes (subtracted from event duration in statistics, supports decimals)"
			),
		futureInstancesCountProp: z
			.string()
			.catch("Future Instances Count")
			.describe(
				"Frontmatter property name for per-event override of future instances count (defaults to global setting if not specified)"
			),
		generatePastEventsProp: z
			.string()
			.catch("Generate Past Events")
			.describe(
				"Frontmatter property name for generating past recurring instances from source event start date (set to true to enable)"
			),
		caldavProp: z
			.string()
			.catch("CalDAV")
			.meta({ title: "CalDAV property" })
			.describe("Frontmatter property name for CalDAV integration metadata on synced events"),
		icsSubscriptionProp: z
			.string()
			.catch("ICSSubscription")
			.meta({ title: "ICS subscription property" })
			.describe("Frontmatter property name for ICS subscription metadata on synced events"),
		icsImportProp: z
			.string()
			.catch("ICSImport")
			.meta({ title: "ICS import property" })
			.describe("Frontmatter property name for the UID recorded by one-time ICS imports"),
		syncedNoteNaming: z
			.enum(["uid", "zettel"])
			.catch("uid" as const)
			.meta({ title: "Synced note naming", enumLabels: { uid: "Remote event UID", zettel: "Creation time" } })
			.describe(
				"Choose stable UID-derived names so every device creates the same path, or creation-time ZettelIDs for compatibility"
			),
		iconProp: z
			.string()
			.catch("Icon")
			.describe(
				"Frontmatter property name for event icon override (emoji or text, takes precedence over integration and recurring icons)"
			),
		prerequisiteProp: z
			.string()
			.catch("Prerequisite")
			.describe(
				"Frontmatter property name for event prerequisites (wiki-links to other events that must complete before this event)"
			),
		propertyOrder: z
			.array(z.string())
			.catch([])
			.describe(
				"Ordered list of Prisma property keys controlling the on-disk frontmatter order. Every write regroups Prisma's properties into this order (other properties are left untouched) so files stay byte-identical across synced devices. Empty means the built-in semantic default."
			)
			.meta({ title: "Property order" }),
		basesViewProperties: z
			.array(z.string())
			.catch([DEFAULT_CATEGORY_PROP])
			.describe(
				"Comma-separated list of frontmatter properties to include as columns in Bases views. These properties will appear after the default columns (file name, date, status)."
			)
			.meta({ title: "Additional properties", placeholder: "priority, project, tags" }),
		basesViewType: z
			.enum(["table", "cards", "list"])
			.catch("cards")
			.describe(
				"Choose the default view type for Bases views (category events, interval views). Cards view displays events as visual cards, table view as a sortable table, and list view as a simple list."
			)
			.meta({
				title: "View type",
				enumLabels: { cards: "Cards (Recommended)", table: "Table", list: "List" },
			}),
	})
	.strip();

/**
 * Settings keys for per-instance system properties (timing, identity, recurrence).
 * Derived from PROP_CLASSIFICATIONS in event-metadata.ts.
 * When adding a new frontmatter property, add it to the registry instead.
 */
export const SYSTEM_PROP_KEYS = computeSystemPropKeys();

/**
 * Settings keys for properties that have dedicated UI controls in the edit modal.
 * Derived from PROP_CLASSIFICATIONS in event-metadata.ts.
 * When adding a new property with its own modal control, add it to the registry instead.
 */
export const DEDICATED_UI_PROP_KEYS = computeDedicatedUIPropKeys();

const NotificationsSettingsSchema = z
	.object({
		enableNotifications: z
			.boolean()
			.catch(true)
			.describe("Enable event notifications. When disabled, all notification settings below are ignored."),
		notificationSound: z
			.boolean()
			.catch(false)
			.describe("Play a system sound when notifications are shown")
			.meta({ title: "Play notification sound" }),
		snoozeMinutes: z
			.number()
			.int()
			.positive()
			.catch(15)
			.describe(
				"How many minutes to snooze a notification when pressing the Snooze button. The notification will be triggered again after this duration."
			)
			.meta({ title: "Snooze duration (minutes)" }),
		skipNewlyCreatedNotifications: z
			.boolean()
			.catch(true)
			.describe(
				"Automatically mark events as notified if they were created within the last minute. Prevents notifications for events created via Create Event, Stopwatch, or other creation methods."
			)
			.meta({ title: "Skip newly created events" }),
		defaultMinutesBefore: z
			.number()
			.int()
			.nonnegative()
			.optional()
			.describe(
				"Default notification time for timed events. Leave empty for no default. 0 = notify when event starts, 15 = notify 15 minutes before"
			)
			.meta({ title: "Timed events (minutes before)", placeholder: "e.g., 15 (leave empty for no default)" }),
		minutesBeforeProp: z
			.string()
			.catch("Minutes Before")
			.describe("Frontmatter property name for per-event notification times (timed events)"),
		defaultDaysBefore: z
			.number()
			.int()
			.nonnegative()
			.optional()
			.describe(
				"Default notification time for all-day events. Leave empty for no default. 0 = notify on the day of the event, 1 = notify 1 day before"
			)
			.meta({ title: "All-day events (days before)", placeholder: "e.g., 1 (leave empty for no default)" }),
		daysBeforeProp: z
			.string()
			.catch("Days Before")
			.describe("Frontmatter property name for per-event notification days (all-day events)"),
		alreadyNotifiedProp: z
			.string()
			.catch("Already Notified")
			.describe("Frontmatter property name to mark events as already notified"),
	})
	.strip();

/**
 * Notification settings keys derived from PROP_CLASSIFICATIONS in event-metadata.ts.
 */
export const NOTIFICATION_SYSTEM_PROP_KEYS = computeNotificationSystemPropKeys();
export const NOTIFICATION_DEDICATED_UI_PROP_KEYS = computeNotificationDedicatedUIPropKeys();

const FilterPresetSchema = z
	.object({
		name: z.string(),
		expression: z.string(),
	})
	.strip();

const CategoryAssignmentPresetSchema = z
	.object({
		id: z.string(),
		eventName: z.string(), // Event name(s) to match (comma-separated, case-insensitive, without ZettelID)
		categories: z.array(z.string()), // Categories to assign
	})
	.strip();

const BatchActionButtonSchema = z.enum(BATCH_BUTTON_IDS);

// A typed number input, not the slider a bounded number would auto-render as:
// users enter precise percentages such as 4.1.
const createGutterSchema = (fallback: number, view: string, description: string) =>
	z
		.number()
		.min(0)
		.max(50)
		.catch(fallback)
		.describe(description)
		.meta({ title: `${view} create gutter (%)`, widget: "number" });

const CalendarSettingsSchema = z
	.object({
		futureInstancesCount: z
			.number()
			.int()
			.min(1)
			.max(52)
			.catch(2)
			.describe("Maximum number of future recurring event instances to generate (1-52)"),
		propagateFrontmatterToInstances: z
			.boolean()
			.catch(false)
			.describe(
				"Automatically propagate frontmatter changes from recurring event sources to all physical instances. When you update custom properties (like category, priority, status) in a source event, all existing instances are updated immediately."
			),
		askBeforePropagatingFrontmatter: z
			.boolean()
			.catch(false)
			.describe(
				"Show a confirmation modal before propagating frontmatter changes to instances. Allows you to review changes before applying them."
			),
		excludedRecurringInstanceProps: z
			.string()
			.catch("")
			.describe(
				"Comma-separated list of frontmatter property names to exclude when propagating changes from recurring event sources to physical instances."
			)
			.meta({ title: "Excluded properties", placeholder: "tags, internal_id" }),
		enableNameSeriesTracking: z
			.boolean()
			.catch(true)
			.describe(
				"Track name-based event series (groups events sharing the same title). Used for name series propagation and series views. Disable to reduce memory usage in large vaults."
			),
		propagateFrontmatterToNameSeries: z
			.boolean()
			.catch(false)
			.describe(
				"Automatically propagate frontmatter changes across events that share the same title. When you update custom properties on one event, all other events with the same name are updated immediately."
			),
		askBeforePropagatingToNameSeries: z
			.boolean()
			.catch(false)
			.describe(
				"Show a confirmation modal before propagating frontmatter changes to name series members. Allows you to review changes before applying them."
			),
		excludedNameSeriesProps: z
			.string()
			.catch("")
			.describe(
				"Comma-separated list of frontmatter property names to exclude when propagating changes across name series members."
			)
			.meta({ title: "Excluded properties", placeholder: "tags, internal_id" }),
		propagateFrontmatterToCategorySeries: z
			.boolean()
			.catch(false)
			.describe(
				"Automatically propagate frontmatter changes across events that share the same category. When you update custom properties on one event, all other events with the same category are updated immediately."
			),
		askBeforePropagatingToCategorySeries: z
			.boolean()
			.catch(false)
			.describe(
				"Show a confirmation modal before propagating frontmatter changes to category series members. Allows you to review changes before applying them."
			),
		excludedCategorySeriesProps: z
			.string()
			.catch("")
			.describe(
				"Comma-separated list of frontmatter property names to exclude when propagating changes across category series members."
			)
			.meta({ title: "Excluded properties", placeholder: "tags, internal_id" }),
		defaultView: CalendarViewTypeSchema.catch("timeGridWeek").describe("The calendar view to show when opening").meta({
			title: "Default view",
			enumLabels: CALENDAR_VIEW_OPTIONS,
		}),
		defaultMobileView: CalendarViewTypeSchema.catch("timeGridWeek")
			.describe("The calendar view to show when opening on mobile devices (screen width ≤ 768px)")
			.meta({
				title: "Default mobile view",
				enumLabels: CALENDAR_VIEW_OPTIONS,
			}),
		hideWeekends: z.boolean().catch(false).describe("Hide Saturday and Sunday in calendar views"),
		showDecimalHours: z
			.boolean()
			.catch(false)
			.describe(
				"Display durations as decimal hours (e.g., 2.5h) instead of formatted (e.g., 2h 30m) in statistics modals. Can be temporarily toggled by clicking the duration in the statistics header."
			),
		defaultAggregationMode: z
			.enum(["name", "category"])
			.catch("name")
			.describe("Default grouping mode for statistics modals: group by event name or by category")
			.meta({ title: "Default grouping mode", enumLabels: { name: "Event Name", category: "Category" } }),
		capacityTrackingEnabled: z
			.boolean()
			.catch(true)
			.describe(
				"Show used vs remaining hours in statistics and page header. Boundaries are inferred from the earliest and latest events in each period."
			)
			.meta({ title: "Enable capacity tracking" }),
		hourStart: z
			.number()
			.int()
			.min(0)
			.max(23)
			.catch(7)
			.describe("First hour to show in time grid views")
			.meta({ title: "Day start hour" }),
		hourEnd: z
			.number()
			.int()
			.min(1)
			.max(24)
			.catch(23)
			.describe("Last hour to show in time grid views")
			.meta({ title: "Day end hour" }),
		firstDayOfWeek: z.number().int().min(0).max(6).catch(0), // 0 = Sunday, 1 = Monday, etc.
		slotDurationMinutes: z
			.number()
			.int()
			.min(1)
			.max(60)
			.catch(30)
			.describe("Duration of time slots in the calendar grid (1-60 minutes)"),
		snapDurationMinutes: z
			.number()
			.int()
			.min(1)
			.max(60)
			.catch(30)
			.describe("Snap interval when dragging or resizing events (1-60 minutes)"),
		zoomLevels: z
			.array(z.number().int().min(1).max(60))
			.catch([1, 2, 3, 5, 10, 15, 20, 30, 45, 60])
			.describe(
				"Available zoom levels for Ctrl+scroll and pinch zooming. Enter comma-separated values (1-60 minutes each)"
			)
			.meta({ title: "Zoom levels (minutes)", placeholder: "5, 10, 15, 30, 60" }),
		density: z
			.enum(["comfortable", "compact"])
			.catch("comfortable")
			.describe("How compact to make the calendar display")
			.meta({ title: "Display density", enumLabels: DENSITY_OPTIONS }),
		enableEventPreview: z.boolean().catch(true).describe("Show preview of event notes when hovering over events"),
		nowIndicator: z
			.boolean()
			.catch(true)
			.describe("Display a line showing the current time in weekly and daily views")
			.meta({ title: "Show current time indicator" }),
		highlightUpcomingEvent: z
			.boolean()
			.catch(true)
			.describe(
				"Subtly highlight events that are currently active (if any), or the next upcoming event. Only visible when the current time is within the visible date range."
			),
		thickerHourLines: z
			.boolean()
			.catch(true)
			.describe("Make full-hour lines (12:00, 13:00, etc.) thicker in day and week views for better visual contrast"),
		pastEventContrast: z
			.number()
			.int()
			.min(0)
			.max(100)
			.catch(70)
			.describe("Visual contrast of past events (0% = invisible, 100% = normal)"),
		eventOverlap: z
			.boolean()
			.catch(true)
			.describe(
				"Allow dragging or resizing an event onto a time another event already occupies. When disabled, those drops are refused, so events can never be moved into a new double booking; an event that already overlaps another can still be moved away from it. Does not change how events are drawn."
			)
			.meta({ title: "Allow event overlap" }),
		slotEventOverlap: z
			.boolean()
			.catch(true)
			.describe(
				"In week and day views, stack overlapping timed events like cards: later events are drawn on top of earlier ones, offset to the right, and the text of each covered event wraps into the part that stays visible. When disabled, overlapping events share the column side by side, each in its own column."
			)
			.meta({ title: "Allow slot event overlap" }),
		weekCreateGutter: createGutterSchema(
			3.5,
			"Week view",
			"Percentage of each Week view day column kept empty on the right, beside its events. Click it to create a new event at that time, even when events already fill the slot. Set 0 to disable."
		),
		dayCreateGutter: createGutterSchema(
			1.5,
			"Day view",
			"Percentage of the Day view column kept empty on the right, beside its events. Click it to create a new event at that time, even when events already fill the slot. Set 0 to disable."
		),
		eventMaxStack: z
			.number()
			.int()
			.min(1)
			.max(10)
			.catch(4)
			.describe("Maximum number of events to stack vertically before showing '+ more' link")
			.meta({ title: "Event stack limit" }),
		desktopMaxEventsPerDay: z
			.number()
			.int()
			.min(0)
			.max(20)
			.catch(0)
			.describe("Maximum events to show per day on desktop before showing '+more' link (0 = unlimited)")
			.meta({ title: "Desktop events per day" }),
		mobileMaxEventsPerDay: z
			.number()
			.int()
			.min(0)
			.max(20)
			.catch(4)
			.describe("Maximum events to show per day on mobile before showing '+more' link (0 = unlimited)")
			.meta({ title: "Mobile events per day" }),
		showColorDots: z
			.boolean()
			.catch(true)
			.describe("Show color indicator dots at the top of each day in month and year views"),
		skipUnderscoreProperties: z
			.boolean()
			.catch(true)
			.describe(
				"Hide frontmatter properties that start with underscore (e.g., _ZettelID) in event previews and edit modals"
			),
		filterPresets: z.array(FilterPresetSchema).catch([]), // Named filter expressions for quick access
		defaultFilterPreset: z
			.string()
			.catch("")
			.describe("Filter preset automatically pre-filled into the expression filter when a calendar view opens"),
		dragEdgeScrollDelayMs: z
			.number()
			.int()
			.min(50)
			.max(2000)
			.catch(600)
			.describe("Delay in milliseconds before scrolling when dragging events near the edge"),
		batchActionButtons: z.array(BatchActionButtonSchema).catch([...DEFAULT_BATCH_ACTION_BUTTONS]), // Which batch action buttons to show in batch selection mode toolbar
		toolbarButtons: ToolbarButtonListSchema.catch([...DEFAULT_TOOLBAR_BUTTONS]), // Which buttons to show in the calendar toolbar (desktop)
		mobileToolbarButtons: ToolbarButtonListSchema.catch([...DEFAULT_TOOLBAR_BUTTONS]), // Which buttons to show in the calendar toolbar (mobile)
		stickyDayHeaders: z
			.boolean()
			.catch(true)
			.describe("Keep day/date headers visible at the top when scrolling down in weekly and daily views"),
		stickyAllDayEvents: z
			.boolean()
			.catch(true)
			.describe("Keep all-day event section visible at the top when scrolling down in weekly and daily views"),
		allDayEventHeight: z
			.number()
			.int()
			.min(30)
			.max(500)
			.catch(75)
			.describe(
				"Maximum height in pixels for each all-day event in the weekly and daily views before its content scrolls"
			),
		autoAssignCategoryByName: z
			.boolean()
			.catch(true)
			.describe(
				"Automatically assign a category when the event name (without ZettelID) matches a category name (case-insensitive). Example: creating an event named 'Health' will auto-assign the 'health' category."
			)
			.meta({ title: "Auto-assign when name matches category" }),
		autoAssignCategoryByIncludes: z
			.boolean()
			.catch(true)
			.describe(
				"Use substring matching (case-insensitive) for category auto-assignment and category assignment presets. When enabled, categories match if the event name contains the category name, and preset event names match if the event name contains the preset name. Example: 'Youtube Analysis' matches the 'Youtube' category and a preset with event name 'Youtube'."
			)
			.meta({ title: "Substring matching for categories and presets" }),
		autoAssignCategoriesOnImport: z
			.boolean()
			.catch(true)
			.describe(
				"Apply the auto-assignment rules above to events pulled in from ICS files and calendar subscriptions. Only fills in categories the feed left empty — categories the feed itself provided are never overwritten. Turn off to keep imported events exactly as the source published them."
			)
			.meta({ title: "Auto-assign categories on import" }),
		titleAutocomplete: z
			.boolean()
			.catch(true)
			.describe(
				"Show inline type-ahead suggestions when typing event titles in the create/edit modal. Suggests categories, event presets, and frequently used event names."
			),
		categoryAssignmentPresets: z.array(CategoryAssignmentPresetSchema).catch([]), // Custom category assignment rules based on event name
		activeTab: TabbedContainerStateSchema.optional().catch(undefined), // Persisted tab state (active tab, visibility, order)
		pageHeaderState: PageHeaderStateSchema.optional().catch(undefined), // Persisted page header button state
		reflectionDefaultScope: ReflectionScopeSchema.catch("both")
			.describe(
				"Which events the Reflection tab steps through when it opens. Switching it in the tab lasts until you close the view."
			)
			.meta({ title: "Reflection tab: default events", enumLabels: REFLECTION_SCOPE_LABELS }),
		reflectionCollapseDisplayProperties: z
			.boolean()
			.catch(false)
			.describe(
				"Start the Properties section of each Reflection card collapsed. Opening or closing it in the tab lasts until you close the view."
			)
			.meta({ title: "Reflection tab: collapse properties" }),
		reflectionCollapseOtherProperties: z
			.boolean()
			.catch(true)
			.describe(
				"Start the Other properties section of each Reflection card collapsed. Opening or closing it in the tab lasts until you close the view."
			)
			.meta({ title: "Reflection tab: collapse other properties" }),
		contextMenuItems: z.array(ContextMenuItemSchema).catch([...DEFAULT_CONTEXT_MENU_ITEMS]), // Legacy: simple list of enabled item IDs (kept for backward compatibility)
		contextMenuState: ContextMenuStateSchema.optional().catch(undefined), // Persisted context menu state (order, renames, icons, colors)
		showContextMenuHeading: z
			.boolean()
			.catch(true)
			.describe(
				"Start the event context menu with the event's name (and the duration of a timed event), so you can see which event you're acting on. The phone menu always shows it."
			)
			.meta({ title: "Show event name in context menu" }),
		ganttContextMenuState: ContextMenuStateSchema.optional().catch(undefined), // Persisted gantt bar context menu state
		// Which Prisma actions appear in Obsidian's own file menu, per surface —
		// the two entry points fire the same `file-menu` event and are told apart
		// by its `source` argument. Empty list = nothing added on that surface.
		fileMenuExplorerActions: z.array(FileMenuActionSchema).catch([...DEFAULT_FILE_MENU_EXPLORER_ACTIONS]),
		fileMenuHeaderActions: z.array(FileMenuActionSchema).catch([...DEFAULT_FILE_MENU_HEADER_ACTIONS]),
		showSourceRecurringMarker: z
			.boolean()
			.catch(true)
			.describe("Display a marker indicator on source recurring events (the original event that generates instances)."),
		showPhysicalRecurringMarker: z
			.boolean()
			.catch(true)
			.describe(
				"Display a marker indicator on physical recurring instance events (actual instances created from source)."
			),
		sourceRecurringMarker: z
			.string()
			.catch("⦿")
			.describe("Symbol/emoji to display on source recurring events in the top-right corner."),
		physicalRecurringMarker: z
			.string()
			.catch("🔄")
			.describe("Symbol/emoji to display on physical recurring instance events in the top-right corner."),
		showDurationInTitle: z
			.boolean()
			.catch(true)
			.describe("Display event duration (e.g., 2h 30m) in parentheses after the event title for timed events")
			.meta({ title: "Show duration in event title" }),
		timeGridEventTimeDisplay: z
			.enum(["normal", "small", "hidden", "auto"])
			.catch("normal")
			.describe("Control how timed event start times appear in week and day views")
			.meta({
				title: "Event time in week/day views",
				enumLabels: { normal: "Normal", small: "Small", hidden: "Hidden", auto: "Auto" },
			}),
		monthEventTimeDisplay: z
			.enum(["normal", "small", "hidden", "auto"])
			.catch("normal")
			.describe("Control how timed event start times appear in month and year views")
			.meta({
				title: "Event time in month views",
				enumLabels: { normal: "Normal", small: "Small", hidden: "Hidden", auto: "Auto" },
			}),
		eventTextAlignment: z
			.enum(["left", "center", "right"])
			.catch("left")
			.describe("Align event text within calendar event tiles")
			.meta({
				title: "Event text alignment",
				enumLabels: { left: "Left", center: "Center", right: "Right" },
			}),
		eventTitleSeparatorDisplay: z
			.enum(["always-hidden", "always-visible", "when-time-hidden"])
			.catch("always-visible")
			.describe(
				"Choose whether event title separator dots are always hidden, always visible, or hidden with their time label"
			)
			.meta({
				title: "Event title separator",
				enumLabels: {
					"always-hidden": "Always hidden",
					"always-visible": "Always visible",
					"when-time-hidden": "Hide with hidden time",
				},
			}),
		dayCellColoring: z
			.enum(["off", "uniform", "boundary"])
			.catch("off" as const)
			.describe(
				"Controls the background coloring of day cells. Off: default calendar appearance. Uniform: applies a single gradient color to all day cells. Month boundary: alternates two gradient colors by even/odd month, making month transitions clearly visible."
			)
			.meta({ title: "Day cell coloring", enumLabels: DAY_CELL_COLORING_OPTIONS }),
		monthEvenColor: ColorSchema.catch("#131313").meta({ widget: "color" }),
		monthOddColor: ColorSchema.catch("#6b9080").meta({ widget: "color" }),
		eventTextColor: ColorSchema.catch("#ffffff")
			.describe("Preferred event text color (default: white)")
			.meta({ title: "Default event text color", widget: "color" }),
		eventTextColorAlt: ColorSchema.catch("#000000")
			.describe("Used instead when the default text color is not readable enough on the event background")
			.meta({ title: "Alternative event text color", widget: "color" }),
		eventTextContrastMode: z
			.enum(["always-primary", "minimal", "low", "moderate", "prefer-primary", "high", "strong", "balanced", "maximum"])
			.catch("moderate" as const)
			.describe(
				"When to switch to the alternative text color. Each step is a contrast floor the default text color must clear against the event background to stay: Always primary never switches, then the floor rises in half-steps from 1.5:1 (Minimal) to 4.5:1 (Balanced, the WCAG AA level) — lower floors keep your default color on more backgrounds. Maximum contrast always uses whichever of the two colors contrasts more."
			)
			.meta({ title: "Text contrast sensitivity", enumLabels: TEXT_CONTRAST_MODE_OPTIONS }),
		connectionColor: ColorSchema.catch("#7c3aed")
			.describe("Color of the prerequisite connection arrows on the Calendar tab")
			.meta({ title: "Arrow color", widget: "color" }),
		connectionStrokeWidth: z
			.number()
			.int()
			.min(1)
			.max(10)
			.catch(3)
			.describe("Thickness of connection arrow lines in pixels")
			.meta({ title: "Line thickness" }),
		connectionArrowSize: z
			.number()
			.int()
			.min(4)
			.max(24)
			.catch(12)
			.describe("Size of connection arrowheads in pixels")
			.meta({ title: "Arrowhead size" }),
		fileConcurrencyLimit: z
			.number()
			.int()
			.min(1)
			.max(50)
			.catch(10)
			.meta({ title: "File operation concurrency limit" })
			.describe(
				"Maximum number of files to modify in parallel. Lower values reduce the risk of Obsidian freezing on large batch operations. Applies to recurring event propagation, name/category series propagation, and file deletions."
			),
	})
	.strip();

const RulesSettingsSchema = z
	.object({
		filterExpressions: z
			.array(z.string())
			.catch([])
			.describe(
				"JavaScript expressions to filter events, including virtual events (one per line). Changes apply when you click outside or press Ctrl/Cmd+Enter."
			),
		untrackedFilterExpressions: z
			.array(z.string())
			.catch([])
			.describe(
				"JavaScript expressions to filter untracked events (one per line). Changes apply when you click outside or press Ctrl/Cmd+Enter."
			),
		colorMode: z
			.enum(["off", "1", "2", "3", "4", "5"])
			.catch("1")
			.describe(
				"Controls how many color rule matches are applied to each event. Off: no coloring. 1: single color (default). 2-5: split the event width into equal segments, each colored by a successive matching rule."
			)
			.meta({ enumLabels: COLOR_MODE_OPTIONS }),
		showEventColorDots: z
			.boolean()
			.catch(true)
			.describe(
				"Show color dots in the bottom-right corner of events for matched color rules that were not applied as the event background. Displays overflow colors that exceed the color mode limit, or all matched colors when coloring is disabled."
			)
			.meta({ title: "Show overflow color dots" }),
		defaultNodeColor: ColorSchema.catch("hsl(270, 70%, 50%)")
			.describe("Default color for events when no color rules match")
			.meta({ title: "Default event color", widget: "color" }),
		colorRules: z
			.array(
				z
					.object({
						id: z.string(),
						expression: z.string(), // JavaScript expression to evaluate against frontmatter
						color: ColorSchema, // Color to apply if expression evaluates to true
						enabled: z.boolean().catch(true),
					})
					.strip()
			)
			.catch([]),
		iconRules: z
			.array(
				z
					.object({
						id: z.string(),
						expression: z.string(),
						icon: z.string(),
						enabled: z.boolean().catch(true),
					})
					.strip()
			)
			.catch([])
			.describe("Ordered frontmatter rules that assign an event icon when no explicit Icon property is set"),
	})
	.strip();

const CustomPromptSchema = z
	.object({
		id: z.string(),
		title: z.string(),
		content: z.string(),
	})
	.strip();

const AISettingsSchema = z
	.object({
		openaiApiKeySecretName: z
			.string()
			.catch("")
			.describe("Select an OpenAI API key from SecretStorage for GPT models. Secrets are stored securely by Obsidian.")
			.meta({ title: "OpenAI API key", widget: "secret" }),
		anthropicApiKeySecretName: z
			.string()
			.catch("")
			.describe(
				"Select an Anthropic API key from SecretStorage for Claude models. Secrets are stored securely by Obsidian."
			)
			.meta({ title: "Anthropic API key", widget: "secret" }),
		aiModel: z
			.string()
			.catch(AI_DEFAULTS.DEFAULT_MODEL)
			.describe("Which AI model to use for the chat assistant. Requires the corresponding API key.")
			.meta({ title: "Model" }),
		aiBatchExecution: z
			.boolean()
			.catch(AI_DEFAULTS.DEFAULT_BATCH_EXECUTION)
			.describe(
				"When enabled, all AI-suggested operations execute as a single batch — one undo reverts everything. When disabled, each operation is a separate undo entry."
			)
			.meta({ title: "Batch execution" }),
		aiConfirmExecution: z
			.boolean()
			.catch(AI_DEFAULTS.DEFAULT_CONFIRM_EXECUTION)
			.describe(
				"When enabled, AI-suggested operations show a preview with an Execute button. When disabled, operations execute immediately without confirmation."
			)
			.meta({ title: "Confirm before execution" }),
		customPrompts: z.array(CustomPromptSchema).catch([]),
		aiPlanningGapDetection: z
			.boolean()
			.catch(AI_DEFAULTS.DEFAULT_PLANNING_GAP_DETECTION)
			.describe("Validate that AI-planned events are contiguous with no gaps between consecutive events.")
			.meta({ title: "Gap detection" }),
		aiPlanningDayCoverage: z
			.boolean()
			.catch(AI_DEFAULTS.DEFAULT_PLANNING_DAY_COVERAGE)
			.describe("Validate that AI plans cover every day in the interval.")
			.meta({ title: "Day coverage" }),
	})
	.strip();

// Single-instance "2 cols × 1 row, 50/50" grid — shared by Dual Daily, Daily Stats,
// Monthly Calendar Stats, and Heatmap Monthly Stats. One field constant keeps
// the schema and the calendar-default fallback (below) in lockstep without
// re-declaring the defaults at every call site.
const TWO_BY_ONE_GRID_FIELD = gridStateField({ columns: 2, rows: 1, columnSizes: [0.5, 0.5] });
const TWO_BY_ONE_GRID_DEFAULT = TWO_BY_ONE_GRID_FIELD.parse(undefined);

// Record-keyed field for the Dashboard's by-name / by-category / recurring
// subsections. Each subsection's id is keyed inside the record; per-id seeds
// are supplied by `usePersistedGridStateById` in dashboard-tab.tsx.
const DASHBOARD_GRID_RECORD_FIELD = gridStateRecordField();
const DASHBOARD_GRID_RECORD_DEFAULT = DASHBOARD_GRID_RECORD_FIELD.parse(undefined);

export const SingleCalendarConfigSchema = GeneralSettingsSchema.extend(PropsSettingsSchema.shape)
	.extend(CalendarSettingsSchema.shape)
	.extend(RulesSettingsSchema.shape)
	.extend(NotificationsSettingsSchema.shape)
	.extend({
		id: z.string(),
		name: z.string().catch("Calendar"),
		enabled: z.boolean().catch(true),
		holidays: HolidaySettingsSchema.catch(HolidaySettingsSchema.parse({})),
		dashboardGridState: DASHBOARD_GRID_RECORD_FIELD,
		dualDailyGridState: TWO_BY_ONE_GRID_FIELD,
		dailyStatsGridState: TWO_BY_ONE_GRID_FIELD,
		monthlyCalendarStatsGridState: TWO_BY_ONE_GRID_FIELD,
		heatmapMonthlyStatsGridState: TWO_BY_ONE_GRID_FIELD,
	})
	.strip();

export const CustomCalendarSettingsSchema = z
	.object({
		licenseKeySecretName: z.string().catch(""),
		version: z.string().catch("1.1.0"),
		logsPageHeaderState: PageHeaderStateSchema.optional().catch(undefined), // Persisted Logs view header button state
		tutorialCompleted: z.boolean().catch(false),
		checkForReleaseUpdates: z
			.boolean()
			.catch(true)
			.describe(
				"Quietly check GitHub for new Prisma Calendar releases, at most once every 4 hours. When a newer version is published, an 'Update available' badge appears in settings next to the current version, and the update notice below can tell you at startup. No telemetry is sent — only a single anonymous HTTPS request to the GitHub releases API."
			),
		releaseUpdateNotice: z
			.enum(RELEASE_NOTICE_FREQUENCIES)
			.catch("always")
			.describe(
				"When the update check finds a newer version, show a notice as Obsidian starts with an Update button that opens Prisma Calendar's page in the community plugins browser. Needs Check for updates."
			)
			.meta({ title: "Update notice", enumLabels: RELEASE_NOTICE_FREQUENCY_LABELS }),
		syncTimeTracker: z
			.boolean()
			.catch(true)
			.describe(
				"Keep the running time tracker in each planning system's Prisma.md, so every device that syncs the vault can see, continue, pause and stop the same session. The session also survives restarting Obsidian."
			)
			.meta({ title: "Sync running time tracker across devices" }),
		calendars: z
			.array(SingleCalendarConfigSchema)
			.min(1)
			.catch([
				{
					id: "default",
					name: "Calendar",
					enabled: true,
					...GeneralSettingsSchema.parse({}),
					...PropsSettingsSchema.parse({}),
					...CalendarSettingsSchema.parse({}),
					...RulesSettingsSchema.parse({}),
					...NotificationsSettingsSchema.parse({}),
					holidays: HolidaySettingsSchema.parse({}),
					dashboardGridState: DASHBOARD_GRID_RECORD_DEFAULT,
					dualDailyGridState: TWO_BY_ONE_GRID_DEFAULT,
					dailyStatsGridState: TWO_BY_ONE_GRID_DEFAULT,
					monthlyCalendarStatsGridState: TWO_BY_ONE_GRID_DEFAULT,
					heatmapMonthlyStatsGridState: TWO_BY_ONE_GRID_DEFAULT,
				},
			]),
		ai: AISettingsSchema.catch(AISettingsSchema.parse({})),
		caldav: CalDAVSettingsSchema.catch(CalDAVSettingsSchema.parse({})),
		icsSubscriptions: ICSSubscriptionSettingsSchema.catch(ICSSubscriptionSettingsSchema.parse({})),
		// Universal — every plugin carries it under this key so the shared General
		// section can bind to it. See [[spec-logging-config-sinks-and-instrumentation]].
		logging: LoggingSettingsSchema.catch(LoggingSettingsSchema.parse({})),
	})
	.strip();

export type CustomPrompt = z.infer<typeof CustomPromptSchema>;
export type FilterPreset = z.infer<typeof FilterPresetSchema>;
export type CategoryAssignmentPreset = z.infer<typeof CategoryAssignmentPresetSchema>;
export type EventPreset = z.infer<typeof EventPresetSchema>;
export type SingleCalendarConfig = z.infer<typeof SingleCalendarConfigSchema>;
export type CustomCalendarSettings = z.infer<typeof CustomCalendarSettingsSchema>;
export type PrismaCalendarSettingsStore = SettingsStore<typeof CustomCalendarSettingsSchema>;
