# Filtering
import useBaseUrl from "@docusaurus/useBaseUrl";

Prisma Calendar provides multiple powerful ways to filter events, from simple text search to advanced property-based expressions. These filtering options work together to help you focus on exactly what matters.

## Overview

Prisma Calendar supports filtering for two types of events:
- **Calendar Events**: Events with dates that appear on the calendar
- **Untracked Events**: Events without dates that appear in the untracked events sidebar panel

Both use the same JavaScript expression syntax but are configured separately.

## Unified Filtering Across All Views

The search bar, expression filter, and filter presets are available across all four views:
- **Calendar** — filter bar in the calendar toolbar
- **Timeline** — filter bar above the timeline
- **Heatmap** — filter bar above the heatmap grid
- **Gantt** — filter bar above the Gantt chart

All views share the same filtering behavior: title search, expression-based property filtering, and one-click filter presets. Filtering is applied in real time — the view updates as you type.

## Three Ways to Filter

### 1. Search Bar (Simple Text Filter)

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/FilteringBySearching.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

The **Search Bar** lets you quickly filter events by title:

- **Location**: Calendar toolbar (left side), or the filter bar in Timeline, Heatmap, and Gantt views
- **Usage**: Type any text to show only events whose titles contain that text
- **Features**:
  - Case-insensitive search
  - Press Enter or blur the input to apply immediately
- **Hotkey**: Use the `Focus search` command to jump directly to the search input

**Example:**
```
Type "meeting" → Shows only events with "meeting" in the title
```

### 2. Expression Filter (Advanced Property Filter)

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/ManualFilteringExpression.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

The **Expression Filter** enables powerful, property-based filtering using JavaScript expressions:

- **Location**: Calendar toolbar (next to search bar), or the filter bar in Timeline, Heatmap, and Gantt views
- **Usage**: Enter JavaScript expressions that reference frontmatter properties
- **Features**:
  - Access any frontmatter property by name (e.g., `Status`, `Priority`)
  - Use full JavaScript operators (`===`, `!==`, `&&`, `||`, `!`)
  - Supports array methods (`includes()`, `length`, etc.)
  - Evaluates against all frontmatter properties
- **Hotkey**: Use the `Focus expression filter` command to jump to the filter input

**Examples:**
```javascript
// Show only high-priority items
Priority === 'High'

// Show active tasks (not done)
Status !== 'Done'

// Show items with 'urgent' tag
Tags && Tags.includes('urgent')

// Complex: High-priority active work tasks
Project === 'Work' && Priority === 'High' && Status !== 'Done'

// Show tasks due soon or high priority
(Priority === 'High') || (DueDate && new Date(DueDate) < new Date())
```

### 3. Filter Presets (Quick Access)

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/FilteringPresets.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

**Filter Presets** let you save and reuse common filter expressions:

- **Location**: Dropdown (▼) in calendar toolbar and filter bars across all views
- **Setup**: Configure in Settings → Rules → Filter Presets
- **Features**:
  - Save named presets with custom expressions
  - One-click application from dropdown
  - **Default filter preset**: Pick one of your presets in Settings → Rules → Filter Presets to pre-fill its expression into the filter bar whenever a Calendar, Timeline, Heatmap, or Gantt view opens (defaults to **None**). You can still edit or clear the filter for the current session without changing the setting.
  - "Clear" option to reset filters
  - Hotkey support via `Open filter preset selector` command

:::note
The preset dropdown works on its own — you don't need to also enable the **Expression Filter** toolbar button. Selecting a preset applies its expression in the background, so you can keep the ▼ dropdown as the only filter control in your toolbar.
:::

**Setting Up Presets:**
1. Go to Settings → Prisma Calendar → Rules → Filter Presets
2. Click "Add Preset"
3. Enter a name (e.g., "High Priority Tasks")
4. Enter the expression (e.g., `Priority === 'High' && Status !== 'Done'`)
5. Access from the ▼ dropdown in the calendar toolbar

