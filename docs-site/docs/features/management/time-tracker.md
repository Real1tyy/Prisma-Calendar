# Time Tracker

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
    <source src={useBaseUrl("/video/StopwatchAndMinimizedModal.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

Dedicated stopwatch and active-session control for live time tracking, automatic break calculation, and visible session feedback in the calendar header and on the tracked event.

## Quick Start

1. Run **Create new event with stopwatch** from the command palette (or right-click an existing event and choose **Trigger stopwatch**).
2. A live session begins immediately with the start time set to the current time and the end time set to start + 5 minutes.
3. For a new stopwatch event, the **Active Session** modal opens so you can enter the **Event name** and **Note content**, then click **Done** (or press `Enter` / `Escape`) while tracking continues in the background.
4. Watch the live ticking clock button in the Prisma Calendar header and the highlighted event card on the calendar grid.
5. Click the header session button at any time to open the **Active Session** modal, toggle **⏸ break** / **▶ continue**, edit the event name or note content, assign **Categories**, open the full **Edit Event** modal, or **Delete** the event.
6. Click **⏹ stop** inside the **Active Session** modal — or click the inline **⏹** stop button directly on the tracked calendar event — to finish tracking, update the End Date to the current time, and write accumulated break minutes to the Break property.

## Active Session Header Indicator

While a session is running or paused on break, Prisma Calendar displays a single responsive indicator button in the view header:

- **Live Clock & Title**: Displays a pulsing status icon, the tracked event's title (truncated cleanly on narrow viewports, compact clock-only pill on mobile), and the live elapsed time (`HH:MM:SS`).
- **One-Click Control**: Clicking the indicator opens the **Active Session** modal from any tab in Prisma Calendar.
- **Break State**: When you pause for a break, the indicator switches to an amber pause badge so you can see at a glance that the session is on break.

## Active Session Modal

Clicking the header indicator (or running **Restore minimized event modal** while a session is active) opens the focused **Active Session** modal:

- **Timers**:
  - **Total** (`HH:MM:SS`): Total elapsed time since the session started.
  - **Total Break** (`HH:MM:SS`): Cumulative break duration across all breaks in the session. Saved to the Break property in minutes (with decimal precision) when stopped.
  - **Session** / **Current break** (`HH:MM:SS`): Tracks the current continuous work stretch while running, or the active break duration while paused.
- **Session Controls**:
  - **⏸ break**: Pauses productive work time and starts the break timer.
  - **▶ continue**: Ends the current break, folds its duration into **Total Break**, and starts a fresh work stretch.
  - **⏹ stop**: Ends the session, writes the current time to End Date, saves accumulated break minutes to the Break property, and clears the active session indicator.
- **Inline Fields**:
  - **Event name**: Rename the tracked event in place without stopping the timer.
  - **Note content**: Edit the markdown body of the tracked event note directly.
- **Quick Actions**:
  - **Categories**: Open the category picker for the tracked event.
  - **Edit Event**: Open the full event editor (dates, recurrence, location, custom properties) while preserving the live session in the background.
  - **Delete**: Stop tracking and delete the tracked event note.

## Tracked Event Highlight & Inline Stop

Only the currently tracked event displays stopwatch actions on the calendar:

- **Visual Highlight**: The actively tracked event card is highlighted on the calendar grid with an active border and accent glow.
- **Inline Stop Button (`⏹`)**: The tracked event card renders an inline **⏹** button in its header so you can stop tracking with a single click directly from the calendar grid.
- **Context Menu & File Menu**: Right-clicking an untracked event offers **Trigger stopwatch** to start tracking it (automatically stopping and saving any previous active session). Right-clicking the currently tracked event offers **Stop stopwatch**.

## Background Sync & Auto-Updates

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/MinimizedModalManagement.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

- **Periodic End Time Sync**: While a session is running, the event's End Date is updated on disk every 5 minutes so your note stays current even if Obsidian closes unexpectedly.
- **File Changes & Renames**: Editing the event note in another pane or renaming/moving the file keeps the active session bound to the updated note automatically.
- **File Deletion**: Deleting the tracked note clears the active session automatically with a notification.
- **Chaining Sessions**: Starting a stopwatch on another event or running **Create new event with stopwatch** automatically stops and saves the previous active session first.
- **Quick Commands**:
  - **Create new event with stopwatch**: Starts a new session and opens the Active Session modal.
  - **Restore minimized event modal**: Opens the Active Session modal when a session is running, or restores a minimized draft form.
  - **Stop current event stopwatch**: Stops and saves the active session from the command palette or a hotkey.
  - **Assign categories to minimized event**: Opens the category picker for the active session.

## Integration

- **[Statistics](../organization/statistics)**: Break time is subtracted from event duration for accurate productive-time reporting.
- **[Event Creation](../overview#event-creation--editing)**: General event creation and editing stays focused on scheduling fields while live tracking lives in the Active Session workflow.
- **[Event Presets](../overview#event-presets)**: Apply presets when creating events or when opening **Edit Event** from an active session.

## Configuration

- **Enable/Disable**: Settings → [Calendar] → General → "Show time tracker in event modal" (controls stopwatch availability in menus and commands).
- **Break Property**: Settings → [Calendar] → Properties → "Break property" (default: `Break`).

## Related Features

- [Statistics](../organization/statistics) - Break time subtracted from duration
- [Event Creation](../overview#event-creation--editing) - Creating and editing events
- [Event Presets](../overview#event-presets) - Pre-fill templates
