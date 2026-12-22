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

1. Run **Create new event with stopwatch** from the command palette, or right-click an existing event and choose **Trigger stopwatch** (start now) or **Continue stopwatch** (keep counting from the event's own start).
2. A live session begins immediately. **Trigger stopwatch** sets the start time to now and the end time to start + 5 minutes; **Continue stopwatch** keeps the event's start time and moves its end time to now if it is already in the past.
3. For a new stopwatch event, the **Active Session** modal opens with the cursor in **Event name**. Type a name — title suggestions appear as you type, just like in the event modal — then click **Done** (or press `Enter` or `Ctrl/Cmd+Enter`) while tracking continues in the background. Reopening the modal later puts the cursor in **Note content**.
4. Watch the live ticking clock button in the Prisma Calendar header and the ring around the tracked event on the calendar grid.
5. Click the header session button at any time to open the **Active Session** modal, toggle **⏸ break** / **▶ continue**, edit the event name or note content, assign **Categories** (`Ctrl/Cmd+Shift+C`), open the full **Edit Event** modal, or **Delete** the event.
6. Click **⏹ stop** inside the **Active Session** modal — or right-click the tracked event and choose **Stop stopwatch** — to finish tracking, update the End Date to the current time, and write accumulated break minutes to the Break property. Category assignments and removals, location, participants, and other changes made to the note while tracking are kept.

## Active Session Header Indicator

While a session is running or paused on break, Prisma Calendar displays a single responsive indicator button in the view header:

- **Live Clock & Title**: Displays a pulsing status icon, the tracked event's title (truncated cleanly on narrow viewports, compact clock-only pill on mobile), and the live elapsed time (`HH:MM:SS`).
- **One-Click Control**: Clicking the indicator opens the **Active Session** modal from any tab in Prisma Calendar.
- **Takes the Capacity Slot**: While a session is active, the indicator replaces the [capacity](../views/capacity-tracking.md) readout in the header, on desktop and mobile alike. The capacity readout returns when the session stops.
- **Break State**: When you pause for a break, the indicator switches to the break color with a pause badge so you can see at a glance that the session is on break.
- **Colors**: The indicator uses the **Tracking color** while you work and the **Break color** while you are on a break. Both are set in [Configuration](#configuration).

## Active Session Modal

Clicking the header indicator (or running **Restore time-tracking session**) opens the focused **Active Session** modal:

- **Timers**:
  - **Total** (`HH:MM:SS`): Total elapsed time since the event's Start Date. Saving an earlier start in **Edit Event** increases Total; saving a later start decreases it. The header timer follows the same start, and stopping keeps your edited Start Date. The current work stretch and accumulated breaks are kept when you adjust the start.
  - **Total Break** (`HH:MM:SS`): Cumulative break duration across all breaks in the session. Saved to the Break property in minutes (with decimal precision) when stopped.
  - **Session** / **Current break** (`HH:MM:SS`): Tracks the current continuous work stretch while running, or the active break duration while paused.
- **Session Controls**:
  - **⏸ break**: Pauses productive work time and starts the break timer.
  - **▶ continue**: Ends the current break, folds its duration into **Total Break**, and starts a fresh work stretch.
  - **⏹ stop**: Ends the session, writes the current time to End Date, saves accumulated break minutes to the Break property, and clears the active session indicator.
- **Inline Fields**:
  - **Event name**: Rename the tracked event in place without stopping the timer. It offers the same title suggestions as the event modal — ghost text you accept with `Tab`, plus a suggestion list — and, when the event has no categories yet, saving assigns the categories its name matches under your [category auto-assignment](../organization/categories.md) settings. It has the cursor when the event has no note yet.
  - **Note content**: Edit the Markdown body of the tracked event note directly, in Obsidian's own editor — headings, lists and links render as you type, and your Vim key bindings apply when you have them turned on: the field starts in insert mode, so you can type straight away, and **Escape** returns to normal mode (a second **Escape** closes the modal). Click **Raw** above the field for the plain text; the next time the modal opens it is back on **Markdown**. Once the event's note exists, the modal opens with the cursor here, and the field takes the spare height of the window. `Enter` adds a new line; `Ctrl/Cmd+Enter` saves and closes the modal.
- **Saving and leaving**: Only **Done** or `Ctrl/Cmd+Enter` writes the name and notes to the event's note. Leaving the modal any other way — `Escape`, a click outside, the close button — writes nothing and keeps what you typed with the session, so it is back the next time you open the modal; the session keeps running. While you have not typed in **Note content**, the field follows the note, including changes you make to it elsewhere. Once you type, your text is kept until you save it, and a name given to the note elsewhere replaces an unsaved one. Stopping the session saves the unsaved name and notes along with the End Date.
- **Open note in new tab**: The icon beside the **Active Session** title saves your edits, closes the modal and opens the tracked note in a new tab; the session keeps running.
- **Enlarge**: The button beside the close button, or `Ctrl/Cmd+Shift+F`, enlarges the modal to fill most of the window and gives the extra height to **Note content**; press it again to restore the usual size. Your size choice is remembered per modal on the device, so closing or discarding it and restoring the session later reopens it at the same size.
- **Quick Actions**:
  - **Categories** (`Ctrl/Cmd+Shift+C`, the same shortcut as in the event modal): Open the category picker for the tracked event.
  - **Edit Event**: Open the full event editor (dates, recurrence, location, custom properties) while preserving the live session in the background.
  - **Delete**: Stop tracking and delete the tracked event note.
- **On a Phone**: The whole modal fits on screen — **Total** and **Total Break** share a row, **break** and **stop** are full-width thumb-sized buttons, the three quick actions sit on one row, and **Done** stays in view. While you type in the title or in the note's **Raw** view, a round keyboard button floats above the on-screen keyboard; tap it to hide the keyboard. In the **Markdown** view, Obsidian's own editor toolbar has the same button.

## Tracked Event Highlight

- **Ring**: The tracked event card has a ring in the **Tracking color**. While you are on a break, the ring switches to the **Break color**, matching the header indicator. The ring stays visible at any zoom level and window size, even on an event too short to show its title.
- **Tracking Ring**: The ring stays still throughout tracking and changes to your break color while you are on a break.
- **Brought Into View**: When a session starts, the calendar moves to its day if you are looking at another week or month, and a week or day view scrolls to center its start time. Breaks, renames and reopening the session never move the calendar.
- **Grows With the Clock**: On the calendar, the tracked event is drawn at least 5 minutes long and, after that, to one minute past the current time — so it grows as you work and the red current-time line always sits just inside it. This is display only: the note's End Date is written when you stop.
- **Context Menu**: Right-clicking an event offers **Trigger stopwatch** (start tracking from now) and, for a timed event, **Continue stopwatch** (keep counting from the event's own start time, carrying over its existing break minutes). Either one stops and saves any previous active session first. Right-clicking the tracked event offers **Stop stopwatch** instead.
- **File Menu**: The note's file menu offers **Trigger stopwatch**, or **Stop stopwatch** for the tracked note.
- **Untracked Events**: The **▶** button on an untracked event starts tracking it.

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

- **End Date Written Once**: Starting a session writes Start Date and an End Date 5 minutes later; the real End Date is written when you stop. In between the running session is kept in `Prisma.md` and the calendar draws the event up to the current time. Anything else that reads the note — Dataview, Bases — sees the short End Date until you stop.
- **File Changes & Renames**: Editing the event note in another pane or renaming/moving the file keeps the active session bound to the updated note automatically.
- **File Deletion**: Deleting the tracked event in Prisma ends its session on every device. A note that disappears any other way — in the file explorer, or because your sync tool removed it — stops tracking on that device only, with a notice.
- **Chaining Sessions**: Starting a stopwatch on another event or running **Create new event with stopwatch** automatically stops and saves the previous active session first.
- **Quick Commands**:
  - **Create new event with stopwatch**: Starts a new session and opens the Active Session modal.
  - **Trigger current event stopwatch**: Starts tracking the note open in the editor.
  - **Restore time-tracking session**: Opens the Active Session modal while a session is running.
  - **Stop time-tracking session**: Stops the running session and saves the event without opening a modal — available only while a session runs, and worth a hotkey.
  - **Assign categories to minimized event**: Opens the category picker for a minimized Create/Edit Event draft (the Active Session modal has its own **Categories** action).
- **Drafts and Sessions Are Separate**: A minimized Create/Edit Event draft and a running session never replace each other — minimize a draft while you track and both stay available, through **Restore event modal** and **Restore time-tracking session** respectively.

## Sessions Across Devices

The running session is kept in your planning folder's [`Prisma.md`](../advanced/prisma-data-file.md), in a `prisma-active-session` block. Whatever syncs your vault (Obsidian Sync, Syncthing, iCloud, LiveSync) carries it to your other devices.

- **Start on one device, continue on another.** Once `Prisma.md` has synced, the session runs on the other device too: the header indicator and the ring appear, **Restore time-tracking session** opens the Active Session modal at the same elapsed time, and **⏹ stop** works there.
- **Only you change the event.** Prisma writes the tracked event and the shared session only when you start, pause, continue, rename, stop or delete — never on its own. A device that was asleep, offline or closed while you carried on elsewhere follows `Prisma.md` when it catches up, and leaves the event's End Date as the other device saved it.
- **Stopping ends it everywhere.** The device that stops saves the event and removes the session from the block; the others drop their copy with a notice instead of saving a second time.
- **A newer session replaces an older one without saving it.** When a device you closed mid-session opens again and `Prisma.md` arrives with a session you started elsewhere since, that device switches to the new session and leaves the old event as the other device saved it — its End Date is not moved to the moment the device woke up.
- **Survives restarts.** A running session is picked up again from `Prisma.md` when Obsidian starts. With LiveSync, Prisma first lets it [catch up](../advanced/multi-device-sync.md#waiting-for-livesync), so a session you have since ended elsewhere does not come back.
- **Needs a saved note.** A session for a new event that has no note yet stays on its device until the note is created. When `Prisma.md` reaches a device before the event's note, that device waits up to 2 minutes for the note to sync in; if it never arrives, the session is not picked up there.
- **Visible in `Prisma.md`.** Open the file and the block shows the tracked event, whether it is running or on a break, when it started, and whether this device or another one changed it last.

Each device counts elapsed time with its own clock, so devices whose clocks disagree show slightly different totals. To keep sessions on one device only, turn off **Sync running time tracker across devices**. The session then lives only in memory: stop it before you close or reload Obsidian, or it is lost and the event keeps its first 5 minutes.

## Integration

- **[Statistics](../organization/statistics)**: Break time is subtracted from event duration for accurate productive-time reporting.
- **[Event Creation](../overview#event-creation--editing)**: General event creation and editing stays focused on scheduling fields while live tracking lives in the Active Session workflow.
- **[Event Presets](../overview#event-presets)**: Apply presets when creating events or when opening **Edit Event** from an active session.

## Configuration

- **Always available**: The time tracker shows nothing until you start a session. If you never track time, hide **Trigger stopwatch** and **Continue stopwatch** with **Manage menu items…** at the bottom of the event context menu (see [Toolbar & Menus](../../configuration/toolbar-and-menus.md)).
- **Tracking color**: Settings → [Calendar] → General → Time tracker → "Tracking color" — the header indicator and the tracked event's ring while you work.
- **Break color**: Settings → [Calendar] → General → Time tracker → "Break color" — the same two surfaces while you are on a break.
- **Break Property**: Settings → [Calendar] → Properties → "Break property" (default: `Break`).
- **Session sync**: Settings → General → Time tracker sessions → "Sync running time tracker across devices" (on by default).

## Related Features

- [Statistics](../organization/statistics) - Break time subtracted from duration
- [Event Creation](../overview#event-creation--editing) - Creating and editing events
- [Event Presets](../overview#event-presets) - Pre-fill templates