Presets are also offered when you export or import an `.ics` file and when you add or edit a CalDAV account or ICS subscription, so the same rule decides what moves in and out of your vault — see [Filtering imports, exports and syncs](../advanced/integrations#filtering-imports-exports-and-syncs).

## Highlight Events Without Categories

The **"Highlight events without categories"** command temporarily highlights all events missing category assignments, making it easy to identify which events need category assignment.

**How to use:**
- **Command**: Open command palette (Ctrl/Cmd+P) and search for "Highlight events without categories"
- **Duration**: Events are highlighted for 10 seconds
- **Visual feedback**: Events without categories are visually highlighted in the calendar view

**Note**: The category property name is configurable in Settings → Properties → "Category property" (default: `Category`).

## Highlight Events With Category

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/HighlightEventsWithCategory.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

The **"Highlight events with category"** command opens a modal that lets you select a specific category and temporarily highlights all events assigned to that category. This makes it easy to visually identify events belonging to a particular category across your calendar.

![Category Select Modal](/img/category_select_modal.png)

**How to use:**
- **Command**: Open command palette (Ctrl/Cmd+P) and search for "Highlight events with category"
- **Modal**: All available categories are shown immediately with a search bar
- **Selection**: Click a category to select it, then click "Highlight" or press Enter to confirm
- **Quick submit**: Type to filter, then press Enter to highlight the first matching category
- **Duration**: Events with the selected category are highlighted for 10 seconds
- **Auto-close**: The modal automatically closes after highlighting

**Features:**
- All categories are visible immediately — no extra clicks needed
- Search bar filters categories in real time as you type
- Only one highlight can be active at a time (triggering a new highlight replaces the previous one)

**Note**: The category property name is configurable in Settings → Properties → "Category property" (default: `Category`).

## How Filters Work Together

All active filters are **combined with AND logic**. An event must pass all active filters to be displayed:

```
Visible = (Search Filter) AND (Expression Filter) AND (Settings Filter)
```

**Example:**
- Search: "meeting"
- Expression Filter: `Status !== 'Done'`
- Result: Shows only events with "meeting" in the title AND Status is not "Done"

## Settings-Based Filtering

Each calendar also has **persistent filter expressions** in its settings:

-   **Reference frontmatter properties directly by name** (e.g., `Status`, `Priority`)
-   **An event is displayed only if the expression evaluates to `true`**
-   **Use `&&` (AND) and `||` (OR)** to combine multiple conditions as needed
-   These filters are **permanent** and apply every time the calendar loads

### Calendar Event Filtering

Configure permanent filters for calendar events in **Settings → Rules & Filters → Event Filtering**:

```javascript
Status !== 'Inbox'
Priority === 'High'
```

These filters apply to every event the calendar shows: notes, virtual events (matched on their properties) and the upcoming occurrences of recurring events (matched on the source note's properties).

When you save a filter change, the calendar re-evaluates indexed events automatically. Matching events appear and excluded events disappear without a manual refresh.

### Untracked Event Filtering

Configure filters for untracked events separately in **Settings → Rules & Filters → Untracked Event Filtering**:

```javascript
Status !== 'Inbox'
Type === 'Task'
!_Archived
```

**Key differences from calendar event filtering:**
- Only affects events in the untracked events sidebar panel

## Building Complex Filters with JavaScript Logic

You can create sophisticated filtering logic using standard JavaScript operators. Here are some examples:

### Simple Filters
```javascript
// Show only high-priority items
Priority === 'High'

// Show everything except completed tasks
Status !== 'Done'

// Show items tagged with 'urgent'
Tags && Tags.includes('urgent')
```

### Complex Filters with AND/OR Logic
```javascript
// High-priority active tasks for Project Phoenix
Project === 'Project Phoenix' && Priority === 'High' && Status !== 'Done'

// Show urgent items OR high-priority work items
(Tags && Tags.includes('urgent')) || (Priority === 'High' && Category === 'Work')

// Show active tasks from multiple projects
(Project === 'Phoenix' || Project === 'Atlas') && Status !== 'Done'

// Complex conditional logic
Status === 'Active' && (Priority === 'High' || (DueDate && new Date(DueDate) < new Date()))
```

The filter expression is **fully flexible** - you can combine as many conditions as needed using JavaScript's logical operators.

## Viewing Filtered Events

### Filtered Event List Modal

When you have active search or expression filters, you might wonder what events are being hidden. The **Filtered Event List Modal** shows you exactly which events are currently excluded by your active filters.

![Filtered Events Modal](/img/filtered_events_modal.png)

*View all events hidden by your active filters with search functionality*

- **Access**: Command palette → "Show filtered events"
- **Shows**: All events that don't pass current search and expression filters
- **Features**:
  - Search within filtered events by name
  - Category-colored rows — each row is tinted with the event's category color and a colored left border for quick visual identification
  - Click any event to open its file

## Keyboard Shortcuts

Several filtering commands can be assigned hotkeys for quick access:

- `Focus search` - Jump to the search bar input
- `Focus expression filter` - Jump to the expression filter input
- `Open filter preset selector` - Open the filter presets dropdown
- `Show filtered events` - Open modal showing events hidden by active filters
- `Highlight events without categories` - Highlight events missing category assignments
- `Highlight events with category` - Open modal to select and highlight events by category

For a complete list of available commands and how to set up hotkeys, see the [Hotkeys documentation](../advanced/hotkeys.md).


## Troubleshooting

### Events Not Showing
1. **Check all active filters**: Search, expression, settings, and preset filters all apply
2. **Clear filters one by one**: Identify which filter is excluding your event
3. **Test expressions**: Use the browser console to test filter logic
4. **Verify property names**: Ensure property names match your frontmatter exactly (case-sensitive)

### Invalid Expressions
-   **Check console**: Invalid expressions are logged with detailed error messages
-   **Common issues**:
    - Missing closing parenthesis: `(Status === 'Done'` ❌ → `(Status === 'Done')` ✅
    - Single equals: `Status = 'Done'` ❌ → `Status === 'Done'` ✅
    - Undefined properties: `Tags.includes('urgent')` ❌ → `Tags && Tags.includes('urgent')` ✅
