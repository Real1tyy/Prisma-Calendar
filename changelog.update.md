### Added
- **Touch gestures on the calendar**: On a phone or tablet, spread or pinch two fingers on the day or week grid to step through zoom levels (keeping the time between your fingers anchored), swipe left or right to move to the next or previous period (a swipe on the calendar never opens the sidebars — start at the screen edge for those), and double-tap a day column header to open that day in day view. See [Calendar View](/docs/features/calendar/calendar-view#zoom-level).
- **Reflection tab**: a new view that shows one event at a time — title, time and duration, categories, display and other properties, and the full note rendered as Markdown — so you can read back what you did and learned after each stopwatch session. Step through a day's notes with **← / →** or the **Previous / Next** buttons (sized for touch on mobile); moving past the last event continues into the next day, so a week can be skimmed in one go. A **Timed / All-day / Both** switch narrows which events you walk through for as long as the view is open; choose what it starts on with **Reflection tab: default events** in Settings → Calendar → Views. Already customized your tabs? You'll find **Reflection** at the end of your tab bar. See [Reflection](./features/views/reflection.md).

### Improved

- **New views show up in a customized tab bar**: when an update adds a view that is shown by default, it's now added to the end of your tab bar even if you've reordered or hidden tabs — your order and hidden tabs stay as they were, and hiding the new view keeps it hidden. See [Tabbed Views](./features/views/tabbed-views.md#new-tabs-in-a-customized-tab-bar).
- **Time Tracker & Active Session Control**: Decoupled the stopwatch from the general Create/Edit Event modal into a dedicated **Active Session Control** workflow:
  - a live ticking session button in the calendar header that takes the capacity readout's place while you track (on desktop and mobile), and a crisp static ring around the tracked event that switches to your break color while you are on a break, both in a **Tracking color** and **Break color** you choose in settings — the ring stays visible through hover, resizing and zooming, even on events too short to show a title, the tracked event grows with the clock on the calendar (at least 5 minutes, then just past the current time), and the calendar jumps and scrolls to the session when it starts;
  - **Continue stopwatch** in the event context menu, which resumes tracking from the event's own start time instead of resetting it;
  - an **Active Session** modal with one-click break/continue/stop, a roomy note field that has the cursor when it opens, and inline event renaming (written to your title property when one is configured, otherwise the note is renamed) — on a phone it fits on one screen with thumb-sized controls;
  - quick actions (**Categories** on `Ctrl/Cmd+Shift+C`, **Edit Event**, **Delete**) and a separate **Restore time-tracking session** command;
  - the **Enable time tracker** setting is gone: the tracker shows nothing until you start a session, so if you never use it, hide **Trigger stopwatch** and **Continue stopwatch** with **Manage menu items…** instead;
  - **Restore minimized event modal** is renamed **Restore event modal** and restores only Create/Edit Event drafts (your hotkey keeps working); a minimized draft and a running session are kept side by side, so minimizing one never discards the other and **Restore event modal** stays available while you track.

  See [Time Tracker](/docs/features/management/time-tracker).

### Fixed

- Editing a time-tracked event after renaming it no longer fails with "File not found", and a renamed event shows its new name right away instead of the old one until the calendar catches up.
- On mobile, releasing a dragged event where it can't move, or where it changes nothing (easy to do when a long-press was meant to resize it), no longer leaves a frozen copy of the event floating over the calendar. Dragging another event works again right away.
