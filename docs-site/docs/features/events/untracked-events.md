# Untracked Events

import useBaseUrl from "@docusaurus/useBaseUrl";

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/UntrackedEvents.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

**Untracked events** are an inbox for events that don't have date properties yet. They live in two places: the **dropdown** in the calendar toolbar for a quick peek, and a **persistent sidebar panel** for planning a whole week without giving up the calendar view.

## Overview

Events are considered **untracked** when they have **none** of the following properties:
- Start Date
- End Date
- Date

These events won't appear on the calendar but are accessible from the dropdown for easy scheduling.

### Filtering Untracked Events

Filter which untracked events appear using JavaScript expressions in **Settings → Rules & Filters → Untracked Event Filtering**.

- Filters apply when files are indexed
- Events must pass all filter expressions to appear
- Works identically to calendar event filtering
- Changes apply immediately

See [Filtering](../organization/filtering.md) for expression syntax and examples.

## Features

### View Untracked Events

The dropdown appears in the calendar toolbar as an **"Untracked"** button. Click to see all untracked events.

![Untracked Events Dropdown](/img/untracked-dropdown.png)

Each event shows:
- Event title (ZettelID stripped for clean display)
- Configured display properties (frontmatter fields)
- Color coding based on your color rules
- Search bar to filter by title

### The Sidebar Panel

The same list, parked in an Obsidian sidebar leaf so it stays visible beside the calendar instead of covering it. Use it when you're planning a whole week and want the unscheduled pile permanently in view.

Open it with **"Toggle untracked events sidebar"** from the command palette, or with **"Open in sidebar"** at the top of the `⋮` dropdown. Running the command again closes the panel.

Because the panel has the room the dropdown doesn't, each row shows more:
- Every configured display property on its own line, un-truncated
- The note's parent folder

Everything else matches the dropdown — same search, same colour rules, same create button, same `▶` start-tracking button, same double-click-to-open. Each calendar gets its own command and its own panel, listing only that calendar's untracked events.

**Which sidebar?** **Settings → General → Interface → Untracked events sidebar** — pick **Left sidebar** or **Right sidebar** (default: right). The next toggle opens the panel there.

Obsidian restores the panel on restart if it was open when you closed the app.

### Start Tracking

Hover over any untracked event to reveal a **▶** button on the right side. Clicking it converts the untracked event into a full timed event and starts the time tracker. Any currently running time tracker session is automatically stopped first.

Requires the time tracker to be enabled in **Settings → Time Tracker → Enable Time Tracker**.

### Create from Dropdown

A **"+ Create untracked event"** button at the top of the dropdown opens the create modal — identical to the "Create new untracked event" command.

### Drag & Drop — Into the Calendar

Drag any untracked event — from the dropdown **or** the sidebar panel — onto the calendar to assign it a date:

**Timed events:**
1. Drag the event out of the dropdown or sidebar
2. Drop on a time slot in week/day view
3. Start time is set to the drop time
4. End time is calculated from default duration (configurable in settings)

**All-day events:**
1. Drag the event out of the dropdown or sidebar
2. Drop on a day in month view, or on the all-day row in week view
3. Start day property is set and All Day is set to true

Dragging from the sidebar is the easier of the two: it sits beside the grid, so your drop target is visible the whole time and the panel never has to move out of the way.

### Drag & Drop — Back Out of the Calendar

Remove dates from calendar events to make them untracked again:

1. **Drop on "Untracked" button** (dropdown closed) — drag any calendar event onto the button
2. **Drop in open dropdown** (dropdown open) — drag any calendar event into the dropdown area
3. **Drop on the sidebar panel** — drag any calendar event onto the open panel

Date properties (Start Date, End Date, Date, All Day) are all cleared, and the event reappears in both surfaces.

A drop only counts for the calendar it belongs to: dropping calendar A's event on calendar B's sidebar does nothing. Dragging between an Obsidian **popout window** and the main window is not supported — the calendar and the panel have to be in the same window.

### Make Untracked — Context Menu

Right-click any event on the calendar and pick **"Make untracked"** to clear its date properties and move it back into the dropdown. This is the keyboard/right-click equivalent of dragging the event onto the Untracked button — identical effect, no drag required.

### Smart Behavior

- **Auto-hide while dragging**: If you hover over the dropdown for over 1 second while dragging, it temporarily hides to unblock the calendar view
- **Stays open after operations**: Dropdown remains open after dropping events, so you can process multiple events without reopening
- **Reactive updates**: Dropdown refreshes automatically when files change

### Undo/Redo Support

All drag & drop operations support full undo/redo. The calendar updates automatically when you undo/redo.

### Display Properties

Configure which frontmatter properties to show:

**Settings → [Your Calendar] → Display Properties → Untracked Events**

Example: `Status, Priority, Project, Tags`

One setting drives both surfaces. The dropdown lays the properties out compactly on one scrollable line; the sidebar gives each one its own line, un-truncated. Properties render with proper formatting — links are clickable, lists are comma-separated.

### Color Rules

[Color rules](../organization/color-rules.md) automatically apply to untracked events. Events matching your rules display with the appropriate colors in the dropdown.

### Search

Filter untracked events by typing in the search bar at the top of either surface. Searches event titles (case-insensitive), ignores ZettelIDs, and updates instantly.

On desktop the cursor is placed in the search bar as soon as the dropdown opens. On a phone it isn't, so the keyboard doesn't cover the list — tap the bar when you want to search. On a phone the dropdown also opens as a full-height panel centred on the screen rather than below the button.

## Configuration

- **[Configuration Guide](../../configuration/general#parsing)** — Enable/disable, display properties, default duration
- **[Hotkeys](../advanced/hotkeys.md#toggle-untracked-events-dropdown)** — Toggle command and hotkey setup

## Double-Click to Open

Double-click any event in the dropdown to open its note file. Single-click initiates drag, so use double-click to open.
