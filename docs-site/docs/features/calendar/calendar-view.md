# Calendar View

import useBaseUrl from "@docusaurus/useBaseUrl";

The Calendar tab is the main scheduling interface for viewing and interacting with your events. It supports multiple view modes, a customizable toolbar, and a range of visual options.

<div style={{"textAlign": "center", "marginBottom": "2em"}}>

![Calendar View](/img/landing_page.png)

</div>


## View Modes

Prisma Calendar offers five view modes, switchable from the toolbar:

| View | Description |
|------|-------------|
| **Year** (`multiMonthYear`) | Twelve months laid out in a compact grid. Events appear as compact chips with automatic "+more" overflow, color dots show event colors at the top of each day, and the palette matches your Obsidian theme. Click an event to open it, click a day to create one. Prev/Next step a year at a time. |
| **Month** (`dayGridMonth`) | Full month grid with event chips. Color dots indicate events on each day. |
| **Week** (`timeGridWeek`) | Seven-day time grid with hourly slots. Events display at their exact times. |
| **Day** (`timeGridDay`) | Single-day time grid for detailed scheduling. |
| **List** (`listWeek`) | Flat list of events for the current week, sorted chronologically. |

Configure the default view in **Settings → Calendar → View Configuration → Default view**.

### Mobile View

Mobile devices (screen width ≤ 768px) can use a different default view, optimized for smaller screens. Configure in **Settings → Calendar → View Configuration → Default mobile view**.

## Toolbar

The toolbar sits at the top of the calendar and provides quick access to navigation, event creation, filtering, and display controls. Each button can be individually shown or hidden in **Settings → Configuration → Toolbar Buttons**.

{/* TODO: Add annotated screenshot of toolbar with all buttons labeled */}

### Navigation Buttons

| Button | Action |
|--------|--------|
| **Left** (◀) | Navigate to the previous period (previous year, month, week, or day depending on current view) |
| **Right** (▶) | Navigate to the next period |
| **Today** | Jump to today's date |
| **Now** | Scroll to the current time in day and week views. In year and month views, scrolls to today's cell. Not available in list view. |
| **Title** (e.g. "October 2026") | Click to open the Go to date picker — see below |

### Go to Date

To jump straight to a date instead of stepping there with the arrows, click the toolbar title or run the **Go to date** command (bind it to a hotkey in **Settings → Hotkeys**). A small picker opens, prefilled with the date you're currently on — pick a day and press Enter.

The jump keeps whatever view you're in: from Week view you land on the target date's week, from Month view on its month, from Day view on that day. **Navigate back** returns you to where you were, so checking what's already planned around a future date and coming back is two keystrokes.

### Event Creation

| Button | Action |
|--------|--------|
| **Create Event** | Opens the Create Event modal. You can also create events by clicking or dragging on empty calendar space. |

<div style={{"textAlign": "center", "marginBottom": "2em"}}>

![Create Event Modal](/img/create_event_modal.png)

</div>

The Create Event and Edit Event modals include a **Note content** field for the Markdown body of file-backed events. It edits the body the way an Obsidian note does: in **Markdown** mode (the default) you type in Obsidian's own editor, so headings, lists, callouts and links render as you write, and your **Vim key bindings** (Settings → Editor) work here too — the field starts in insert mode, so you can type as soon as the cursor is in it, and **Escape** leaves insert mode without closing the modal. Click **Raw** above the field to edit the plain text instead; the switch lasts until the modal closes, and the next modal opens on **Markdown** again. While the modal is open, the field listens for changes to its backing note: an untouched field updates automatically; after you type, Prisma retains your draft and surfaces a conflict notice if the file changes. Saving a conflict asks before replacing the note body. The content field expands to fit its text without an inner scrollbar in either mode; the modal retains its usual height and scrolls its event fields. The event header, Title field, and divider remain visible while scrolling; select the header's down-arrow button, or press `Ctrl/Cmd+Shift+N`, to scroll to and focus the content field. The up-arrow beside **Cancel** returns to event details. `Enter` in the field adds a new line; `Ctrl/Cmd+Enter` saves the event from any field, the content field included. For more room, the button beside the close button — or `Ctrl/Cmd+Shift+F` — enlarges the modal to fill most of the window with a taller content field; press it again to restore the usual size (desktop only). Your size choice is remembered per modal on the device, so reopening it later keeps the same size. Virtual events do not include the field because they have no backing note.

