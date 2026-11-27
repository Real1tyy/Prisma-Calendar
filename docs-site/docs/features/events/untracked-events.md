# Untracked Events

**Untracked events** are an inbox for events that don't have date properties yet. They live in a **sidebar panel** beside the calendar, so you can plan a whole week with the unscheduled pile in view and drag items straight onto the grid.

## Overview

Events are considered **untracked** when they have **none** of the following properties:
- Start Date
- End Date
- Date

These events don't appear on the calendar; you find and schedule them from the sidebar panel.

### Filtering Untracked Events

Filter which untracked events appear using JavaScript expressions in **Settings → Rules & Filters → Untracked Event Filtering**.

- Filters apply when files are indexed
- Events must pass all filter expressions to appear
- Works identically to calendar event filtering
- Changes apply immediately

See [Filtering](../organization/filtering.md) for expression syntax and examples.

## The Sidebar Panel

The panel is a tab in Obsidian's sidebar that belongs to its calendar:

- **It appears while the calendar is open.** As long as a calendar is the view in your main area, its panel is in the sidebar. Open a note, a canvas or anything else and the panel is removed; switch back to the calendar and it returns. Clicking into the panel itself doesn't count as leaving the calendar.
- **Bases calendars get it too.** A [Bases calendar](../views/bases-calendar-view.md) set to a calendar shows that calendar's panel, whether you open the `.base` file or a note that embeds it. Switch the base to another view and the panel is removed. Dragging rows onto a Bases calendar isn't supported; schedule from the calendar view.
- **Each calendar has its own.** With several calendars, you see the panel of the calendar you're looking at, listing only that calendar's untracked events. The tab's tooltip names it: **Untracked events (Main Calendar)**.
- **On by default, on the right.** Choose the side, or turn the panel off, in **Settings → Calendar → Untracked events sidebar**:
  - **Show untracked events sidebar** — on or off.
  - **Sidebar placement** — **Left sidebar** or **Right sidebar**.

  Both take effect immediately: switching sides moves the open panel, and turning it off removes it.
- **Jump to it from the keyboard.** Each calendar has a **"Show untracked events (Main Calendar)"** command (named after the calendar). It opens the sidebar if it is collapsed, brings the panel to the front if another tab is showing, and puts the cursor in the search box. If the panel is already in front, it does nothing. Bind it to a hotkey in **Settings → Hotkeys**.
- **Close it for now.** Closing the tab hides the panel until you next come back to the calendar or run its **Show** command; the setting stays on.

When the panel appears, it comes to the front of an open sidebar but never opens a collapsed one, and the calendar keeps the keyboard focus. On a phone it sits in the sidebar drawer — swipe the drawer open to see it, or run the **Show** command.

Each row shows:
- Event title (ZettelID stripped for clean display)
- The note's parent folder
- Every configured display property on its own line, un-truncated
- Color coding based on your color rules

### Search

Filter untracked events by typing in the search bar at the top of the panel. Searches event titles (case-insensitive), ignores ZettelIDs, and updates instantly.

### Create

A **"+ Create untracked event"** button at the top of the panel opens the create modal — identical to the "Create new untracked event" command.

### Start Tracking

Hover over any untracked event to reveal a **▶** button on the right side. Clicking it converts the untracked event into a full timed event and starts the time tracker. Any currently running time tracker session is automatically stopped first.

### Double-Click to Open

Double-click any row to open its note. A single click starts a drag, so use double-click to open.

### Grouping by a Property

Set **Group by property** in **Settings → Calendar → Untracked events sidebar** — say `Status` — and the panel sorts your untracked events by that property's value:

- **A tab per value, plus All.** Every tab shows how many events it holds, and the counts follow the search box. A group tab lists only its own events; **All** shows every group as a section.
- **Collapsible sections.** On **All**, click a section's header to fold it away, or use **Collapse all** / **Expand all**.
- **Drag between groups to change the value.** Drop a row on another section, another tab, or the open group's list, and I write that value into the note's frontmatter. Dropping on **No Status** removes the property. Each move undoes like any other edit.
- **Park an event straight into a group.** Dragging a block from the calendar onto a section or tab clears its dates and sets the group's value in one step — one undo restores both.

The groups listed under **Group values** (for example `Todo`, `Doing`, `Done`) always appear in that order, even while empty, so there is always somewhere to drop. Any other value found in your notes gets its own group after them, alphabetically, and events without the property land in **No Status** (named after your property), which shows only while it holds something. A list property is grouped by its first item.

## Drag & Drop — Into the Calendar

Drag any row from the panel onto the calendar to give it a date. The panel sits beside the grid, so your drop target stays visible the whole time.

**Timed events:**
1. Drag the row out of the panel
2. Drop on a time slot in week/day view
3. Start time is set to the drop time
4. End time is calculated from default duration (configurable in settings)

**All-day events:**
1. Drag the row out of the panel
2. Drop on a day in month view, or on the all-day row in week view
3. Start day property is set and All Day is set to true

## Drag & Drop — Back Out of the Calendar

Drag any event from the calendar onto the panel to remove its dates and make it untracked again. Date properties (Start Date, End Date, Date, All Day) are all cleared and the event appears in the panel.

Dragging toward the side where the panel is never pages the calendar out from under you: holding an event over the panel keeps the current week, and passing over the calendar's edge on the way there doesn't page either. To page the calendar during a drag on that side, rest the pointer at the calendar's own edge (still on the calendar, not the panel) for a moment. On the side without the panel, the edge pages as soon as you reach it.

A drop only counts for the calendar it belongs to: dropping calendar A's event on calendar B's panel does nothing. Dragging between an Obsidian **popout window** and the main window is not supported — the calendar and the panel have to be in the same window.

### Make Untracked — Context Menu

Right-click any event on the calendar and pick **"Make untracked"** to clear its date properties and move it into the panel — the same effect as dragging it there, no drag required.

### Undo/Redo Support

All drag & drop operations support full undo/redo. The calendar updates automatically when you undo/redo.

## Display Properties

Configure which frontmatter properties each row shows:

**Settings → [Your Calendar] → Display Properties → Untracked Events**

Example: `Status, Priority, Project, Tags`

Properties render with proper formatting — links are clickable, lists are comma-separated.

## Color Rules

[Color rules](../organization/color-rules.md) automatically apply to untracked events. Rows matching your rules display with the appropriate colors.

## Configuration

- **[Configuration Guide](../../configuration/general)** — Show the panel, which sidebar, display properties, default duration
- **[Hotkeys](../advanced/hotkeys.md#toggle-untracked-events-sidebar)** — Toggle command and hotkey setup