In Week and Day view, each day column keeps an empty gutter on its right, beside its events. Click the gutter to create a new event at that time, even when events already fill the slot. **Week view create gutter (%)** and **Day view create gutter (%)** in **Settings → Calendar → Event overlap** set its width as a percentage of the column, separately for each view: 3.5 for Week and 1.5 for Day by default, any value up to 50 (decimals such as 4.5 work), or 0 to remove it. The calendar resizes as soon as you change either.

### Zoom Level

| Button | Action |
|--------|--------|
| **Zoom Level** | Displays the current time slot duration (e.g., "10m"). Click to cycle through zoom levels, use **CTRL+scroll** to zoom in and out, or pinch with two fingers on a touch screen. |

Zoom controls the granularity of time slots in day and week views. The default zoom levels are `1, 2, 3, 5, 10, 15, 20, 30, 45, 60` minutes, configurable in **Settings → Calendar → Time Display → Zoom levels**. The viewport stays centered on the same time when zooming.

**Dragging an all-day event into the time grid** turns it into a timed event five time slots long at the current zoom level, never longer than your **Default duration**. With the default 60 minutes, a 1-minute zoom gives a 5-minute event, a 2-minute zoom a 10-minute event, and from a 12-minute zoom up it is 60 minutes. Resize it afterwards to set the length you want.

**Pinch to zoom.** On a phone or tablet, put two fingers on the day or week grid and spread them to zoom in (shorter slots), or pinch them together to zoom out (longer slots). One long pinch steps through several zoom levels — one each time the gap between your fingers grows or shrinks by about a quarter — and the time between your fingers stays in place. Pinching does nothing in month, list and year views.

### Touch Gestures

On a phone or tablet, the calendar responds to these gestures:

| Gesture | Where | What it does |
|---------|-------|--------------|
| **Swipe left** | Anywhere on the calendar | Next period (next day, week or month, depending on the view) |
| **Swipe right** | Anywhere on the calendar | Previous period |
| **Spread two fingers** | Day or week grid | Zoom in (shorter time slots) |
| **Pinch two fingers** | Day or week grid | Zoom out (longer time slots) |
| **Double-tap a day header** | Week or multi-day view | Open that day in day view |

**Moving events by touch.** Press and hold an event to pick it up, then move it. While you drag or resize, the calendar stays still under your finger — in the calendar view, the daily calendar and Bases calendar views alike; hold the event near the top of the time grid (just under the day headers) or near the bottom to scroll the day, or near the left or right edge to move to the previous or next period. A pinch never picks up an event, even with a finger resting on one, and putting a second finger down while you drag doesn't zoom.

**Jumping to the top or bottom.** While you scroll a calendar that is taller than the screen, two round buttons appear at the bottom right: **↑** jumps back to the top (the toolbar and the morning), **↓** jumps to the end of the day or list. Each one shows only when there is somewhere to go in its direction, and both fade away about a second and a half after you stop scrolling, so they never cover the calendar while you read it. They appear on phones and in narrow panes, not in the desktop layout.

**Swiping between periods.** Swipe at any speed: a quick flick and a slow drag both change the period. A swipe has to be mostly sideways, so scrolling up and down through the day never changes the period by accident. Swipes are ignored while you drag or resize an event, and whenever two fingers are on the screen.

**Opening Obsidian's sidebars.** A swipe that starts on the calendar always belongs to the calendar, so it never pulls out a sidebar. To open one, either:

- start the swipe right at the left or right edge of the screen (within about 20 px of it), or
- tap the sidebar buttons in the view header.

### Filtering

| Button | Action |
|--------|--------|
| **Search Input** | Text field for filtering events by title. Case-insensitive. Press Enter or blur to apply. |
| **Expression Filter** | Text field for property-based filtering using JavaScript expressions (e.g., `Status !== 'Done'`). |
| **Filter Presets** (▼) | Dropdown to apply saved filter expressions with one click. Select "Clear" to remove the active filter. |

<div style={{"textAlign": "center", "marginBottom": "2em"}}>

![Filtered Events](/img/filtered_events_modal.png)

</div>

See [Filtering](../organization/filtering) for full documentation on search, expressions, and presets.

### Other Toolbar Buttons

| Button | Action |
|--------|--------|
| **All-day** | Cycles how the all-day strip is displayed in week and day views. See [All-Day Display Modes](#all-day-display-modes). |

### All-Day Display Modes

In week and day views, the **All-day** toolbar button cycles the all-day strip through four modes. The button label shows the current one, and the mode lasts until you close the view.

| Label | All-day strip |
|--------|--------|
| **All-day** | The default — the strip caps at your events-per-day limit and the rest hide behind a **+N more** link. |
| **All-day: full** | The strip stretches to fit every all-day event. No **+N more**, and tall events are no longer clipped. |
| **All-day: only** | Only all-day events are shown: the full strip stays and the timed grid, with its timed events, is hidden. Handy for a week packed with deadlines, holidays and trips. |
| **All-day: off** | The strip isn't shown at all, and the timed grid takes the full height. |

The cap in the first mode comes from **Settings → Calendar → Desktop events per day** / **Mobile events per day**.

Month, year, and list views have no all-day strip, so the button isn't shown there and those views keep their own **+N more** behavior. Return to week or day view and the mode you left it on comes back.

:::note
Reopen the calendar view for toolbar changes to take effect.
:::

## Time Display

Configure the visible time range and slot behavior in **Settings → Calendar → Time Display**:

- **Day start / end hour**: Visible time range in day and week grids (default: 7:00–23:00)
- **Slot duration (minutes)**: Height of each grid slot (default: 30 minutes, range: 1–60)
- **Snap duration (minutes)**: Drag and resize snapping interval (default: 30 minutes, range: 1–60)
- **Zoom levels (minutes)**: Comma-separated list for CTRL+scroll and pinch zoom (default: `1, 2, 3, 5, 10, 15, 20, 30, 45, 60`)

## Visual Appearance

### Display Density

Two density modes control event spacing:

- **Comfortable** (default): Standard spacing between events
- **Compact**: Reduced spacing for more events on screen

Configure in **Settings → Calendar → Visual Appearance → Display density**.

### Event Text Coloring

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/EventTextColour.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

The calendar automatically adjusts event text color based on the event's background color for readability:

- **Default event text color**: Preferred text color (default: white)
- **Alternative event text color**: Fallback used when the default isn't readable enough on the event's background (default: black)

The detection is automatic — the calendar measures the default color's WCAG contrast ratio against the event's background and switches to the alternative only when it falls below a readability floor. **Text contrast sensitivity** sets that floor on a nine-step ladder, so you can dial in exactly how eagerly the alternative kicks in:

- **Always primary color**: never switch — your default color everywhere.
- **Minimal (1.5:1)** through **Balanced (4.5:1)**: the floor rises in half-steps (1.5, 2, 2.5, 3, 3.5, 4, 4.5). Lower floors keep your default color on more backgrounds — e.g. a bright green (≈2.8:1 for white text) keeps white text at the default **Moderate (2.5:1)** but switches at **Prefer primary (3:1)**. 4.5:1 is the WCAG AA level for normal text.
- **Maximum contrast**: always use whichever of the two colors contrasts more with the background.

Configure all three settings in **Settings → Calendar → Visual Appearance**.

### Other Visual Options

- **All-day event columns**: In the daily view, multiple all-day events sit side by side when there is enough horizontal space, with width proportional to content. Events wrap to new rows when they don't fit

![All-day events as columns in daily view](/img/multiple_all_day_events_daily.png)

- **All-day event height**: Maximum pixel height for each event in the all-day section of the weekly and daily views before it scrolls internally (30–500px, default: 75px). Month and year cells, the "+more" popover and the **All-day: full** strip show every event at its full height, each in its own band
- **Past event contrast**: Dims past events (0% = invisible, 100% = normal, default: 70%)
- **Show color dots**: Color indicator dots in month and year view cells (enabled by default)
- **Thicker hour lines**: Bolder full-hour dividers in day/week views (enabled by default)
- **Show duration in event title**: Appends duration in parentheses after the title for timed events, e.g., "Meeting (2h 30m)" (enabled by default)
- **Show decimal hours**: Displays durations as decimal hours (e.g., 2.5h) instead of formatted (e.g., 2h 30m)
- **Day cell coloring**: Configurable gradient background for day cells, with optional month boundary mode. See [Day Cell Coloring](#day-cell-coloring) below.

## Day Cell Coloring

The **Day cell coloring** dropdown controls the background coloring of day cells in the calendar. There are three modes:

### Off (default)

No custom background is applied to day cells. The calendar uses its default appearance.

### Uniform

All day cells receive a single gradient background using the **Day background color** picker that appears below the dropdown. This gives the entire calendar a consistent tinted look. Pick any color — the calendar applies it as a subtle gradient overlay on every cell.

### Month boundary

Day cells alternate between two gradient colors based on their month, using the **Even month color** and **Odd month color** pickers that appear below the dropdown:

- **Even month color** — applied to January, March, May, July, September, November
- **Odd month color** — applied to February, April, June, August, October, December

Since adjacent months always have different parity, this creates a clear visual boundary wherever one month ends and the next begins — useful in week views that span two months or in month views that show overflow days from neighboring months.

### Behavior details

- Colors are applied as gradient overlays, so they blend naturally with your theme's background.
- **Today highlighting** and **hover states** are preserved and take priority over the coloring.
- Out-of-month overflow days (the faded days in month view) use a slightly stronger tint for additional contrast.
- Changes take effect immediately — no need to reopen the calendar.

Configure in **Settings → Calendar → Visual Appearance → Day cell coloring**.

## Sticky Headers

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/StickyHeader.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

Sticky headers keep context visible while scrolling in day and week views:

- **Sticky day headers**: Pins the day/date column headers at the top of the viewport
- **Sticky all-day events**: Pins the all-day event section below the day headers (or at the top if day headers are not sticky)

When both are enabled, the all-day section sticks directly below the day headers with no gap.

These options only affect day and week views where vertical scrolling occurs. Month and list views are not affected.

Configure in **Settings → Calendar → Visual Appearance**.

## Event Interaction

- **Enable event preview**: Hover previews inside the calendar (enabled by default)
- **Event hover tooltips**: Displays event name with time/duration, file path, frontmatter properties, and the first three lines of note content
- **Show current time indicator**: Red time line in day/week views (enabled by default)
- **Highlight upcoming event**: Highlights the next upcoming event (enabled by default)
- **Skip underscore properties**: Hides properties starting with `_` from event chips (enabled by default)

Configure in **Settings → Calendar → Event Interaction**.

{/* TODO: Add screenshot showing event tooltip on hover */}

### Removing stale events

If an event's underlying note is deleted or moved outside the calendar, the event can briefly linger on the grid with nothing behind it. Clicking, right-clicking, or dragging such a stale event removes it from the calendar — instead of failing to open or edit a file that no longer exists.

### Scrolling while dragging

In day and week views, hold a dragged event near an edge of the grid and the calendar follows along so you can drop it somewhere that's currently off-screen:

- **Left or right edge** — pages to the previous or next period, so you can move an event to another week or day without letting go.
- **Top or bottom edge** — when you're zoomed in far enough that the whole day doesn't fit, the grid scrolls slowly up or down so you can drop the event on an earlier or later time. Rest the event against the edge to keep scrolling; move back toward the middle to stop.

The pause before paging at the left/right edge is the **Drag edge scroll delay** setting; vertical scrolling starts as soon as you reach the top or bottom edge.

Drops stay precise across a page: after the calendar pages to another week, the event lands on the slot under your cursor and keeps its duration — even when the destination week shows a different number of all-day events. All-day events can be dropped anywhere within a day's all-day strip, not just at its top edge, and the strip always keeps a comfortable minimum height so it's an easy target. While you're dragging, the all-day strip holds a steady height and renders it as normal day cells — no gap or empty band appears when the destination week has fewer all-day events — and the event you're holding stays visible under the cursor everywhere, including over the strip.

## Event Overlap

Control how events display when they share the same time, and whether you can schedule one on top of another:

- **Allow slot event overlap**: how week and day views draw timed events that overlap (default: enabled).
  - **Enabled**: events cascade like cards, the way Google Calendar and Notion Calendar draw a busy afternoon. Later events are drawn on top, offset to the right, and the earliest event keeps the most width. Each covered event's text wraps inside the part that stays visible, so no title runs underneath another event.
  - **Disabled**: each event gets its own column, side by side, and nothing covers anything.
- **Allow event overlap**: whether you can drag or resize an event onto a time another event already occupies. When disabled, a drop that would create a new double booking is refused: the cursor shows a no-entry sign and the event springs back. An event that already overlaps another can still be moved, including out of that overlap. It does not change how events are drawn (default: enabled)
- **Event stack limit**: Maximum events to stack before showing "+more" link (1–10, default: 4)
- **Desktop max events per day**: Maximum events per day on desktop before "+more" (0–20, 0 = unlimited, default: 0)
- **Mobile max events per day**: Maximum events per day on mobile before "+more" (0–20, 0 = unlimited, default: 4)

Configure in **Settings → Calendar → Event Overlap**.

### Day Overflow Popover

When a day holds more events than its cell can show, the cell ends with a **+N more** link. Clicking it opens a popover listing every event on that day — each with its time, title and property pills, one per row.

The popover is as tall as the screen allows: it starts at the day cell and extends to roughly 30px above the bottom of the window, scrolling inside when the day has more events than fit. If the day sits low on the screen, the popover moves up so it still gets a usable height. Click an event to open it, or close the popover with the ✕, `Esc`, or a click outside.

From the all-day row of a week or day view, the popover starts at the day header, however far down you have scrolled. With **Sticky all-day events** on, it stays in place beside the pinned row while you scroll.

Year view always shows a **+N more** link on busy days — its month cells are too small to list events in full. In Month view the link appears once **Desktop max events per day** (or **Mobile max events per day**) is set above zero.

## Hide Weekends

Toggle Saturday and Sunday visibility in **Settings → Calendar → View Configuration → Hide weekends**.

## First Day of Week

Set which day starts the week (0 = Sunday, 1 = Monday, etc.) in **Settings → Calendar → View Configuration → First day of week**.

## Indexing Indicator

When you open the calendar, Prisma scans your vault to build its event index. While that scan runs, a spinner appears centered over the grid so it's clear the calendar is still loading rather than empty. The overlay clears automatically the moment indexing finishes.

The same overlay reappears (labelled **Re-indexing calendar events…**) if Prisma needs to rebuild the index later — for example after a bulk change to your vault.

## Loading Busy Ranges

A range with many events, usually a year or a busy month, opens right away as an empty grid and fills in from its first day onwards. A progress bar under the toolbar counts the events drawn so far, and [color dots](#other-visual-options) mark the days that have events before their tiles arrive.

You can keep using Prisma while it fills. Switch to another view or step to another period and the rest of the load is cancelled, so a click on **year** by mistake costs you nothing. When notes change in the background, their tiles are updated in place.

## Mobile layout

On a phone — or any pane narrower than 768px — the calendar adapts so every view stays usable:

- **The header opens collapsed.** All that's left of it is a **▾** in the view header, beside the capacity figure (or the calendar's name) and **Tabs**, so the grid starts right below. Tap it and the header opens to two rows: the arrows, **Create**, **Filters** and **Nav** on the first; the hidden-events button, **Events**, **Batch**, the all-day control and **Views** on the second. Tap **▴** to fold it away again. If a row ever can't fit, it continues on the next line rather than cutting a button off.
- **Tabs is in the view header on every tab.** It shows or hides the row of view tabs, and it's one setting for all of them: hide the tabs on the calendar and they're hidden on Heatmap too, and the other way round.
- **Nav and Views are each one tap away.** **Nav** shows or hides a row with **Today**, **Now** and the date — shortened to fit: **Nov 4** in day view, **Nov 2 – 8** in week view, **Nov 2026** in month view. **Views** shows or hides the **year / month / week / day / list** row. **Tabs** and **Nav** stay the way you leave them: collapsing the header keeps them showing (with the header folded away, the Nav row sits alone under the tabs), and they are remembered on this device the next time you open Obsidian. **Views** starts hidden and folds away with the header. **Batch Select** is shortened to **Batch**.
- **Filtered and skipped events share one button.** When a filter hides events or some are skipped, an eye icon appears in the second row. Tap it for a menu with **N filtered** and **N skipped**; each opens its list. With nothing hidden, the icon isn't shown.
- **Batch selection keeps to the point.** **Exit** sits right next to the date while you select.
- **The view tabs take one row.** Tabs are placed in order, and any that don't fit are skipped while later, narrower ones still get the space; the rest sit behind **⋯**, a scrollable list that includes each Dashboard sub-view. The tab you're on always stays on the row.
- **Untracked events live in the sidebar drawer** — see [Untracked Events](../events/untracked-events.md). On a phone or tablet, search boxes in the panel and in dialogs don't open the keyboard by themselves — tap the box when you want to type. Creating an event is the exception: the cursor starts in the title, since naming the event is the first thing you do.
- **The view header shows one readout.** With [capacity tracking](../views/capacity-tracking.md) on, the header shows the capacity figure in place of the calendar's name, in whole hours and without its ⏱ (**12h / 14h (86%)**) so it fits beside the **▾** and **Tabs**; with it off, it shows the name. On a very narrow screen the figure is shortened with **…** rather than covered.
- **The capacity figure stays on the calendar.** On every other tab the view header shows only its toggles.
- **Heatmap, Timeline and Gantt open on just the view.** Their toolbar (filter presets, expression and search, Heatmap's **Yearly / Monthly**, Gantt's **Create**) folds behind a **▾** in the view header; tap it to show the toolbar and **▴** to hide it again, and whatever you typed stays. Their navigation (the arrows, the year or date, **Today** / **Now**) sits behind **Nav** beside it, as on the calendar. Both choices apply to all three tabs and are remembered on this device.
- **Every text field can hide the keyboard.** While you type in any Prisma field — event and session titles, a note's **Raw** view, search and filter boxes, the settings — a round keyboard button floats above the on-screen keyboard, at the right edge. Tap it to put the keyboard away without leaving the screen you are on. In a note's **Markdown** view, Obsidian's own editor toolbar shows the same button.
- **The Events dialog fits the screen.** Its tabs scroll sideways, and each event is a card with its details on top and **Category**, **Nav** and **Disable** underneath.
- **View toolbars wrap instead of clipping.** On Timeline, Heatmap, and Gantt the filter controls and the **Search events…** box move onto their own row rather than being cut off the right edge, so the search stays reachable.
- **The view-header actions trim to fit.** The header shows only as many action buttons as fit the available width and always keeps the **Manage** button reachable, instead of letting the buttons overflow off the edge. The hidden ones stay one tap away in the action manager. This applies on desktop too — a narrow pane shows fewer buttons.
- **Split views stack vertically and scroll.** Dual Daily, Daily + Stats, Monthly + Stats, and the Dashboard show their panels in a single full-width column you scroll through, and each panel scrolls to reveal its full distribution chart instead of cropping the bottom. The chart's legend is hidden at phone width so the pie itself stays visible — the figures remain in the table below it and in each slice's tooltip.
- **The yearly heatmap scrolls sideways.** The full 12-month grid keeps its size and starts at January; swipe horizontally to reach the later months.
- **Settings and the event modal reflow to fit.** The color-rule, filter-preset, and category editors in **Settings** stack onto two rows at narrow width — the expression / name field on top, the color and controls below — so the inputs are wide enough to type in. The Create / Edit Event modal centers its title with the **Virtual** toggle inline, keeps each checkbox and toggle on one line with its label, and keeps the date picker readable next to compact **Now** / **Fill** buttons.
- **Tap an event to open its menu.** The menu starts with the event's name (and its duration, for a timed event), so you can see which event you tapped even though the menu covers it. **Open** and **Edit event** come next: **Open** opens the note in a new tab, and **Edit event** opens the edit form. The configurable **Open file** and **Edit event** items are left out of this menu whatever your menu settings, so neither appears twice; desktop keeps your configured order. See [Event name heading](../../configuration/toolbar-and-menus.md#event-name-heading).
- **Hold an event to drag it.** A long press leaves the menu closed, and starting a drag dismisses an open event menu. Hold the dragged event near the left or right edge to page the calendar, or near the top or bottom edge to scroll through the day.

This is driven by the available width, so a narrow side-dock pane on desktop gets the same treatment. Pair it with a [Default mobile view](#mobile-view) to land on the most useful view when you open the calendar on a phone.

## See Also

- [Configuration](../../configuration/calendar-ui) for the full settings reference
- [Filtering](../organization/filtering) for search, expression filters, and filter presets
- [Color Rules](../organization/color-rules) for event background coloring
- [Hotkeys](../advanced/hotkeys) for keyboard shortcuts in the calendar view
- [Batch Operations](../management/batch-operations) for multi-select mode
