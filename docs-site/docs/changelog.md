# Changelog

Changes that have landed but are not yet part of a shipped release appear under the **Unreleased** section at the top — check it to see what is coming in the next version.

All notable changes to this project will be documented here.

---

## 2.27.0 - 12/23/2026

> **TLDR:** A new Reflection tab lets you review and edit each day's events one note at a time, while untracked events move into a contextual, groupable sidebar panel beside the calendar. Time tracking gets its own Active Session workflow with cross-device sync through Prisma.md, and event modals gain Obsidian's native Markdown editor alongside rule-based event icons and action buttons on notices. Large year and month views load progressively, mobile gains pinch-to-zoom and swipe navigation, and automatic writes wait for LiveSync to catch up.

### Added
- **Deleted-events table in `Prisma.md`**: The `prisma-deleted-events` section now renders as a table of the CalDAV and ICS events you deleted locally — title, source, account or subscription name, calendar and event UID — instead of raw JSON, with a **Restore** button that lets the next sync import an event again. Deletions now remember the event's title (older records show —). The table shares the virtual-events table's layout, whose **Make real** / **Show** buttons now sit inside the table's borders, and a `Prisma.md` section with malformed JSON now shows the parse error instead of an empty table.
- **Touch gestures on the calendar**: On a phone or tablet, spread or pinch two fingers on the day or week grid to step through zoom levels (keeping the time between your fingers anchored), swipe left or right to move to the next or previous period (a swipe on the calendar never opens the sidebars — start at the screen edge for those), and double-tap a day column header to open that day in day view. See [Calendar View](./features/calendar/calendar-view.md#zoom-level).
- **Untracked events in the sidebar**: your unscheduled pile now lives in a sidebar panel beside the calendar. It appears while a calendar grid is open — the **Calendar**, **Dual Daily**, **Daily + Stats**, and **Monthly + Stats** tabs, or a Bases calendar set to it — is removed when you switch to another tab (such as Timeline, Heatmap, Gantt, Reflection, or Dashboard), a note, or another view, and each calendar shows only its own untracked events. Rows — and whole group headers — drag straight onto a time slot or the all-day row across any of those grid views (including Bases calendars) to schedule them, and dragging a scheduled block from any grid onto the panel strips its dates and parks it back — without paging the calendar toward the sidebar on the way — with a mouse or a finger. On a phone, dragging a row out of the sidebar folds the sidebar away — floating or pinned — so you can drop it anywhere on the calendar, on the slot under your finger even while the drawer is still sliding away (with the native phone interface of Obsidian 1.16 too), and the week holds still for a few seconds while you aim; tick **Lock** in the panel and carrying a block to the sidebar's edge opens the sidebar for the drop instead of changing the week. Both directions undo as before, and each row shows every configured display property on its own line plus the note's folder. Set **Group by property** (say `Status`) and the panel splits into a tab per value plus **All** (with the "No Status" group first, kept visible even when empty via **Always show "No \<property\>" group**), each with its count and searchable (a search hides the groups with no match, and every open section has its own **Filter** box): on **All** the groups are collapsible sections with a collapse/expand button beside search, and dragging a row onto another section or tab rewrites that property — or clears it on the "No Status" group — while a block dropped from a grid onto a group — which lights up under it as you carry it there, just as it does for rows moved inside the panel — is parked with that value in one undoable step. List the values you always want shown, even when empty, in **Group values**. Turn it on or off and pick the left or right side in **Settings → Calendar → Untracked events sidebar**; changes apply immediately. Each calendar gets a **"Show untracked events (calendar name)"** command that opens the sidebar on the panel with the cursor in its search box. The panel replaces the `⋮` untracked-events dropdown in the toolbar, on desktop and phones, and its "Toggle untracked events dropdown" command is gone — rebind any hotkey you had on it to the new **Show** command. See [Untracked Events](./features/events/untracked-events.md#the-sidebar-panel).
- **Reflection tab**: a new view that shows one event at a time — its title and time up front, categories, the properties selected for its calendar tile (side by side, with every other property folded away until you open it), and, below a divider, the full note in Obsidian's own editor — so at the end of a day you can step through everything you recorded and read back, one focused event at a time, what you did and learned, whether you keep notes in each event's body or just clear titles. Rename the event with the pencil next to its title, write in the note right there (saved automatically), and open the note from the icon beside it. It opens where your calendar is — on today when the day, week or month it shows includes today, otherwise on that range's first event — and follows the calendar when you move it. Step through a day's notes with **← / →**, the **Previous / Next** buttons (sized for touch on mobile) or a swipe left or right on a phone; moving past the last event continues into the next day, so a week can be skimmed in one go; the date picker next to the day jumps straight to any day — on a phone, just tap the day. A **Timed / All-day / Both** switch narrows which events you walk through for as long as the view is open (on a phone it folds behind a filter button next to **Today**, highlighted while it narrows the day); choose what it starts on with **Reflection tab: default events** in Settings → Calendar → Views, where **Reflection tab: collapse properties / collapse other properties** choose which property sections start folded. Already customized your tabs? You'll find **Reflection** at the end of your tab bar. See [Reflection](./features/views/reflection.md).
- **Hide the keyboard from any text field on mobile**: on the phone and tablet apps, typing in any Prisma text field — a note's **Raw** view, event and session titles, renaming in the Reflection tab, search and filter boxes, the settings — shows a round keyboard button above the on-screen keyboard, like the one in Obsidian's own editor toolbar; tap it to put the keyboard away. See [Calendar View](./features/calendar/calendar-view.md#mobile-layout).
- **Copy debug bundle to clipboard**: a new command puts the Doctor's findings and your recent logs on the clipboard in one step — no Doctor, no Logs view to open — so on your phone you can reproduce a problem, run the command and paste the result straight into a message to me. It's redacted the same way as **Copy debug** in the Doctor. See [Troubleshooting](./troubleshooting.md#copy-the-debug-bundle-in-one-step).
- Rule-based event icons under **Settings → Rules → Event icons**, letting you map frontmatter expressions (such as `Status === 'Done'` → `✅` or `Category.includes('Meeting')` → `📅`) to event markers across calendar views whenever a note has no explicit `Icon` property.
- **Time-tracking sessions follow you across devices**: the running session is kept in a `prisma-active-session` block of your planning folder's `Prisma.md`, so you can start tracking on the desktop and continue, take a break or stop the same session on your phone once your vault has synced, whichever of `Prisma.md` and the event's note arrives first — and a running session survives restarting Obsidian. The shared session and its event change only when you start, pause, continue, rename, stop or delete, so a device that was asleep or offline while you carried on elsewhere never writes its own End Date over the one you saved. While a session runs, its End Date is no longer saved to the note every 5 minutes: it is written once, when you stop, and the calendar draws the event up to now in the meantime. Stopping on one device ends it everywhere, whichever device started it, and a device you closed mid-session switches to the session you started elsewhere since. On by default; turn it off with **Sync running time tracker across devices** (Settings → General → Time tracker sessions). The new **Stop time-tracking session** command stops and saves the running session from anywhere. See [Time Tracker → Sessions Across Devices](./features/management/time-tracker.md#sessions-across-devices).
- **Send logs and traces to OpenTelemetry (OTLP), for technical users**: if you run your own observability server, you can now collect diagnostics from all your devices in one place. I use it to debug my own devices; most people never need it, so it stays folded in the settings. Under **Settings → General → Logging → Send to OpenTelemetry**, point Prisma Calendar at your own OTLP/HTTP JSON collector (such as SigNoz or Grafana) with an optional authentication secret stored in Obsidian's SecretStorage, a per-device on/off toggle and device name stored only on that device, lowest log level, logs/traces selection, offline buffering across restarts, and a **Test connection** button. Note paths, event titles, property values and note text are redacted by default unless you switch on **Include full detail**, secrets are stripped in every mode, and plain `http://` is restricted to localhost and private network addresses; startup, indexing, waiting for sync, CalDAV/ICS syncs, and recurring instance batches emit correlated traces. See [General Settings — Send to OpenTelemetry](./configuration/general.md#send-to-opentelemetry).
- **Script `.ics` export, import and property-order normalizing without a window**: `window.PrismaCalendar.exportCalendarICS()`, `importCalendarICS()` and `normalizePropertyOrder()` (also callable as `obsidian://prisma-calendar?call=…` URLs) do what their commands do with no window to click through, so a scheduled job or an external script can run them on its own. Export takes the same choices as its window — calendar, timezone, skipped events, filter expression — and returns the written file's path and event count; import reads a vault `.ics` file or `.ics` text, skips events already in the calendar, and returns how many were imported, skipped or failed; normalize offers a dry run that lists the files it would reorder. When a run fails, each returns the reason and shows it in a notice, so a run started from a URL never fails silently. See [Import & Export](./features/advanced/programmatic-api/import-export.md) and [Calendar](./features/advanced/programmatic-api/calendar.md#normalizepropertyorderinput).
- **Action icons in event notices**: after you create or edit an event, the confirmation notice offers compact icon buttons to **Open** the event's note in a new tab, **Undo**, **Redo**, and **View in history** (jumping to that operation in Operation history, scrolled into view and highlighted). Deleting an event and the other right-click actions offer **Undo**, **Redo**, and **View in history**. These notices stay up for about 8 seconds so there's time to click, and **Show actions in event notices** in General settings turns them back into short, plain notices. See [Undo/Redo → Notice links](./features/management/undo-redo.md#notice-links).
- **Event name heading in the context menu**: Right-clicking an event now opens a menu headed by the event's name, plus the duration for a timed event (e.g. **Team Meeting · 1h 30m**). A long name is cut with an ellipsis rather than stretching the menu, the duration stays visible, and hovering the heading shows the full name. You can turn the heading off under **Settings → Configuration → Event context menu**; on a phone it is always shown, since the menu covers the event you tapped. See [Event name heading](./configuration/toolbar-and-menus.md#event-name-heading).
- **Default filter preset on view open**: Choose a **Default filter preset** under **Settings → Rules → Filter presets** (None by default) to pre-fill that preset's expression into the toolbar filter whenever a Calendar, Timeline, Heatmap or Gantt view opens, while still letting you clear or change the filter for that session. See [Filtering](./features/organization/filtering.md#3-filter-presets-quick-access).
- **Time-range filtering and pre-filled defaults for `.ics` export**: Pick a **Time range** preset (**All events**, **Today**, **This week**, **This month**, **Next 7 days**, or **Next 30 days**), use **Clear** in **Filter preset** to empty an applied preset expression, adjust the reactive **Earliest** / **Latest** date pickers, dual-knob range slider, or **Days** span in the **Export calendar** modal, or pass `timeRange` / `startDate` / `endDate` to `window.PrismaCalendar.exportCalendarICS()` (and `obsidian://prisma-calendar?call=exportCalendarICS&…`) to narrow large exports for external calendar imports. Configure per-calendar **Default export time range** and **Default export filter preset** under **Settings → Integrations** to pre-fill the export modal automatically. Switching calendars applies untouched defaults while keeping your edited range and expression. See [Integrations → Exporting Events](./features/advanced/integrations.md#exporting-events).
- **Update notice on startup**: with **Check for updates** on, Prisma Calendar tells you when a new version is out with a notice as Obsidian starts. **Update** opens Prisma's page in Obsidian's community plugins browser, where Obsidian's own Update button installs it, and **What's new** opens that version's changelog. Choose how often in **Settings → General → Updates → Update notice**: every startup (the default), once per version, or never. The **Update available** pill in settings stays until you update, and the check runs every 4 hours instead of once a day, so a new release reaches you sooner. See [General Settings → Check for Updates](./configuration/general.md#check-for-updates).
- **Update and changelog shortcuts**: new commands **Open plugin page**, **Update plugin** (listed only while a newer version is out) and **Show changelog**. In settings, **Update available** opens Prisma's page in the community plugins browser, the accent-colored version number opens the changelog, and **General → Plugin page → Show in community store** opens Prisma's page there at any time. The changelog links each version to its page on the website, and leaves out the Pro banner once you have Pro. See [General Settings → Check for Updates](./configuration/general.md#check-for-updates) and [Changelog viewer](./configuration/general.md#changelog-viewer).

### Improved
- **Open Prisma data file**: The "Open virtual events file" command is now **Open Prisma data file (\<calendar name\>)**, since `Prisma.md` also holds your deleted CalDAV and ICS events. A new **Open Prisma Data File** page-header action (shown by default) and matching command open the file of the planning system you're viewing. Existing hotkeys on the old command keep working.
- **Enlarge shows the same display properties as the calendar tile**: the display-properties section of the **Enlarge** preview now follows your display-property list exactly — in its order, and including properties like **Location** or **Participants** that were left out before.
- **Write note content in Obsidian's own editor**: the **Note content** field of the Create Event, Edit Event and Active Session modals now edits the body like an Obsidian note — headings, lists, callouts and links render as you type, and your Vim key bindings work there too (the field opens in insert mode, so you can type straight away; **Escape** leaves insert mode without closing the modal). A small **Markdown / Raw** switch above the field shows the plain text when you want it; every field opens on **Markdown**, and on a phone a tap anywhere in it, or in the Reflection note, opens the keyboard and keeps it open while you type. See [Calendar View](./features/calendar/calendar-view.md) and [Time Tracker](./features/management/time-tracker.md).
- **New views show up in a customized tab bar**: when an update adds a view that is shown by default, it's now added to the end of your tab bar even if you've reordered or hidden tabs — your order and hidden tabs stay as they were, and hiding the new view keeps it hidden. See [Tabbed Views](./features/views/tabbed-views.md#new-tabs-in-a-customized-tab-bar).
- **Time Tracker & Active Session Control**: Decoupled the stopwatch from the general Create/Edit Event modal into a dedicated **Active Session Control** workflow:
  - a live ticking session button in the calendar header that takes the capacity readout's place while you track (on desktop and mobile), and a crisp static ring around the tracked event that switches to your break color while you are on a break, both in a **Tracking color** and **Break color** you choose in settings — the ring stays visible through hover, resizing and zooming, even on events too short to show a title, the tracked event grows with the clock on the calendar (at least 5 minutes, then just past the current time), and the calendar jumps and scrolls to the session when it starts;
  - **Continue stopwatch** in the event context menu, which resumes tracking from the event's own start time instead of resetting it;
  - an **Active Session** modal with one-click break/continue/stop, inline event renaming (written to your title property when one is configured, otherwise the note is renamed) with the event modal's title suggestions and category auto-assignment, and a roomy note field — a new session opens with the cursor in the name, a named one in the notes, only **Done** or `Ctrl/Cmd+Enter` writes to the note, and closing it any other way keeps what you typed for next time; an **Open note in new tab** button sits beside its title, and the modal enlarges with `Ctrl/Cmd+Shift+F` (remembered per modal on your device across closes and restores) — on a phone it fits on one screen with thumb-sized controls;
  - quick actions (**Categories** on `Ctrl/Cmd+Shift+C`, **Edit Event**, **Delete**) and a separate **Restore time-tracking session** command; saving an edited Start Date adjusts the header and Total timers while keeping the current work stretch and breaks, and stopping preserves that start;
  - the **Enable time tracker** setting is gone: the tracker shows nothing until you start a session, so if you never use it, hide **Trigger stopwatch** and **Continue stopwatch** with **Manage menu items…** instead;
  - **Restore minimized event modal** is renamed **Restore event modal** and restores only Create/Edit Event drafts (your hotkey keeps working); a minimized draft and a running session are kept side by side, so minimizing one never discards the other and **Restore event modal** stays available while you track.
  See [Time Tracker](./features/management/time-tracker.md).
- **All-day duration in days**: The event modal's all-day mode has a **Duration (days)** field with − / + buttons, so you can lengthen or shorten a multi-day event without opening the date picker. It follows the existing **Show duration field in event modal** setting.
- **Keyboard-friendly event modals**: `Ctrl/Cmd+Enter` saves the Create/Edit Event modal from any field — including the title while suggestions are showing, which saves exactly what you typed, and **Note content**, where `Enter` still adds a new line — and also sends the feedback and review forms. The event modal enlarges with the new button beside its close button or `Ctrl/Cmd+Shift+F`, giving **Note content** room to breathe; press it again to restore the usual size, and each modal remembers its enlarged state individually on your device across closes and restores. See [Calendar View](./features/calendar/calendar-view.md).
- **Enable keyboard navigation** moved from **Settings → General** to **Settings → Calendar → Navigation**, next to the other calendar-view settings.
- **More room on your phone: Tabs on every tab, and folding toolbars**: **Tabs** now sits in the view header on every tab, so you can show or hide the tab row from anywhere. It's one setting, so hiding the tabs anywhere hides them everywhere. Heatmap, Timeline and Gantt open on just the view. Their toolbar (filters, Yearly/Monthly, Create) folds behind a **▾**, keeping what you typed, and their navigation folds behind a **Nav** button, as on the calendar. The tab row and the calendar's **Nav** row (Today, Now and the date) stay showing when you collapse the calendar header. All of these choices are remembered on the device after you restart Obsidian. The capacity figure appears only on the calendar, without its ⏱, so it fits beside the buttons. See [Calendar View](./features/calendar/calendar-view.md).
- **Prisma waits for LiveSync to catch up**: on a device that was closed or asleep, Prisma no longer marks events done, generates recurring instances or trashes duplicates from outdated notes. With Self-hosted LiveSync installed, these automatic writes wait until LiveSync has fetched everything pending, so they no longer turn into conflicts with what you did on another device. Your own edits never wait. See [Multiple devices and sync](./features/advanced/multi-device-sync.md#waiting-for-livesync).
- **Year and month open right away in large vaults**: the grid appears at once and fills in with a progress bar under the toolbar, instead of freezing Obsidian until every event is drawn. In my test with 4,000 events the year appears in under half a second instead of six, is completely filled about 40% sooner, and you can switch away mid-load to cancel the rest. **Monthly + Stats** fills in the same way. See [Calendar View](./features/calendar/calendar-view.md#loading-busy-ranges).
- **Edit event pinned in the phone menu**: Tapping an event on a phone now shows **Edit event** fixed right under **Open** at the top of the menu, whatever your menu settings, so editing is always one tap away. See [Mobile layout](./features/calendar/calendar-view.md#mobile-layout).
- **Logs view reads like a log explorer, on a phone too**: each level chip shows how many entries it has, **Expand all** / **Collapse all** opens or folds every shown record at once, and each line has an arrow to open it. An opened record keeps its level color on the severity, its edge and a warning's or error's message. Click a record's scope to show only that scope, or the search icon beside any value to search for it. On a phone the level, scope, source, search, reset and time controls fold behind a **Filters** button without auto-focusing search on open, and each line puts time, level and scope on top with the message wrapped underneath, so the log is readable at phone width. See [General → Reading the logs](./configuration/general.md#reading-the-logs).

### Fixed
- Editing a time-tracked event after renaming it no longer fails with "File not found", and a renamed event shows its new name right away instead of the old one until the calendar catches up.
- On mobile, an event drag no longer leaves a frozen copy of the event floating over the calendar — neither when you release it where it can't move or where it changes nothing (easy to do when a long-press was meant to resize it), nor when you pinch to zoom with a finger resting on an event — and dragging another event works again right away. While you drag or resize an event — in the calendar view, the daily calendar or a Bases calendar — the calendar no longer scrolls along with your finger; hold it briefly near the top of the grid (just under the pinned headers or all-day row) or near the bottom to scroll, while hovering over the all-day row itself stays steady and keeps accepting drops even after you scroll up or down, so dropping a timed event there converts it to all-day cleanly. Other events stay unhighlighted under a drag, and the active tab no longer lights up while you hold an event. See [Calendar View](./features/calendar/calendar-view.md#touch-gestures).
- On a phone, the Create/Edit Event modal no longer scrolls sideways — the **Participants** row was wider than the screen — and its buttons wrap instead of cutting off the first one.
- Changing an all-day event's start day in the event modal now always moves its end day too, keeping the event's length. Before, an existing event's end day stayed put, so a single-day event moved later could end before it started.
- Saving an all-day event whose end day is before its start day is refused with a notice, and the end day field is outlined in red, instead of the end day being silently dropped and the event saved as a single day.
- **Auto-assign ZettelID keeps your existing frontmatter ID**: When auto-assigning ZettelIDs (or running **Add ZettelID to current note**) on a note whose filename lacks a ZettelID suffix, Prisma now reuses a valid 14-digit ID already present in your configured **ZettelID property** and leaves the property untouched instead of minting a new timestamp and overwriting it. Synced devices indexing the same note now agree on the same filename. See [Event Naming](./features/management/zettelid-naming.md).
- **Recurring marker requires a source wikilink**: Notes carrying a plain text value in the **Source property** (such as `Source: plaud_api` from an external tool) no longer display the physical recurring instance marker or offer "Go to source" / "Edit source event" actions — only Obsidian wikilinks count as recurring sources. See [Properties → Recurring](./configuration/properties.md#recurring-node-based).
- Events no longer overlap one another in the month and year views, in the **All-day: full** strip of the week and day views, or in the "+more" popover: an event whose title wraps or that shows property pills gets its own band, however tall it is. **All-day event height** caps only the events in the all-day section of the week and day views, and its setting description now says so. See [Calendar view](./features/calendar/calendar-view.md).
- **Settings filters**: Saving, changing, or clearing an expression in **Settings → Rules & Filters → Event Filtering** (for example `Status !== 'Inbox'`) updates the calendar immediately, without a manual refresh. These are the permanent per-calendar filters that apply every time the calendar loads, not the search bar or expression filter in the toolbar. They now also hide virtual events and upcoming recurring occurrences that don't match, which previously stayed visible. See [Settings-Based Filtering](./features/organization/filtering.md#settings-based-filtering).
- **Event tile styling**: Virtual events and holidays keep their faded, italic appearance and read-only cursor through hover, resizing and zooming. Navigating to an event keeps its highlight visible for the full flash. See [Virtual Events](./features/events/virtual-events.md).
- **Recurring instances no longer turn into sync conflicts across devices**: saving a recurring instance — from the edit modal, the Active Session modal or the Reflection title, or by stopping the time tracker — kept its title but dropped the instance date from its file name, so a device that still had the old name saw two copies of the instance and trashed one while your sync tool was deleting it too, leaving a sync conflict per instance (several at once after a day on another device). An instance now keeps its file name when its title is unchanged, and a second copy of an instance is left alone for a minute before it is trashed, so the sync tool's own delete gets there first — and when the sync tool deletes the other copy instead, the one left is kept as the instance. See [Multiple devices and sync](./features/advanced/multi-device-sync.md).
- **Accented and non-Latin text in color rules and filters**: a color rule for a category like `Café` now applies however the note stores the accent. The same accented letter can be saved in two ways that look identical, and a rule saved one way skipped notes written the other way, leaving those events on the default color, for example after importing your settings on another device. Color rules, settings filters and the toolbar's expression filter now match accented values and property names in either form, and a rule on a property named in another script, such as `类别.includes('工作')`, matches the whole value instead of any value that contains it. A category written both ways is listed once, and renaming or deleting it updates every note and keeps or removes its color. See [Color Rules → Category Color Management](./features/organization/color-rules.md#category-color-management).
- **Search, names and exports in every language**: searching events, categories, chat threads and dashboard tables ignores case and accent encoding in any script, and auto-assigning categories by name does too, so `STRASSE` finds `Straße`. Events whose titles differ only by case or accent encoding form one name series, shown under the title you wrote. Gantt bars for notes with Chinese, Japanese or other non-Latin names no longer merge into one, exported calendars keep a non-Latin calendar name in the file name, CalDAV calendar names capitalize accented words correctly, and shortened titles and previews never cut an emoji or accented letter in half.
- **`obsidian://prisma-calendar` links follow the Pro plan again**: as the [Free vs Pro](./features/free-vs-pro.md) page says, running Programmatic API actions from a link (for example `createEvent` from an iOS Shortcut) needs Pro, just like `window.PrismaCalendar`. Without Pro, such a link now shows a notice with links to the docs and to Pro instead of running. The activation link from your purchase email still works for everyone.
- **Changing Holiday types takes effect right away**: picking different types under **Settings → Integrations** now updates the holidays on your calendar at once, instead of showing the earlier selection for up to 30 days. See [Holidays](./features/calendar/holidays.md).
- **+N more popover in a scrolled week or day**: clicking **+N more** in the pinned all-day row after scrolling down opens the popover just below the toolbar, with its date, ✕ and first events in view, and it stays there while you keep scrolling. Before, its top opened off-screen and you had to scroll back up to see it.
- **Saving a new event title could fail**: Renaming an event in the edit modal, or redoing that rename, could stop with "Failed to update event". Both now save.
- **Dragging an event no longer leaves a ghost copy behind**: When the calendar refreshed in the middle of a drag (common while Obsidian is lagging), dropping the event could leave a second copy on the grid with no note behind it. Clicking that copy said it was being removed but left it in place. Drags now keep the grid consistent, any stray copy is cleared on the next refresh, and clicking a stale event removes it at once.
- **Recurring instances disappearing after switching the series to all-day**: switching a recurring source from timed to all-day used to leave its future instances with their times stripped but still marked as timed, so they landed at midnight, outside the hours the day and week views show by default, and could be marked done on their own day. Future instances now become proper all-day events on their own dates, and switching back to timed gives them the source's start and end time again. See [Recurring Events — Time Propagation](./features/events/recurring-dsl.md#time-propagation).
- **Notes whose `All Day` value doesn't match their dates**: `All Day` now picks which dates are read first, and the other pair is the fallback. A note with `All Day: false` but no time in its dates shows in the all-day row, instead of hiding at midnight or not showing at all, and is marked done only once its day is over. Instances broken by the bug above reappear without your notes being rewritten; ones already marked done stay done. Recurring sources and reminders follow the same rule. An event that starts and ends exactly at midnight now also shows in the day view of that day. See [How Prisma decides event type](./configuration/properties.md#how-prisma-decides-event-type).
- **Programmatic event edits**: API and AI edits preserve note properties omitted from the request, including changes made while an edit is waiting to save, and update the event index right away. See [Event API](./features/advanced/programmatic-api/events.md).
- Dragging an all-day event into the time grid sizes it to your zoom level instead of always using your **Default duration**: it lasts five time slots (5 minutes at a 1-minute zoom, 10 at 2 minutes), never longer than **Default duration**. See [Calendar View → Zoom Level](./features/calendar/calendar-view.md#zoom-level).
- Saving Edit Event, assigning categories to one event, or editing an ICS subscription or CalDAV account without changing anything says **No changes made** instead of claiming the event or account was updated, and no longer adds an empty step to undo and Operation history. See [Undo/Redo → Notice links](./features/management/undo-redo.md#notice-links).
- **Slow, laggy settings on large vaults**: opening Prisma's settings froze for up to a second or more while the indexing summary counted every note. The summary is now counted in the background — it reads *Counting notes…* for a moment while the rest of the page is already usable — and changing a setting or collapsing the header no longer recounts every note. See [Indexing summary and reindex](./features/calendar/multiple-calendars.md#indexing-summary-and-reindex).
- **Day cell coloring has its own heading in settings**: in **Settings → Calendar**, **Day cell coloring** now sits under a **Day cells** heading instead of reading as part of the section above it (the untracked events sidebar, or Navigation before that). See [Calendar View](./features/calendar/calendar-view.md#day-cell-coloring).

---

## 2.26.0 - 11/10/2026

> **TLDR:** Multi-day all-day events now pair Start Day and End Day so you can schedule vacations or conferences across several days and resize them on the grid. Mobile gets a major overhaul with a collapsible calendar header, single-row tab navigation and dedicated touch interactions, and week and day views gain four all-day display modes. You can now filter CalDAV, ICS subscriptions and calendar exports using expressions and saved presets.

### Added
- Added **Week view create gutter (%)** and **Day view create gutter (%)** settings: the empty space on the right of each day column, where you click to create an event beside ones already filling the slot. Week defaults to 3.5% and Day to 1.5%; each takes any percentage (decimals included), and 0 turns it off.
- **Filter what you import, export and sync**: exporting or importing an `.ics` file, and every CalDAV account and ICS subscription, now takes a **Filter expression** — the same JavaScript-style rule the calendar's expression filter uses, e.g. `Category.includes('Work')` — plus a **Filter preset** dropdown that fills it from the calendar's saved presets. Only matching events are exported or imported, and the import preview shows how many of the file's events match. On a sync the filter is saved with the account or subscription: events that don't match are never created, and a previously synced note that stops matching is removed on the next sync. An invalid expression is reported instead of filtering everything out, and a sync with one changes nothing. See [Filtering imports, exports and syncs](./features/advanced/integrations.md#filtering-imports-exports-and-syncs).
- **Collapsible calendar header on mobile**: on a phone — or any pane under 768px — the calendar opens with its header collapsed to a **▾** beside the capacity figure in the view header, so the grid starts right below instead of under five rows of chrome. Tapping it opens two rows: the arrows, **Create**, **Filters**, **Tabs** and **Nav** on the first; the untracked-events menu, **Events**, **Batch**, the all-day control and **Views** on the second. **Tabs**, **Nav** and **Views** each reveal one more row — the view tabs; **Today**, **Now** and the date (shortened to fit, like **Nov 4**); and the **year / month / week / day / list** switcher — and all start hidden, so anything you don't need costs no space. **N filtered** and **N skipped** fold into one eye icon that opens a menu of both and only appears when something is hidden. In batch selection the untracked-events menu steps aside and **Exit** sits next to the date. **Batch Select** reads **Batch** at this width, and a row that can't fit continues on the next line instead of cutting a button off. Nothing changes on desktop. See [Calendar View → Mobile layout](./features/calendar/calendar-view.md#mobile-layout).
- **All-day display modes**: a new **All-day** button in week and day views cycles the all-day strip through four states — the usual capped strip with its **+N more** link, a full-height strip showing every all-day event with nothing hidden or clipped, all-day events only with the timed grid hidden, and no strip at all so the timed grid takes the whole height. The label tells you which one you're in, and the choice lasts until you close the view. Month, year, and list views keep their own **+N more** behavior. Works on mobile and desktop. See [Calendar View → All-Day Display Modes](./features/calendar/calendar-view.md#all-day-display-modes).
- Get a reply to your feedback: when no license key is attached to a report — on the free tier, or on Pro with **Include my license key** cleared — the feedback form offers an optional **Email** field for anyone who'd like an answer or doesn't mind a follow-up question. It is hidden while the license key is attached, since that already links the report to your account.
- **Multi-day all-day events with `Start Day` and `End Day`**: Represent a vacation or conference with one note, choose its first and last days in the form, and move or resize its calendar bar with undo across calendar views. All-day events now pair `Start Day` with `End Day`, matching the timed `Start Date` / `End Date`; a single-day event needs only `Start Day`, and `End Day` is written only when an event spans several days. File-menu editing and previews retain the inclusive range; ICS import/export, URL subscriptions and CalDAV preserve the whole span — so a multi-day event imported from another calendar now covers every one of its days instead of only the first. See [Start Day and End Day](./configuration/properties.md#start-day-and-end-day).

### Improved
- The Prisma logo now appears in the app — beside the title of the welcome screen you see on first launch, in the top-right corner of the settings header, and beside "Prisma Calendar" in the settings sidebar — the same logo the docs site uses.
- **Image previews**: the logo and Pro feature screenshots stay available offline after loading once, and share the same full-screen preview controls. See [Free vs Pro](./features/free-vs-pro.md#feature-previews).
- **Debug entries are always in the logs**: Prisma keeps every debug entry in memory from the moment it loads, so the detail behind a problem is already there when you open the logs — no need to turn anything on and reproduce it first. The Logs window hides debug lines until you press the **debug** chip, and **Reset filters** hides them again. Debug has its own share of memory, so it never pushes out a warning or an error. The **Minimum level** setting is now **File level** and only decides what goes into the log file (Info by default); your earlier choice carries over. See [General → Logging](./configuration/general.md#logging).
- **Phone layout, everywhere**: the view tab bar now takes a single row at every width, filling it with every tab that fits — a tab too wide is skipped so a narrower one after it still gets the space — and listing the rest behind **⋯** (Dashboard sub-views included); the tab you're on always stays visible. On a phone, the view header shows the capacity figure instead of the calendar's name when capacity tracking is on, in whole hours so it fits; the untracked-events menu opens as a full-height panel centred on the screen instead of half off its left edge; search boxes on phones and tablets no longer open the keyboard the moment a menu or dialog opens (creating an event still puts the cursor in its title); and the **Events** dialog fits the screen, with sideways-scrolling tabs, a type filter that stays inside its box, and each event as a card with its buttons underneath. Tapping an event puts **Open** first in its menu to open the note in a new tab; holding it starts a drag without the menu covering the calendar, with touch edge paging and scrolling. See [Calendar View → Mobile layout](./features/calendar/calendar-view.md#mobile-layout).
- **`Start Day` is the new default for all-day events — migration guide**: New calendars use `Start Day` instead of `Date` for the first day of all-day events, and the setting is now called **Start day property** (the timed ones are now **Start date property** and **End date property**). Your existing calendars keep `Date` automatically and everything works as before — no note is rewritten and nothing needs to change. For consistency and readability I recommend switching anyway: rename the frontmatter key `Date:` to `Start Day:` in your event notes (a find-and-replace across the folder or a small script), then set **Start day property** to `Start Day` in each calendar's Properties settings, and update any Bases or Dataview queries that read `Date`. Scripts using the settings API read and write `startDateProp`, `endDateProp` and `startDayProp` instead of `startProp`, `endProp` and `dateProp`; your configured names carry over automatically. See [Using Start Day instead of Date](./configuration/properties.md#using-start-day-instead-of-date).
- In the stacked layout for overlapping timed events (**Allow slot event overlap**, on by default), each covered event's title wraps into the part that stays visible instead of running under the event in front of it.
- **Planning data storage**: manual virtual events and integration deletion history share a dedicated `Prisma.md` Markdown file in each planning folder, with automatic migration from legacy virtual event files and safe concurrent updates across calendars pointing to the same folder. [The Prisma.md data file](./features/advanced/prisma-data-file)

### Fixed
- Dragging an all-day event into the time grid gives it your configured **Default duration** instead of always one hour. See [General → Parsing](./configuration/general.md#parsing).
- **Undo and redo are more reliable**: Redo always re-applies the step you just undid, and once you make a new change there is nothing left for Redo to bring back, so an older edit can never overwrite a newer one. Undo then reverses exactly what is in your note. The steps Redo can no longer reach aren't lost: they stay in Operation history, where you can re-apply any of them from its row. See [Undo/Redo → How undo and redo pick a step](./features/management/undo-redo.md#how-undo-and-redo-pick-a-step).
- **Operation history is wider**: the history window is wider and still fits narrow windows, so event names are no longer cut off next to the Undo and Revert buttons.
- Color rules and filter expressions that compare a property to a text value (for example `Status === "Done"`) keep matching when another note in your vault has a property with that same name, instead of every event falling back to the default color or dropping out of the filter. Rules on properties named in Chinese, Japanese or other non-Latin scripts read the property you named, not another one in the same note. Filter expressions name a property exactly as it is written in your frontmatter (`Start Date`, not `Start_Date`), the same as color rules.
- The **Export calendar** modal opens with **Exclude skipped events** switched on and **UTC** selected, matching what the export actually used — the toggle used to look off and the timezone blank.
- **Recurring event previews on the first day of a view**: the upcoming occurrences of a recurring event, shown beyond the notes it has already created, appear on the first day of the week or month you're looking at — for example Monday in week view. Before, in time zones ahead of UTC (most of Europe, Asia and Australia), that day was left empty: a daily event was missing on Mondays, and a weekly or bi-weekly event moved one or two weeks later. Your event notes were never affected. See [Virtual Events](./features/events/virtual-events.md).
- **Duplicating a recurring event no longer starts a second series**: duplicating, batch-duplicating or cloning the recurring source note copied its `RRule` but not its `RRuleID`, so the copy became a brand-new series that generated its own instances. Every duplicate is now a plain one-off event with all recurrence properties removed, and the original series is left untouched.
- **Notes with a property listed twice**: when a sync tool or an editor reload left an event with the same property twice (for example two `Calendar Title` lines), the event dropped off the calendar and every edit to it failed — "Fill end time from next event" included. Prisma now repairs such a note on its own, keeping each property's last non-empty value in your configured order, and new events created from a template are written in their final shape in one go. The Doctor's new **Frontmatter integrity** row shows every repair, and the logs record the value kept and any value replaced — on your device only, hidden from diagnostics you share unless you include full detail. See [Troubleshooting → Events](./troubleshooting.md).
- **Calendars in popout windows**: in a calendar moved to a popout window, the toolbar's event-count buttons and mobile controls toggle update, the sticky header keeps its offset, and clicking a button on a row of the **Recurring events** list no longer also opens that event — the same as in the main window.
- **Mobile events per day: 0 now means unlimited**: setting **Mobile events per day** to 0 did not lift the cap on phones, even though the setting says 0 is unlimited. It now behaves like **Desktop events per day**. See [Calendar UI](./configuration/calendar-ui.md).
- **ZettelID property is written as a number**: events created, cloned, imported, synced or auto-named now store `ZettelID: 20261023174414` rather than the quoted `"20261023174414"`, so tools that read the property as a number see the value they expect. Existing notes keep whatever value they already have.
- **Mobile all-day creation**: Tapping the pinned all-day strip after scrolling on a phone opens a new all-day event instead of selecting the timed event underneath. See [Calendar View](./features/calendar/calendar-view.md).
- **Edit Event shows an event's new times right after you resize or drag it**: opening Edit Event from the right-click menu (in the calendar, Daily + Stats or a Bases calendar view) or the "Edit last focused event" command straight after stretching or moving an event could show its old start, end and duration — and saving would quietly undo the drag.
- **Allow event overlap** and **Allow slot event overlap** describe what they actually do: the first decides whether you can drop or resize an event onto an occupied time, the second how overlapping events are drawn. With **Allow event overlap** off, an event that already overlaps another can still be moved out of it, all-day events never block moving timed events onto the same day, and both settings apply to an open calendar straight away.
- The "+N more" link in week and day views uses your theme's colours instead of a light grey box with near-white text that was unreadable in dark themes.
- **Synced event deletion**: deleting a CalDAV or ICS subscription event from the calendar, Gantt view, or a batch selection keeps later syncs from recreating it. Undo restores sync eligibility. [Integrations](./features/advanced/integrations#removing-a-synced-event-locally)

---

## 2.25.0 - 10/2/2026

> **TLDR:** Diagnose problems without the developer console: a new **Doctor** page checks Prisma's health with one-click fixes, a **Logs view** lets you filter, search and export the plugin's log, and bug reports attach both. An **Operation history** lets you undo or redo any single past action, event actions now appear in Obsidian's own file menu, and the changelog shows one version at a time with release videos. New events show up immediately even while Obsidian is busy indexing, and event times no longer shift on daylight-saving mornings.

### Added
- New **Doctor** page — open it from the command palette or the General settings page to see whether indexing, settings and your license are healthy, each with a plain-language explanation and a one-click fix where one exists. **Create bug report** carries the same findings straight into the report form, **Copy debug** puts a ready-to-paste bundle of the last 15 minutes of activity, every recent warning and error, and your version and platform on the clipboard, and **Save debug to file** writes it beside your calendar exports — folder and note names are abbreviated and secrets are never included. A collapsed **Logs** section at the bottom shows the same log as the Logs view, so the diagnosis and the entries behind it sit on one page.
- **Logs view** — read Prisma's own log like a developer's log explorer, without the developer console. Settings → General → Logging → **Open logs** (or the **Open logs** command) opens a live view of what the plugin recorded. **Levels** and **Scope** chips sit on one row, and each level has its own color on its chip, its severity badge and the line itself. Each line shows the message followed by its structured data as one line of JSON; click it for the full record with every value as a key and value. **From** and **To** start at the oldest and newest entry, with a slider beside them on the same row to narrow the range, and search matches the message, scope and data and highlights what it found. The search box has focus when the view opens, `Ctrl/Cmd+F` jumps back to it, and `Ctrl/Cmd+A` selects or deselects every shown line. Switch the source to an earlier session's log file when log files exist. **Report a bug** in the view's header opens the bug report form with your logs and health checks already attached; **Copy filtered**, **Copy selected**, **Copy all**, **Save to file** and **Clear buffer** sit beside it, and you can reorder, rename or hide them like any other Prisma header button. Saved exports land in a `Prisma Logs` folder to attach to a report. Every copy and save first asks whether to redact the logs or keep full detail, with the privacy explanation and a redaction example beside the choice; secrets are removed either way.
- **Operation history**: a new toolbar button (and the hotkey-able **Show operation history** command) opens a scrollable log of your recent actions for the current planning system — what happened, which event it affected, when, and whether it's currently applied or undone. Renames name both the old and new event title. Undo or redo *any single row* without disturbing the others, or use **Revert to here** / **Restore to here** to roll a whole span back or forward; sort newest- or oldest-first. An undone operation stays in the log even after you do something new — the redo hotkey still only re-applies what you just undid, but the history can re-apply it later — and the history now keeps your last 100 actions (up from 50). The log is saved on your device so it's still there — timestamps and all — after a restart; rows from an earlier session are shown as a record and marked **Previous session**, because replaying a days-old change would overwrite whatever you've done since. Each vault keeps its own log, and deleting a planning system discards its log along with it. See [Undo/Redo → Operation History](./features/management/undo-redo.md#operation-history).
- **Event actions in Obsidian's file menu**: right-clicking a note that Prisma tracks as an event — in the file explorer or from its tab's **More options** menu — now offers **Open in calendar**, **Edit event**, **Trigger stopwatch**, **View event groups**, **Mark as done/undone** and **Skip/unskip**, so you can act on an event without switching to the calendar first. The two entry points are configured separately and start differently: the file explorer gets the lot, while a note's own header keeps the navigational ones and leaves **Mark as done** and **Skip** switched off. **Assign categories** and **Assign prerequisites** are available on both, off by default (prerequisite selection happens in the calendar, so that one appears only while one is open). Every action is a toggle under **Settings → Configuration**. Each entry point is configured separately under **Settings → Configuration**: pick which actions appear when you right-click in the file explorer, and which appear from a note's tab or header, or clear either list to add nothing there. Plain notes are untouched, the stopwatch entry follows your time-tracker setting, and the whole group can be turned off per planning system in **Settings → General → Interface**. See [File Menu Actions](./features/management/file-menu-actions.md).
- **View unreleased**: a new button under **View changelog** in Settings → General shows the features and fixes that have landed and will ship in the next release, read live from the online changelog each time you open it. See [General → Unreleased changes](./configuration/general.md#unreleased-changes).

### Improved
- Bug reports attach the Doctor's findings as well as your logs, as two separate choices you can review and untick independently: **Include a health check** (what the plugin thinks is wrong) and **Include recent logs** (the evidence behind it). Both are on by default for a bug report, off for anything else, and both are redacted before they leave your device.
- **Changelog viewer**: the changelog now shows one version at a time instead of a long page with **Load more**. Step between versions with the arrows either side of the version number or the ← and → keys, jump to the top or bottom of a long version, or type part of a version to jump straight to it from a searchable list. The Pro banner at the top starts collapsed, and its heading links straight to the free trial. The online changelog gets the same version picker and ← / → keys, and any single release has its own link (`/changelog?version=2.24.0`); the **Update available** pill in the settings header now opens the new version there, with its notes and release video. Versions with a release walkthrough video show it embedded at the top under a collapsible **Release video** heading, including videos published after the release. After an update, the modal opens on the oldest version you haven't seen and steps forward from there. See [General → Changelog viewer](./configuration/general.md#changelog-viewer).
- **Calendar event text layout**: Align event titles, times, and displayed properties left, center, or right within calendar tiles (default: Left), and choose whether title separator dots are always hidden, always visible (the default), or hide with their time label, including all-day and automatically compact tiles. See [Calendar Settings](./configuration/calendar-ui.md#visual-appearance).

### Fixed
- **New events appear immediately, even when Obsidian is busy**: an event you created, duplicated, imported, moved to another planning system, restored with undo, or that a recurring event generated could stay off the calendar for minutes — until a manual refresh — while another plugin or a sync tool kept Obsidian's indexer busy. Pressing **Refresh** repeatedly no longer stacks full rescans that could freeze the calendar; a refresh while one is running joins it.
- Renaming a recurring event's source note renames its generated instances to the new title, keeping each instance's date.
- Categories, name series and prerequisite arrows keep updating after you change a calendar's event folder, without reloading Obsidian.
- A CalDAV or ICS event whose date you remove stays linked to its calendar, so the next sync doesn't create a second copy of it.
- Removing the recurrence from a note stops its repeating occurrences on the calendar straight away, instead of after a reload; adding it back picks up the instances already on disk.
- The event modal's **Note content** field keeps your draft when the note changes on disk in the same moment you start typing — it shows the conflict notice instead of replacing what you had written.
- **Daylight saving no longer shifts event times**: on the morning a device's clocks change, recurring instances, derived end times and **Sort Date** keep the same values on every device.
- **A planning system no longer claims folders that merely share its name**: with a planning system rooted at `Tasks`, notes in a sibling folder like `TasksArchive` or `Tasks-old` were treated as belonging to it — **Open current note in calendar** and **Edit active note** acted on them instead of reporting them as outside the folder. Folder matching now stops at the folder boundary, so only notes genuinely inside the configured folder (at any depth) count. See [Folder Scanning](./features/calendar/folder-scanning.md).
- **Template errors are no longer silent**: when your event template fails to run or can't be found, a notice now tells you which template and why, instead of quietly creating the event without it.
- **`webcal://` links in ICS URL subscriptions**: subscription links that start with `webcal://` or `webcals://` — what Apple Calendar, iCloud and Outlook hand out when you share a calendar — failed both **Test URL** and every sync. Paste them as-is; Prisma fetches them over `https://`. See [Integrations → ICS URL Subscriptions](./features/advanced/integrations.md#adding-a-subscription).

---

## 2.24.0 - 9/10/2026

> **TLDR:** Report a bug — with a screenshot of it — rate Prisma, and open a Help Center, all without leaving Obsidian. Event modals gain a full **Note content** field, timed events get Normal/Small/Hidden/Auto time display modes per view, and tabs, header actions and context-menu items take independent icon, text and background colors. Prisma's own housekeeping now waits for Obsidian to finish indexing and reaches the same decisions on every synced device, with a Writer/Reader device role you pick at first launch and a new Logging section for when something needs diagnosing.

### Added
- **In-app Help Center**: **General → Help & support** now has an **Open help center** button that opens a tabbed modal embedding the FAQ and Troubleshooting documentation pages (bundled with the plugin, so they're always current) plus one-click links to the docs, GitHub issues and feedback. See [General → Help Center](./configuration/general.md#help-center).
- **Independent icon, text, and background colors**: tabs (including subgroup tabs), header actions, and context-menu items now have separate, resettable color controls, and your choices preview in the manager exactly as they render. Icon color tints the glyph, text color tints the label, and background color fills the surface behind it — each manager offers only the controls its own surface can paint, so header actions, which render as icon-only buttons, take icon and background color. See [Tabbed Views → Tab Icons and colors](./features/views/tabbed-views.md#tab-icons-and-colors).
- **Note content in event modals**: create and edit event modals include a full-width plain-text **Note content** field that expands to fit its text without an inner scrollbar, so agendas, meeting notes, and links can be saved without opening the note separately. The fixed event header, Title field, and divider, together with up/down arrow controls, keep the modal's scrolling form navigable. The field follows external note edits while it is untouched, warns before overwriting a concurrent edit, participates in undo, and is reachable with the header button or `Ctrl/Cmd+Shift+N`.
- **Event time display modes**: Choose **Normal**, **Small**, **Hidden**, or **Auto** separately for timed events in week/day and month/year views. Auto responds to the rendered tile: time drops from short or narrow tiles and returns as the tile has room, while phone month views keep their compact title-only layout. Configure both under **Settings → Calendar → Event appearance**. See [Calendar Settings](./configuration/calendar-ui.md#visual-appearance).
- **Privacy & diagnostics** documentation — a new docs page explains what stays on your device, what leaves it and when, and how any diagnostics you share are redacted first: paths and note names abbreviated, property values reduced to their type, secrets never included, and nothing sent without your explicit action.
- **First-launch import and device roles**: Restore settings from a JSON file or pasted JSON during setup, then choose Writer or Reader for each device before automatic sync starts. Writer is the normal choice for a single device, your primary device (the one you use most), or devices not used simultaneously; change concurrent devices to Reader only if conflicts appear. The top-level **Device role** control in General Settings reopens the same chooser later. Unresolved devices remain Readers and show a warning until configured. The chooser links directly to [Multiple devices and sync](./features/advanced/multi-device-sync.md); see also [Quick Start](./quickstart.md).
- **In-app ratings**: Rate Prisma without leaving Obsidian from the General settings tab's **Review** button, using full or half stars and an optional note. If you have a verified Pro license with its key entered, the modal also shows a checkbox, on by default, to include the key so the review is linked to your Pro account — uncheck it to send without the key. Without a verified Pro license the checkbox is not shown and no key is sent. No note or calendar content, vault name, name, or email is sent. See [General settings](./configuration/general.md#rate--review).
- **Logging settings**: a new **Logging** section in the General tab controls what Prisma records about its own work. Pick the minimum level to keep (lower it to Debug while reproducing a problem), choose whether entries are mirrored to the developer console and from which level, and optionally write rotated log files inside the plugin folder that survive a restart — with **Show advanced options** revealing the size at which the current file rotates and how many rotated files, and how many days, to keep before old ones are deleted automatically. Each device writes and cleans up its own files, named `current-<device>.jsonl`, so file logging is safe on a vault whose `.obsidian` folder is synced. File logging is off by default. See [General → Logging](./configuration/general.md#logging).
- Report a bug, request a feature or send feedback without leaving Obsidian — from **Settings → General → Send feedback**, or the **Send feedback** command, which you can bind to a hotkey to report a problem while it is still on screen. A bug report attaches the recent warnings, errors and last few minutes of activity by default, you can add screenshots by picking a file or pasting one straight into the modal, and everything attached is shown for review before you send it. On a Pro install the report carries your license key so it can be linked to your account, with a checkbox to opt out. A failed send keeps your text and attachments so you can retry.
- Report a bug with pictures of it: new **Report a bug** and **Take a screenshot & report a bug** commands (both hotkey-bindable, and available as **Send Feedback** / **Take Screenshot & Send Feedback** toolbar actions) sit beside **Send feedback**, and the report gets out of the way of the thing it's asking about — press the camera beside the close button, go to the broken view, hit Enter to photograph the Obsidian window, and the report returns with the picture attached and everything you typed intact. Repeat for up to three pictures. Leaving the report — Escape, a click outside, the close button — always keeps it; opening feedback again brings it back, and **Clear** is the one control that throws it away.

### Improved
- The Properties tab now explains property ordering with worked before/after examples, spells out that your own keys keep their values and their relative order, and shows how the keys above the first Prisma property decide where the block lands.
- Every worked-example and explanation panel in settings folds away once you've read it — property order, event types, recurring events, display properties, and the four example panels on the Rules tab. Each remembers its own state on that device.
- **Settings explain multi-device use**: a **Using several devices** box under General (next to Read-only mode) and a **Syncing from several devices** box under Integrations describe what Prisma writes on its own, what to sync, and the situations that still call for a single writing device — auto-assigned ZettelIDs, reminders and the time tracker. The Read-only mode description lists everything it turns off. See [Multiple devices and sync → What to be aware of](./features/advanced/multi-device-sync.md#what-to-be-aware-of).
- **External calendar notes converge across devices**: CalDAV sync, ICS subscriptions, and manual ICS imports use stable UID-derived note names by default, repeated imports skip existing events, and subscriptions adopt matching imported notes. A **Synced note naming** setting keeps creation-time filenames available. See [Integrations](./features/advanced/integrations.md#several-devices).

### Fixed
- **More robust startup**: Prisma now waits until Obsidian has finished indexing your vault before it does any work of its own — calendar-subscription and CalDAV syncs, recurring instances, marking past events done, cleaning up duplicates. The wait is progressive, so a large vault on a slow start simply takes as long as it needs, and nothing is written until the index is complete. See [Integrations → Syncing and vault indexing](./features/advanced/integrations.md#syncing-and-vault-indexing).
- **"No icon" now removes a tab's icon**: selecting **No icon** in the tab manager's icon picker now persists an explicit removal instead of snapping back to the default icon. The tab keeps its label text, and reset restores the default icon.
- **One calendar across all your devices**: with the vault synced (LiveSync, Obsidian Sync, iCloud, Syncthing, git), every device now makes the same automatic decisions, so Prisma's own housekeeping no longer produces duplicate notes or sync conflicts. A recurring series gets its id from its source note, so two devices that both index a new series before the other's write arrives agree on one id instead of each generating a full second set of instances; an id that a sync conflict changed on disk is adopted rather than fought over. A recurring instance whose file arrives from another device just as it is being generated is used as-is instead of being created again with a ` 1` suffix. And when two notes do end up holding the same recurring instance or the same synced CalDAV/ICS event, every device keeps the same one — the canonical name — instead of each device trashing the other's copy. An all-day event's **Sort Date** is now the same on every device regardless of timezone. See [Multiple devices and sync](./features/advanced/multi-device-sync.md).
- **Quieter housekeeping, and read-only mode that means it**: every automatic write Prisma makes — marking events done, **Sort Date**, **Calendar Title**, reminder flags, recurring-instance updates, series propagation, the time tracker's periodic end-time save, CalDAV/ICS updates — now waits until the vault is indexed, runs one write at a time per note, and is skipped entirely when the note already holds the value, so a note that another device already updated is not rewritten just to end up identical (fewer sync events, no phantom conflicts). A write queued for a note that gets renamed in the meantime follows the note instead of being lost. **Read-only mode** now covers all of these too: a read-only device does not sync external calendars, normalise **Sort Date**, save time-tracker progress or propagate series changes. See [Multiple devices and sync](./features/advanced/multi-device-sync.md#limiting-writes-to-one-device).
- **CalDAV and ICS subscriptions keep every note in step**: a note synced under an account or subscription that no longer exists on this device (settings not synced yet, or the account re-added) is adopted by the current one instead of being ignored forever — it updates and deletes again like any other synced note. A server-side change that only touches the event's version tag is now written to the note too, so a sync no longer re-plans the same update on every start. Synced notes no longer record the moment this device synced them (`lastSyncedAt`) — the one value two devices could never agree on; a note written earlier keeps it until its next update, which drops it. See [Integrations → Syncing and vault indexing](./features/advanced/integrations.md#syncing-and-vault-indexing).
- **All-day events are marked done after their day ends**: the periodic scan marked an all-day event done at midnight at the start of its day; it now waits until the day is over, the same as when the note is indexed. See [Recurring Events → Generation Control](./features/events/recurring-dsl.md#generation-control).

---

## 2.23.0 - 8/31/2026

> **TLDR:** Sync-safe frontmatter — Prisma now writes its properties in one consistent order you arrange yourself in the redesigned Properties tab, so vaults synced across devices (LiveSync, iCloud, Syncthing) stop conflicting over shuffled property order; a new **Normalize property order** button and command scans your vault, shows what's out of order, and fixes it in one confirmed pass with a progress bar. Imported and synced events now pick up your categories automatically, so a "Gym" event from Google Calendar lands under "Health" without you touching it. Obsidian 1.13 compatibility — settings search filters again, and every Prisma dialog renders fully styled inside the new separate settings window. Prerequisite arrows stay anchored to the right event when you drag one into a day's all-day lane, and setup on an existing vault finds the date property you actually use instead of an internal one.

### Added
- **Configurable property order**: the Properties settings tab is now a single reorderable table — rename any property as before, and drag rows (or use the arrow buttons) to choose the exact order Prisma writes to disk, with the most important scheduling properties first by default. Every save regroups Prisma's own properties into that order and leaves all other properties untouched, so synced devices produce byte-identical files instead of endless conflicts on keys like `Sort Date`. Files adopt the order the next time Prisma writes to them. The per-view display lists now sit together under a **Display properties** heading at the bottom of the tab. See [Properties Settings → Property Order](./configuration/properties.md#property-order).
- **Normalize property order**: a **Scan and normalize…** button on the Properties tab (also a command palette entry) scans every event file, lists the ones whose Prisma properties are out of the configured order (the first 20, plus a count of the rest), and — once you confirm — rewrites them in one pass with a progress bar and a completion summary. Files already in order are never touched. Run it on one device after changing the order and let sync propagate. See [Properties Settings → Normalize property order](./configuration/properties.md#normalize-property-order).
- **Categories for imported events**: events pulled in from an `.ics` file or a calendar subscription now run the same auto-assignment rules your hand-created events do — presets, name matching, and substring matching — so a synced "Gym" event lands under "Health" and colors, filtering, and stats treat it like any other event. Categories the feed itself publishes are kept as-is and never overwritten, and events you have already categorized by hand are left alone on re-sync. Turn it off with **Settings → Categories → Auto-assign categories → Auto-assign categories on import**. See [Categories → Auto-assign categories on import](./features/organization/categories.md#auto-assign-categories-on-import).

### Fixed
- **Pro feature notices are clickable**: the notice shown when you run a Pro command on the free plan pasted two long tracking URLs as plain text — unclickable, and impossible to copy out of a notice. It now shows **Docs** and **Get Pro** as real links you can click, and stays up for ten seconds so there's time to reach them. See [Free vs Pro](./features/free-vs-pro.md).
- **Setup finds the date property you actually use**: choosing **Use notes you already have** in the Welcome modal (or **Configure calendar**) now offers your real all-day property instead of one of Prisma's own recurrence fields. The names that planning system already uses — plus Prisma's defaults `Date`, `Start Date` and `End Date` — are offered first even when another dated property appears in more notes; properties Prisma writes itself (`RRuleUntil`, `Sort Date`, the recurrence fields) are excluded from the scan entirely, and vault bookkeeping like `Created` or `Modified` is offered last. Renaming any of these under **Properties** is respected, so re-running **Configure calendar** on a vault that uses your own property names ranks them correctly. See [Quick Start → Adapting Prisma to a folder you already have](./quickstart.md#adapting-prisma-to-a-folder-you-already-have).
- **Settings search filters again**: with Obsidian 1.13's **Open settings in new window** enabled, typing in the settings search box hid nothing — every section stayed on screen, even below the "No settings found" message. Search filters correctly again, and it now filters the whole page rather than only the individual setting rows: explanation boxes, color rules, presets, category rows and help cards answer to the query too, and a section disappears entirely when nothing in it matches. A query that matches a section heading shows that whole section — searching `color` keeps the rules under **Event colors** even though the rules themselves don't contain the word. See [Configuration → Settings Search](./configuration/index.md#settings-search).
- **Dialogs styled in the settings window and pop-outs**: with Obsidian 1.13's **Open settings in new window** enabled, the changelog modal — and every other Prisma dialog opened from settings or a popped-out view — appeared unstyled and its collapsible Pro section wouldn't collapse. All Prisma styling now follows dialogs into whichever window they open in.
- **Daily recurrence saves as shown**: creating an event with **Recurring Event** enabled and the **Recurrence pattern** dropdown left on **Daily** now writes `RRule: daily` and generates the instances, instead of saving an empty `RRule` and no instances. See [Recurring Events → Recurrence Patterns](./features/events/recurring-dsl.md#recurrence-patterns).
- **Readable +N more popover**: clicking a day's **+N more** link in Month or Year view opens a popover that uses the height your screen actually has — it runs from the day cell down to roughly 30px above the bottom of the window (pulling itself upward when the day sits low on screen) and scrolls inside if the day holds more than fits. The events listed in it no longer overlap each other either: each one gets its own row, sized to its title and property pills, so a crowded day reads cleanly instead of stacking text on top of text. See [Calendar View → Day Overflow Popover](./features/calendar/calendar-view.md#day-overflow-popover).
- **Prerequisite arrows on all-day events**: dragging an event onto a day that already holds several all-day events no longer leaves its arrow pointing at whichever event sits at the top of that day's stack — the arrow follows the moved event to its final spot in the lane, with no need to toggle the arrows off and on to fix it and no flicker while the day settles. Arrows also stop pointing at events you can't see: one collapsed behind a **+N more** link shows no arrow until it's visible again, and a dragged event's arrow tracks the drag preview. And an arrow touching the all-day row now stays visible above it instead of being swallowed when the row is pinned. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md#connection-arrows).

## 2.22.0 - 8/4/2026

> **TLDR:** Jump the calendar straight to any date — click the toolbar title or run the new **Go to date** command instead of clicking the arrows week by week. Dragging an event into a different week now lands it exactly where you drop it — no more landing hours off the cursor or snapping back — and the all-day strip accepts drops anywhere in its height. Event text color is now chosen by real contrast — bright backgrounds like yellow get dark text instead of unreadable white — with a new nine-step **Text contrast sensitivity** setting controlling how eagerly the alternative color kicks in.

### Added
- **Go to date**: click the calendar toolbar title (or run the **Go to date** command, hotkey-able in **Settings → Hotkeys**) to open a date picker prefilled with the date you're on, and jump anywhere. The jump keeps your current view — Week stays Week, Month stays Month — and **Navigate back** returns you to where you were, so you can check what's already planned around a date months out and come straight back. See [Calendar View → Go to Date](./features/calendar/calendar-view.md#go-to-date).

### Fixed
- **Cross-week drag lands under the cursor**: dragging an event to the screen edge to page into another week no longer drops it hours away from where you release it — or snaps it back to its original slot — even when the destination week shows a different number of all-day events. All-day events now drop reliably anywhere within a day's all-day strip (not just at its top edge), and the strip keeps a comfortable minimum height so it's always an easy target. While a drag is in flight the strip holds a steady height rendered as normal bordered day cells — arriving in a week with fewer all-day events no longer leaves a detached empty band below them — and the held event stays visible under your cursor across the whole strip. See [Calendar View → Scrolling while dragging](./features/calendar/calendar-view.md#scrolling-while-dragging).
- **Readable text on bright event colors**: events with vivid light backgrounds — yellow, cyan, light green — now use the alternative (dark) text color instead of near-invisible white, and named CSS colors in color rules (like `yellow`) are recognized too. Your default text color stays in charge everywhere it's readable: it only yields when its contrast against the event background drops below a readability floor, so mid-tone backgrounds (reds, oranges, medium greens) keep the look you're used to. The new **Text contrast sensitivity** setting (Settings → Calendar → Event text colors) picks the floor on a nine-step ladder — from **Always primary color** (never switch) through half-step floors (1.5:1 up to 4.5:1; default **Moderate**, 2.5:1) to **Maximum contrast** (always the stronger of the two) — so if, say, your greens switched to dark text and you wanted them white, drop a step or two and they come back. See [Calendar View → Event Text Coloring](./features/calendar/calendar-view.md#event-text-coloring).

---

## 2.21.0 - 6/11/2026

> **TLDR:** Activating Pro is now a single paste-and-click in **Settings → General → License** — no secrets dialog, no ID/value steps. Dragging an event to the top or bottom edge of a zoomed-in day/week view now scrolls the grid slowly so you can drop it on an off-screen time.

### Added
- **Scroll while dragging vertically**: in day and week views, holding a dragged event against the top or bottom edge of a zoomed-in grid now scrolls it slowly up or down — the vertical counterpart to the existing left/right edge paging — so you can drop on a time that's currently off-screen. See [Calendar View → Scrolling while dragging](./features/calendar/calendar-view.md#scrolling-while-dragging).
- **Simpler license activation**: paste your license key into **Settings → General → License** and click **Activate** — Prisma stores it behind the scenes and verifies automatically, with no secrets dialog or ID/value steps (the **Use an existing secret** option is still there if you keep your own). Once active, the section streamlines to your status, a **Refresh** button, and **Deactivate this device**; subscription problems (expired, billing, device limit) are now surfaced prominently so they're hard to miss. See [License & activation](./configuration/license.md).

### Fixed
- **Filter presets work without the expression filter**: selecting a saved preset from the ▼ dropdown now applies its expression even when the **Expression Filter** toolbar button isn't enabled. Previously the preset had nothing to fill and silently did nothing until you added and used the expression filter first. See [Filtering → Filter Presets](./features/organization/filtering.md#3-filter-presets-quick-access).
- **Duplicate synced events on startup**: CalDAV accounts and ICS URL subscriptions no longer re-create notes for events they already track. A sync that ran while the vault was still being indexed — on startup, on an auto-sync tick, or right after a reindex — could create a fresh note for every remote event and then trash the copies moments later; syncs now wait for indexing to finish before deciding what to create. See [Integrations → Syncing and vault indexing](./features/advanced/integrations.md#syncing-and-vault-indexing).

---

## 2.20.1 - 6/9/2026

### Fixed
- **Obsidian ESLint rule compliance**: cleaned up code flagged by the Obsidian-specific ESLint rules so the project passes the stricter plugin lint checks without changing runtime behavior.

---

## 2.20.0 - 6/7/2026

> **TLDR:** The **Properties** tab now shows an indexing summary — how many notes became events and how many couldn't be read — with a **Reindex** button to force a fresh re-read. And changing any property mapping or filter now takes effect immediately instead of doing nothing until you restart Obsidian.

### Added
- **Indexing summary and one-click reindex**: settings now shows how your folder's notes resolved right under the **Active planning system** selector — *9 timed · 14 all-day · 3 untracked · 3 couldn't be read* — so you can tell at a glance whether the calendar is wired up, with a **Reindex** button (alongside the now concisely-named Create / Delete / Clone / Rename / Configure) to force a fresh re-read. A one-time notice summarises the same counts the first time a folder is indexed. See [Indexing summary and reindex](./features/calendar/multiple-calendars.md#indexing-summary-and-reindex).

### Fixed
- **Reactive to property and filter changes**: renaming or remapping any property (dates, title, category, status, recurrence, notifications…) or editing a filter now makes Prisma re-read your existing notes on the spot — it just works immediately, instead of doing nothing until you restart Obsidian.

---

## 2.19.0 - 6/4/2026

> **TLDR:** The view-header action buttons are now responsive at every pane size — only as many icons as fit show, the rest tuck into a **More actions** overflow menu, and **Manage** stays anchored at the top-right. A mobile / narrow-pane layout pass wraps the view tabs and toolbars, reflows the settings editors and Create Event modal, and makes the split/dashboard charts and yearly heatmap scrollable. Onboarding is clearer too: the license and integrations settings now link straight to their docs, including a new license-activation guide and a step-by-step Google Calendar guide.

### Improved
- **Responsive header actions at every pane size**: the view-header icon row now adapts to the available width on desktop and mobile alike — it shows only as many action buttons as fit, tucks the rest into a **More actions** (⋯) overflow menu at the end of the row so a trimmed action is always one click away (never stranded off-screen), keeps the **Manage** button anchored at the top-right so it's always reachable, and re-packs live as you resize the pane or reorder, add, or remove actions (an action you move into range appears immediately). See [Header Actions → How it works](./features/views/header-actions.md#how-it-works).
- **Clearer onboarding from settings**: the more involved settings now link straight to their documentation so help is one click away. A new [License & activation](./configuration/license.md) guide explains where your license key comes from, how it's stored, and how to activate Pro on each device — linked right from the License settings. The CalDAV and ICS URL subscription headings link to their guides, with a dedicated step-by-step [Connect Google Calendar](./features/advanced/integrations/google-calendar.md) guide for the most common setup.

### Fixed
- **Mobile**: a layout pass for phones and narrow panes. The view tabs wrap onto multiple rows so every tab (including Dual Daily and Dashboard) stays tappable instead of being cut off the right edge; the Timeline, Heatmap, and Gantt toolbars wrap so the filter and **Search events…** box stay visible instead of vanishing off the edge; the colour-rule, filter-preset, and category settings editors reflow onto two rows so their inputs are wide enough to type in; the Create Event modal centers its title with the **Virtual** toggle inline, keeps each checkbox and toggle on one line with its label, and stops the date picker from being clipped by compact **Now** / **Fill** buttons; the split and dashboard views (Dual Daily, Daily + Stats, Monthly + Stats, Dashboard) render their panels in a single scrolling column and scroll to reveal the full distribution chart, whose legend is hidden on phones so the pie itself stays visible; the yearly heatmap keeps its full width and scrolls sideways from January; and dragging an event to the left/right edge to page the calendar now works with touch, not just a mouse. See [Calendar View → Mobile layout](./features/calendar/calendar-view.md#mobile-layout).

---

## 2.18.0 - 5/22/2026

> **TLDR:** Your Pro license now re-verifies quietly in the background about once a day, with a clearer License panel and a **Deactivate this device** button. ICS export/import and the CalDAV timezone dropdown now cover every standard UTC offset, including the half- and 45-minute zones. Notes with a single date property render as all-day events without an `All Day` flag, plus fixes for midnight-crossing stats, the running stopwatch's End time, stale events, and moves between planning systems.

### Improved
- **Complete timezone coverage**: the ICS export/import and CalDAV timezone dropdown now lists a zone for every standard UTC offset from UTC−12 to UTC+14 — including the half-hour and 45-minute zones (e.g. UTC+2 Athens, UTC+3:30 Tehran, UTC+5:45 Kathmandu, UTC+12:45 Chatham) — so you can pick an accurate zone wherever you are. See [Integrations → Timezone Handling](./features/advanced/integrations.md#timezone-handling).
- **License & Pro account management**: your Pro license now re-verifies quietly in the background about once a day while you're online, so access stays current without restarting Obsidian and the 7-day offline window keeps rolling forward (you're rarely asked to re-verify, even after long offline stretches). The License settings now show your trial, renewal, or cancellation date alongside the offline-grace date, with a clear next step when something needs attention (inactive subscription or device limit), and you can **Deactivate this device** to free a seat before switching computers. See [Free vs Pro](./features/free-vs-pro.md#how-to-upgrade).

### Fixed
- **Minimized stopwatch session is more robust**: While tracking, the End stayed pinned at the start+5-minute stamp instead of moving with the timer, and restoring a long-minimized session reopened with that outdated End — it now advances to the current time every 5 minutes while running, both in the open modal and on restore. Renaming the tracked note while a minimized session runs no longer drops the timer as if the event were deleted; tracking now follows the note to its new name. See [Time Tracker → Minimize & Auto-Save](./features/management/time-tracker.md#minimize--auto-save).
- **Stale events are cleared when you interact with them**: if an event's note is deleted or moved outside the calendar, clicking, right-clicking, or dragging the leftover event now removes it from the grid instead of erroring that it can't be opened or deleted. See [Calendar View → Removing stale events](./features/calendar/calendar-view.md#removing-stale-events).
- **More reliable moves between planning systems**: moving an event to another planning system no longer occasionally leaves a duplicate behind, and Undo / Redo now reverses the move instead of sometimes reporting "Nothing to undo." See [Multiple Planning Systems → Moving an event between planning systems](./features/calendar/multiple-calendars.md#moving-an-event-between-planning-systems).
- **A single date property now just works**: notes with one date value (e.g. `Date: 2026-06-01`) appear on the calendar as all-day events without needing an `All Day` flag — the flag is now an optional override, not a requirement. See [Properties → How Prisma decides event type](./configuration/properties.md#how-prisma-decides-event-type).
- **Events crossing midnight are counted accurately in stats and capacity**: an event like 10:00 PM–12:15 AM now adds only its in-day slice to each day (2h to the first day, 15m to the next) across the daily, weekly, and monthly stats and the capacity total, instead of its full duration to both. Capacity tracking also stretches the day's active window to midnight to fit a late-running event. See [Daily + Stats → Events that cross midnight](./features/views/daily-stats.md#events-that-cross-midnight) and [Capacity Tracking](./features/views/capacity-tracking.md#how-it-works).
- **Bigger indexing spinner in the middle of the calendar**: Calendar view now shows a loading spinner in the center instead of at the bottom, where it was easy to miss. See [Calendar View → Indexing Indicator](./features/calendar/calendar-view.md#indexing-indicator).

---

## 2.17.0 - 5/19/2026

> **TLDR:** Prisma Calendar is now in the official Obsidian Community Plugin Store — install with one click from inside Obsidian. Click any pie-chart legend entry on the stats views to filter that category out and rescale the chart, table, and totals to 100% over what remains. Every Manage X modal (header actions, tab manager, context menu, dashboard layout) now has a **Reset to defaults** button with a confirmation prompt, and the event modal gets keyboard shortcuts for **Assign categories** (⌘⇧C) and **Assign prerequisites** (⌘⇧P) — plus a sturdier title autocomplete flow.

### Added
- **Available in the Obsidian Community Plugin Store**: Prisma Calendar is now listed in Obsidian's built-in plugin browser. [Add to Obsidian](obsidian://show-plugin?id=prisma-calendar) or search "Prisma Calendar" under **Settings → Community plugins → Browse**.
- **Filter the stats view by clicking pie-chart legend entries**: Click any label in the pie-chart legend on **Daily + Stats**, **Monthly + Stats**, or **Heatmap Monthly + Stats** to hide that entry. The chart, table percentages, total duration, and event count all rescale over what remains. A **Show all** button appears next to the totals while any entry is hidden. See [Daily + Stats → Filtering by legend](./features/views/daily-stats.md#filtering-by-legend).
- **Event-modal shortcuts for Assign categories and Assign prerequisites**: **Ctrl+Shift+C / ⌘⇧C** opens the Assign Categories picker, **Ctrl+Shift+P / ⌘⇧P** opens Assign Prerequisites — both work from anywhere inside the event modal. See [Categories → Assigning Categories](./features/organization/categories.md#assigning-categories).
- **Reset to defaults in every Manage X modal**: The header action manager, tab manager, context menu item manager, and dashboard layout editor each have a **Reset to defaults** button at the top, next to the "Show settings button" toggle (or the dimension controls in the layout editor). Click it and confirm to wipe order, visibility, renames, icon overrides, and color overrides back to the shipped defaults. See [Header Actions → Reset to Defaults](./features/views/header-actions.md#reset-to-defaults), [Tabbed Views → Managing Tabs](./features/views/tabbed-views.md#managing-tabs), [Context Menu → Managing menu items](./configuration/toolbar-and-menus.md#managing-menu-items), and [Dashboard → Layout](./features/views/dashboard.md#layout).

### Fixed
- **Title autocomplete flow**: accepting a suggestion now writes the chosen value (`Planning`, not `Planni`), the popup closes so a second Enter submits the modal, and the cursor reliably lands in the title input when opening Create from outside the calendar (command palette, ribbon, hotkey). See [Title Autocomplete](./features/events/title-autocomplete.md).
- **Restoring a stopwatch-tracked new event duplicated the file**: A second Save persisted a duplicate instead of editing the original. See [Time Tracker → Minimize & Auto-Save](./features/management/time-tracker.md#minimize--auto-save).
- **Stopwatch ▶ continue ignored Start Date edits**: Editing Start Date and clicking **▶ continue** — either from idle or after Stop — kept the old start, so Total was stuck on the original elapsed instead of recalculating from your edit. Both paths now read the live Start Date value. See [Time Tracker → Continue From Existing Start](./features/management/time-tracker.md#continue-from-existing-start).
- **Category colors broke for names with quotes or backslashes**: A color assigned to a category whose name contains `'` or `\` now matches and applies correctly. See [Color Rules → Category Color Management](./features/organization/color-rules.md#category-color-management).
- **Dashboard table couldn't scroll past the visible rows**: The bottom table on each dashboard subtab now scrolls within its cell when rows overflow, so the lower rows and the pagination controls stay reachable. See [Dashboard → Layout](./features/views/dashboard.md#layout).

---

## 2.16.0 - 5/11/2026

> **TLDR:** Right-click any event to **Move to planning system…** — the note relocates and its frontmatter is translated to the destination's schema. **Categories now count untracked events** with full statistics, and **category rename / delete are undoable**. Icons get a **visual picker** with live previews, plus per-tab icon and color editing. Settings now show an **Update available** badge when a newer release ships, and remember your active tab and scroll position between opens.

### Added
- **Move event to another planning system**: Right-click an event and choose **Move to planning system…** to send it to another calendar. The note is moved into the destination's directory and its frontmatter is translated to the destination's property schema (e.g., `Start Date` → `Begin`, `Category` → `Topic`). Custom user keys are preserved. Also exposed via `PrismaCalendar.moveEventToCalendar` API. See [Multiple Planning Systems → Moving an event between planning systems](./features/calendar/multiple-calendars.md#moving-an-event-between-planning-systems).
- **Series shortcut context menu items**: Three new right-click items — **Show name series**, **Show category series**, and **Show recurring series** — open the Event Series Modal directly on the corresponding tab. Category and recurring shortcuts only appear when applicable. See [Event Groups → Series Shortcuts](./features/events/event-groups.md#series-shortcuts-in-context-menu).
- **Collapsible planning system management**: A chevron toggle next to the version badge collapses the planning system selector and action buttons, giving more room for settings content. See [Multiple Planning Systems → Managing planning systems](./features/calendar/multiple-calendars.md#managing-planning-systems).
- **Visual icon picker**: Editing any icon field now opens a searchable grid with live-rendered previews of every available icon. Click to apply, or **No icon** to remove it. See [Tabbed Views](./features/views/tabbed-views.md#tab-icons).
- **Tab icons and color editing**: Tabs support optional inline icons and the tab manager lets you edit each tab's name, icon, and color. Icons are also now optional everywhere — context menu items, header actions, and tabs render cleanly without one. See [Tabbed Views](./features/views/tabbed-views.md#managing-tabs).
- **Update available badge in settings**: When a newer release of Prisma Calendar is published, settings now show an **Update available** pill next to the version badge. Click it to jump to the GitHub release notes. The check runs once a day and can be turned off under **General → Check for updates**. See [General Settings → Check for updates](./configuration/general.md#check-for-updates).
- **Resizable split for Dual Daily, Daily + Stats, Monthly + Stats, and Heatmap Monthly + Stats**: Drag the divider between columns on any of these tabs to adjust the split. The position persists per calendar, so each tab opens at the size you left it. See [Dual Daily](./features/views/dual-daily.md), [Daily + Stats](./features/views/daily-stats.md), [Monthly + Stats](./features/views/monthly-calendar-stats.md), and [Heatmap Monthly + Stats](./features/views/heatmap-monthly-stats.md).

### Improved
- **Plugin bundle is ~22% smaller (5.5 MB → 4.4 MB)**: Pro feature preview screenshots now load from the docs site instead of being inlined into `main.js`, plus tighter tree-shaking of Chart.js and removal of an unused dependency. The plugin now syncs between devices on **Obsidian Sync's Standard plan** (5 MB per-file limit).
- **Embedded tab statistics react to event changes**: The statistics panels on **Daily + Stats**, **Monthly + Stats**, and **Heatmap Monthly + Stats** refresh automatically when vault events affecting the visible day or month change — totals, pie chart, table, and capacity stay aligned with additions, edits, deletions, and recurring updates without switching tabs. See [Daily + Stats → Live updates](./features/views/daily-stats.md#live-updates) (same engine on the monthly tabs).
- **Settings remember active tab and scroll position**: Closing and reopening settings restores the tab you were on and your scroll position within it. See [Configuration](./configuration/index.md#settings-state-persistence).
- **Categories count untracked events**: Categories now include untracked notes, so they now appear with real statistics totals, and rename / delete operations show an **"Also apply to N untracked events"** toggle (ticked by default) so the cascade reaches every note carrying the category. See [Categories → Managing Categories](./features/organization/categories.md#managing-categories).
- **Undo / redo for category rename and delete**: Both operations are now part of the standard undo history. After a rename or delete, the success notice exposes an inline **Undo** link, and **Prisma Calendar: Undo** / **Prisma Calendar: Redo** from the command palette walk the file rewrites plus the matching color rule in one step. See [Categories → Renaming and Deleting Categories](./features/organization/categories.md#renaming-and-deleting-categories).

### Fixed
- **Event modal accepted submits with no title or date**: Pressing Save on a fresh / cleared modal silently wrote an empty untracked event. The modal now requires a title plus a start time (or a date for all-day events) before letting you save.
- **CalDAV initial sync not fetching events**: First-time CalDAV sync sometimes produced no events, the initial sync now correctly fetches all calendar objects from the server. See [CalDAV Integration](./features/advanced/integrations.md#caldav-integration).
- **ICS export failing on events with reminders**: Exported ICS files with VALARM triggers used an invalid duration format or certain Rrule properties, causing re-import to fail with a parsing error. See [ICS Export](./features/advanced/integrations.md#exporting-events).
- **ICS import crashing on recurring-instance files**: Importing an exported `.ics` could fail with `Could not extract integer from ":1"`, blocking every event from being imported. Fixed, also the importer now skips any unreadable event with a clear in-modal warning instead of aborting the whole file. See [ICS Import](./features/advanced/integrations.md#importing-events).
- **Timeline, Heatmap, and Gantt not updating on settings or color changes**: Changing color rules, default colors, or display settings had no effect on the Timeline, Heatmap, or Gantt until you switched tabs. All three views now refresh automatically when rendering-relevant settings change. See [Timeline](./features/views/timeline.md#live-updates), [Heatmap](./features/views/heatmap.md#live-updates), and [Gantt](./features/views/gantt.md#live-updates).
- **Documentation links in changelog not clickable**: Relative documentation links in the What's New modal and in-app changelog viewer did nothing on click. They now open the corresponding page on the documentation site. See [General Settings → Changelog Viewer](./configuration/general.md#changelog-viewer).
- **Stray virtual events files at half-typed directories**: Typing the calendar directory in settings created a `Virtual Events.md` at every intermediate path. The plugin now waits 3 seconds after the last keystroke before binding the new directory. See [Virtual Events → Storage](./features/events/virtual-events.md#storage).
- **Two planning systems on the same directory could break each other**: When two systems shared a directory but used different sort settings, they fought over the same events. Settings now show a warning and pause sort updates until you fix it. See [Sorting Normalization](./configuration/properties.md#multiple-planning-systems-on-the-same-directory).
- **Capacity indicator disagreeing with the stats panel**: Events with no category were silently dropped from the stats pie chart and table while still counting toward the capacity badge, so the two numbers showed different totals for the same period. See [Capacity Tracking](./features/views/capacity-tracking.md).
- **Minimum Obsidian version raised to 1.11.4**: Earlier versions of Obsidian don't expose the APIs Prisma Calendar uses for the Bases integration and the encrypted secret storage, so older clients silently failed at runtime. The plugin now requires Obsidian 1.11.4 or newer.

---

## 2.15.0 - 4/29/2026

> **TLDR:** New [Quick Start Video](https://youtu.be/dziQK9UQhvE) covering installation, setup, and core workflows from scratch. Smarter onboarding with datetime/date property detection, prefill buttons, and a new **Configure current** button for re-running property detection on any planning system. Planning systems are now fully isolated — creating, deleting, or reconfiguring one never disrupts others, and multiple systems can share the same directory with different property mappings.

### Added
- **Quick Start Video**: New [Quick Start guide video](https://youtu.be/dziQK9UQhvE) walks through everything from installation to setup to daily use — creating events, editing, categories, recurring events, statistics, and multiple planning systems. Highly recommended for both new and existing users to better understand how Prisma works and get the most out of it. See [Quick Start](./quickstart.md).
- **Improved Quick Start documentation**: The [Quick Start page](./quickstart.md) has been completely rewritten to match the video — covering initial setup, how Prisma maps your notes, creating and working with events, categories, recurring events, statistics, multiple planning systems, and settings.
- **README rewrite**: The [README](https://github.com/Real1tyy/Prisma-Calendar) and docs landing page have been restructured top to bottom — clearer text, better visual hierarchy, a new **How Does It Work?** section that answers the most critical question upfront, and less noise between you and the information you need.
- **First-launch welcome flow**: Fresh installs now open a dedicated welcome modal. It scans the vault for folders with date-like properties — split into **datetime** and **date** categories — with click-to-copy property names and inline **"Use"** prefill buttons next to each property field. When multiple folders are detected, a hint explains that each can become its own planning system. See [Quick Start](./quickstart.md#initial-setup).
- **Configure current calendar**: New **Configure current** button in calendar management opens a focused modal that scans the vault for date-like properties and lets you set the directory and property names with the same detection and prefill workflow as onboarding. See [Quick Start](./quickstart.md#initial-setup).
- **Subscription management button**: The License section now shows a **Manage Subscription** button for Pro users (links to account page) or a **Subscribe** button for free users (links to purchase page). See [General Settings → License](./configuration/general.md#license).
- **In-app changelog viewer**: Browse the full changelog with lazy-loaded entries directly from Settings → General → Help & Support. See [General Settings → Help & Support](./configuration/general.md#help--support).
- `RRuleUntil` **recurring end date**: Recurring sources can now define an inclusive final occurrence day with `RRuleUntil` (or your renamed property). Physical generation and virtual previews both stop after that date, so bounded schedules like semesters no longer spill into future months. See [Recurring Events](./features/events/recurring-dsl.md#rruleuntil-end-date).

### Improved
- **What's New modal styling**: Refreshed Pro section with subtle accent coloring and a collapsible toggle — click the header to collapse or expand it, freeing up space for the changelog content.
- **Fully isolated planning systems**: Multiple planning systems can now share the same directory with different property mappings — each sees only the events matching its configured properties. Creating, deleting, or reconfiguring one system never disrupts others. See [Multiple Planning Systems](./features/calendar/multiple-calendars.md).
- **Settings open to last-used planning system**: Opening settings now pre-selects the planning system you last interacted with instead of always defaulting to the first one. See [Multiple Planning Systems](./features/calendar/multiple-calendars.md).
- **Renaming a planning system updates everywhere**: Renaming now immediately updates the ribbon icon tooltip, command palette entries, and the open tab name — no restart needed. See [Multiple Planning Systems](./features/calendar/multiple-calendars.md).

### Fixed
- **Monthly color dots showing for events with no custom color**: Events without a matching color rule displayed the default color as a dot in monthly/year view. Color dots now only appear for events with configured color rules. See [Color Rules → Multi-Color Across All Views](./features/organization/color-rules.md#multi-color-across-all-views).
- **Stale note preview in hover tooltip**: Editing a note's body content and hovering over the event again now shows the updated text immediately. See [Calendar View → Event Interaction](./features/calendar/calendar-view.md#event-interaction).
- **Calendar stuck on "Indexing calendar events..." after reconfiguring directory**: Changing a calendar's directory via the Configure button left the calendar view frozen on the indexing spinner. See [Quick Start](./quickstart.md#initial-setup).
- **Creating or deleting a planning system re-indexed all other calendars**: Adding, cloning, or removing a planning system closed settings, reset open views, and forced a full re-index of unrelated calendars. Each operation now only touches the affected planning system. See [Multiple Planning Systems](./features/calendar/multiple-calendars.md).
- **Deleting a planning system left orphaned ribbon icons and commands**: The ribbon icon and command palette entries for a deleted planning system persisted until restart. See [Multiple Planning Systems](./features/calendar/multiple-calendars.md).
- **New planning systems sharing another calendar's events**: Creating multiple planning systems could cause them to show events from the wrong directory. Each planning system now operates independently. See [Multiple Planning Systems](./features/calendar/multiple-calendars.md).

:::note Active Development
Prisma is under active, full-time development. If you have ideas for improving the onboarding experience, feature requests, bug reports, or suggestions for integrations — please [open an issue on GitHub](https://github.com/Real1tyy/Prisma-Calendar/issues). Your feedback directly shapes what gets built next.
:::

---

## 2.14.0 - 4/21/2026

> **TLDR:** New **Settings transfer** and **Year view**. **Multi-color gradients and color dots** now work across Gantt, Timeline, Heatmap, and event series modals — not just the calendar. Export your plugin config as JSON and re-import it on another vault. **CalDAV subscriptions** now pick up server-side deletions. **Title property** wins over **Calendar Title** everywhere.

### Added
- **Settings transfer (import / export / reset)**: New **Settings transfer** row at the bottom of **General** — export your plugin settings as JSON (only fields you changed from defaults are included), re-import them on another vault, or reset every setting to its default with one click (protected by a confirmation dialog). Local-only keys (license secret reference) are never touched. See [General Settings → Settings Transfer](./configuration/general.md#settings-transfer).
- **Year view**: New **Year** toolbar button in the main calendar tab shows all twelve months in a compact grid. Events render as compact chips under "+more" button, color dots show at the top of each day cell (same as monthly view), and the entire palette matches your Obsidian theme. Click an event to open it, click a day to create one, use prev/next to step by year. See [Calendar View](./features/calendar/calendar-view.md#view-modes).
- **CalDAV picks up server-side deletions (Pro)**: Delete an event in iCloud, Google, Nextcloud, Fastmail, or Zimbra and Prisma now removes the local note on the next sync. Previously, deletions stayed stuck on the server. No setup needed — it just works after the update. See [CalDAV integration](./features/advanced/integrations.md#caldav-integration).
- **Multi-color everywhere**: Color gradients and overflow color dots now render in Gantt bars, Timeline items, Heatmap detail rows, and event series modal rows — matching the calendar view behavior. See [Color Rules → Multi-Color Across All Views](./features/organization/color-rules.md#multi-color-across-all-views).
- **Index subdirectories toggle**: New setting in **General → Calendar directory** to control whether events in nested subfolders are indexed. Enabled by default — disable it to restrict indexing to direct children only. See [General Settings](./configuration/general.md#calendar-directory).

### Improved
- **Title property takes priority over Calendar Title**: When both are set, your **Title property** now shows everywhere — calendar, edit modal, Gantt, Timeline, Heatmap, context menus, notifications, event lists. Before, the auto-generated **Calendar Title** quietly overrode it. **Calendar Title** still fills in when the Title property is empty. See [Properties](./configuration/properties.md#title-property) and [ZettelID Naming](./features/management/zettelid-naming.md#calendar-title-vs-title-property).

### Fixed
- **Events in subdirectories not appearing on the calendar**: Files stored more than one level deep under the configured calendar folder (e.g., `courses/CS101/assignments/HW1.md`) were silently excluded after v2.13.0. See [General Settings](./configuration/general.md#calendar-directory).
- **Duplicate event not opening the cloned note**: The duplicate command silently skipped opening the new note whenever the calendar view was visible. It now always opens the clone in a new tab. See [Hotkeys](./features/advanced/hotkeys.md#duplicate-current-event).
- **Virtual events file created at vault root when directory is empty**: With no calendar directory configured, the plugin created a `Virtual Events.md` file at the vault root on startup. It now skips binding until a directory is set. See [Virtual Events](./features/events/virtual-events.md).
- **Title property saved with ZettelID suffix on edit**: Editing an event's title saved something like `After Edit-20250101000000` into your Title property instead of the clean text you typed. Fixed — it now stores exactly what you typed. See [Properties](./configuration/properties.md#title-property).

---

## 2.13.0 - 4/18/2026

> **TLDR:** New **Monthly + Stats** tab — a month-locked calendar paired with live monthly stats. New **Heatmap Monthly + Stats** showing heatmap motnhly with stats.

### Added
- **Event title validation**: The create/edit event modal now blocks saves when the title contains filename-illegal characters (`/`, `\`, `:`, `*`, `?`, `"`, `<`, `>`, `|`). A notice explains which character(s) to remove and the modal stays open so you don't lose your work. See [Title Autocomplete](./features/events/title-autocomplete.md#filename-illegal-characters).
- **Monthly + Stats tab**: New tab pairing a month-locked calendar on the left with a live monthly pie chart and breakdown table on the right. Drag events between days, navigate months with the prev/next/today toolbar or arrow keys, and the stats panel re-aggregates instantly. See [Monthly + Stats](./features/views/monthly-calendar-stats.md).
- **Heatmap Monthly + Stats tab (Pro)**: New tab pairing a month-locked heatmap on the left with a live monthly pie chart and breakdown table on the right. Navigating a month on the heatmap re-aggregates the stats panel instantly, giving you "when" and "what" in one view for monthly retrospectives. Hidden by default — restore it via the tab manager. See [Heatmap Monthly + Stats](./features/views/heatmap-monthly-stats.md).
- **Duplicate current event command**: Duplicate any event note from the command palette or a hotkey — no need to open the calendar. Works on untracked events too. See [Hotkeys](./features/advanced/hotkeys.md#duplicate-current-event).
- **Make untracked context menu action**: Right-click any event and pick "Make untracked" to clear its date/time and move it into the untracked events dropdown — the same result as dragging it there. See [Untracked Events](./features/events/untracked-events.md).
- **Drag events between Dual Daily panes**: Drag an event from one daily pane onto the other to reschedule it to that day. The drop time becomes the event's new start time and both panes refresh automatically. See [Dual Daily](./features/views/dual-daily.md).

### Improved
- **Category assignment presets take precedence**: When a custom category assignment preset matches an event name (by exact or substring match), the "auto-assign when name matches category" and substring-match rules are now skipped — only the preset's categories apply. Previously both rules stacked, which pulled in unwanted categories alongside the preset's. See [Categories](./features/organization/categories.md#custom-presets).

### Fixed
- **Duplicate event dropping most frontmatter on first try**: Duplicating an event could produce a copy missing dates, category, participants, and other fields until the action was repeated.
- **Negative stats totals from malformed events**: Events with end before start (e.g. crossing-midnight entries where the end date wasn't advanced) produced negative durations that broke monthly/daily totals, pie percentages, and capacity math. Now clamped per-event to zero.
- **Stale Sort Date when event type changes**: Converting a timed event to all-day (or vice versa) under a single-type sorting strategy, or making an event untracked, left a stale `Sort Date` value in frontmatter. The property is now cleared so sort data stays in sync with the current event type. See [Sorting Normalization](./configuration/properties.md#sorting-normalization-for-external-tools).
- **Wrong virtual event dates for yearly and custom-interval recurrences**: Yearly and custom-interval daily events could appear on incorrect dates. Events now correctly align to their recurrence cycle. See [Recurring Events](./features/events/recurring-dsl.md).
- **Events sometimes incorrectly marked as done**: Recurring instances could be prematurely marked as done — timed events were marked at start time instead of end time, and all-day events were marked at midnight instead of end of day. See [Recurring Events](./features/events/recurring-dsl.md).
- **Removing last participant in edit modal not saving**: Clearing all participants from an event and saving did not remove them from frontmatter — the old value persisted. See [Participants](./features/events/participants.md).
- **Back/forward navigation losing forward history**: Navigating back and then performing any view change permanently destroyed forward history, making the forward button unusable. Both back and forward navigation now work reliably.
- **Imported all-day events off by one day outside UTC**: Importing an ICS feed on any non-UTC machine shifted all-day events back by a day (e.g. 2026-06-04 arrived as 2026-06-03 in GMT+2). Imported dates now survive the round-trip regardless of your system timezone. See [Integrations](./features/advanced/integrations.md).
- **Renaming or deleting a category not propagating to the calendar**: Bulk renames and deletes from the Categories settings rewrote the event files on disk but the calendar and Categories list kept showing the old name, even after restart. Now you no longer have to restart the plugin after renaming or deleting a category. See [Categories](./features/organization/categories.md).

---

## 2.12.0 - 4/1/2026

> **TLDR:** Manual virtual events — create calendar time blocks without vault files. Batch Make Virtual and Make Real actions to transform notes back and forth. Start tracking directly from the untracked events dropdown. Weekdays and Weekends recurrence presets. Browser-style back/forward navigation. Settings cleanup — removed useless toggles, split excluded props per propagation type, dedicated Performance section.

### Added
- **Manual Virtual Events**: Create calendar events without backing vault files for lightweight time blocking and planning. Toggle the Virtual pill in the create/edit modal header, or right-click any event to convert between virtual and physical. All virtual event operations (create, delete, convert) are fully undoable. Use the "Open virtual events file" command to navigate to the storage file. Thanks to [@cweekly](https://github.com/cweekly) for the [idea](https://github.com/Real1tyy/Prisma-Calendar/issues/67). See [Virtual Events](./features/events/virtual-events.md#manual-virtual-events).
- **Batch Make Virtual / Make Real**: Convert multiple events between virtual and physical in batch selection mode. Select file-backed events and click "Make Virtual" to convert them all to virtual entries, or select manual virtual events and click "Make Real" to create backing files. Both buttons are available in the batch selection toolbar. See [Batch Operations](./features/management/batch-operations.md#make-virtual--make-real).
- **Start tracking from untracked events dropdown**: Hover over any untracked event in the dropdown to reveal a ▶ button that converts it to a timed event at the current time and immediately starts the time tracker. Requires time tracker to be enabled in settings. See [Untracked Events](./features/events/untracked-events.md).
- **Weekdays and Weekends recurrence presets**: New "Weekdays (Mon–Fri)" and "Weekends (Sat–Sun)" options in the recurrence pattern dropdown. Selecting either preset automatically sets the correct days and locks the weekday checkboxes. Thanks to [@cweekly](https://github.com/cweekly) for the [idea](https://github.com/Real1tyy/Prisma-Calendar/issues/65). See [Recurring Events](./features/events/recurring-dsl.md).

### Improved
- **All-day events as columns in day/week views**: All-day events now appear side by side as equal-width columns instead of stacking vertically, making better use of horizontal space when multiple all-day events exist. See [Calendar View](./features/calendar/calendar-view.md).
- **Browser-style back/forward navigation**: The Navigate Back button now tracks all view and date changes (not just "Go to source" navigation). A new Navigate Forward button lets you move forward through your navigation history. Both are available as page header actions and commands. See [Calendar View](./features/calendar/calendar-view.md).
- **Simplified settings**: Removed settings that added complexity without real value. The propagation debounce and "show continue button" toggles are gone — they now always use sensible defaults. Removed the "for now" statistics commands (Today's/This Week's/This Month's Statistics) — they're redundant since you can open daily/weekly/monthly stats and click Today.
- **Per-type excluded propagation properties**: The shared "excluded properties" setting has been split into three individual settings — one under each propagation section (recurring instances, name series, category series). You can now exclude different properties per propagation type. Existing values are automatically migrated to all three. See [Event Groups](./features/events/recurring-dsl.md).
- **Performance settings section**: Performance settings (name series tracking, file concurrency limit) moved from Configuration into a dedicated Performance section for better discoverability.

### Fixed
- **Dragging a recurring instance to a new date deletes the event**: Moving a physical recurring instance by dragging it on the calendar caused the event to snap back to its original date and then disappear — the underlying file was deleted instead of moved. The Recurring Instance Date property is now immutable: it marks which occurrence slot the instance was generated for, while the display date (Date/Start Date) can be freely moved. See [Recurring Events](./features/events/recurring-dsl.md).
- **Clearing icon, location, or break time in the edit modal not saving**: Removing the icon, location, or break time from an existing event and pressing Save did not clear the property from frontmatter — the old value persisted. All three fields now correctly delete from frontmatter when cleared.
- **Zero-duration events rendering as 60 minutes**: Events where start and end times are identical appeared as 1-hour blocks on the calendar. They now render as thin slivers matching their actual zero duration.
- **Stopwatch times rounded to minutes, dropping seconds**: Starting and stopping the time tracker always saved times without seconds (e.g. `20:17:00` instead of `20:17:43`). Times now preserve full second-level precision. See [Time Tracker](./features/management/time-tracker.md).
- **Tab command names not refreshing on reorder/rename**: Obsidian commands for switching tabs (e.g., "Go to tab 2: Timeline") did not update their names when reordering or renaming tabs via the tab manager.
- **Auto-assign ZettelID renaming folder notes**: Folder notes (notes with the same name as their parent folder) were being renamed by the auto-assign ZettelID feature, breaking the folder structure. Folder notes are now skipped. See [Event Naming](./features/management/zettelid-naming.md).

---

## 2.11.0 - 3/30/2026

> **TLDR:** Gantt view gets a full context menu and navigation toolbar. Filtering (search bar, expressions, presets) now works across all four views — not just Calendar. Prerequisite assignment uses click-to-select directly on the calendar/Gantt instead of a search modal. Also released the [complete Encyclopedia video](https://www.youtube.com/watch?v=HrcNKh6uFH8) covering every feature from A to Z.

### Added
- **Complete Encyclopedia video**: Released the [definitive video guide](https://www.youtube.com/watch?v=HrcNKh6uFH8) covering every feature from A to Z — views, event management, recurring events, time tracking, categories, color rules, batch operations, filtering, integrations, AI, the programmatic API, and every setting explained.

- **Gantt context menu**: Right-click any bar in the Gantt view to access a fully customizable context menu with enlarge, edit, open file, mark as done, skip, assign prerequisites, assign categories, duplicate, and delete actions. Right-click any dependency arrow to remove that prerequisite relationship. See [Gantt View](./features/views/gantt.md).

- **Gantt navigation toolbar**: The Gantt view now has a full navigation toolbar with month/week forward and back buttons, a Today button, and a Create button for creating events directly from the Gantt view. See [Gantt View](./features/views/gantt.md).

### Improved
- **Unified filtering across all views**: Search bar, expression filter, and filter presets are now available in the Timeline, Heatmap, and Gantt views — not just the Calendar view. All four views share the same filtering behavior. See [Rules & Filters](./features/organization/filtering.md).
- **Prerequisite assignment via click-to-select**: Right-clicking an event and selecting "Assign prerequisites" now enters a selection mode where you click an event directly on the Calendar or Gantt view to assign it as a prerequisite, instead of searching through a modal. The modal-based assignment remains available from the event edit form. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md).
- **Missing property settings exposed**: The recurring instance date, CalDAV, and ICS subscription properties are now configurable in Settings → Properties, matching all other frontmatter properties. See [Properties](./configuration/properties.md).
- **Sticky banner when toggling prerequisite connections**: Toggling prerequisite connection arrows now shows a bottom sticky banner indicating connections are enabled, with a Cancel button and Escape key to dismiss. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md).

### Fixed
- **Prerequisite and status properties propagating to series and recurring instances**: Changing prerequisites or status on one event incorrectly propagated the change to name series, category series, and recurring instances. Both are per-event values and are now excluded from all propagation. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md).
- **Timeline events disappearing after scrolling**: Scrolling past events in the Timeline view and scrolling back caused them to vanish permanently. The lazy loader now correctly preserves previously loaded events across viewport changes. See [Timeline](./features/views/timeline.md).
- **Prerequisite tracker leaving dangling references**: Deleting a file that was listed as a prerequisite by other events left stale references — the dependency graph showed "depends on [deleted file]" and Gantt arrows pointed to nothing. Deleting a file now cleans up all references to it across the graph. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md).
- **Bases Calendar View blank on first load**: The Bases Calendar View could appear blank when switching to it for the first time or switching back before data had loaded. The view now reliably renders as soon as Obsidian delivers query data. See [Bases Calendar View](./features/views/bases-calendar-view.md).
- **Auto-complete marking stopwatch-tracked events as done**: Events with an active stopwatch running via a minimized modal were incorrectly marked as done by the periodic auto-complete engine once their end time passed. The engine now skips events being tracked by the minimized modal manager. See [Time Tracker](./features/management/time-tracker.md).

---

## 2.10.0 - 3/25/2026

### Improved

- **Bases Calendar View performance**: The Bases Calendar View now only renders events within the visible date range instead of processing all query results at once. Switching to the calendar view and navigating between periods is significantly faster for large datasets. See [Bases Calendar View](./features/views/bases-calendar-view.md).
- **Heatmap cell keyboard navigation**: Click any heatmap cell to select it, then use arrow keys to move between cells. Navigation wraps across columns when reaching grid edges. Click the same cell again to deselect. See [Heatmap](./features/views/heatmap.md).
- **Integration event deletion progress**: Deleting a CalDAV account or ICS subscription with synced events now shows a progress modal with a progress bar, per-file status updates, and a completion summary. See [Integrations](./features/advanced/integrations.md).
- **Sync notification clarity**: Sync notifications now show "Sync complete — Account: 3 created, 1 updated" instead of the ambiguous "Account: 3 created" format. See [Integrations](./features/advanced/integrations.md).
- **CalDAV edit modal shows calendar names**: The calendar selector in the CalDAV edit modal now shows human-readable calendar names instead of raw URLs. See [Integrations](./features/advanced/integrations.md).
- **Locale setting rendered as dropdown**: The locale setting now displays as a dropdown selector instead of a free-text field, making it easier to pick from supported languages. See [Calendar UI](./configuration/calendar-ui.md).
- **Category rename/delete progress modal**: Renaming or deleting a category now shows a progress modal with a progress bar instead of just disabling the button. See [Categories](./features/organization/categories.md).
- **Gantt bar label wrapping**: Long event titles in the Gantt view now word-wrap inside the bar instead of overflowing to the right, keeping the layout compact. See [Gantt View](./features/views/gantt.md).

### Fixed
- **Sort Date propagating from source recurring event to all instances**: Sort Date is now excluded from frontmatter propagation and computed individually per instance. See [Recurring Events](./features/events/recurring-dsl.md).
- **Page header actions cleanup**: Removed actions that don't work well as standalone buttons (batch operations, focused event actions, focus/filter commands, toggle untracked, timeline, heatmap). Added "Show Interval in Bases" to defaults. See [Page Header Actions](./features/calendar/calendar-view.md).
- **ICS export shifting event times by the local UTC offset**: Exported events were shifted by the user's timezone offset (e.g., 1 hour earlier in UTC+1)  and were interpreted as local time. See [Import & Export](./features/advanced/integrations.md).
- **Filter expressions rejecting events when referenced properties are missing**: Filter expressions like `_Archived !== true` or `Status !== 'Inbox'` incorrectly rejected events that didn't have the referenced property in their frontmatter. Missing properties now evaluate as `undefined` instead of failing, so `_Archived !== true` correctly passes for events without an `_Archived` property. See [Rules & Filters](./features/organization/filtering.md).
- **Highlight upcoming event not updating after changes**: The upcoming event highlight stopped applying after dragging, resizing, or editing events — it only worked on initial load. The highlight now correctly reapplies whenever events are re-rendered. See [Calendar View](./features/calendar/calendar-view.md).
- **Changing "max events per day" breaking event rendering**: Changing the desktop or mobile max events per day setting applied the FullCalendar option but did not trigger a full event refresh, leaving the calendar in a stale state where new events stopped appearing. The setting change now forces a complete re-render. See [Calendar UI](./configuration/calendar-ui.md).
- **Batch frontmatter edit not applying new properties**: Adding a new frontmatter property via batch edit showed a success notice but did not actually write the property. See [Batch Operations](./features/management/batch-operations.md).
- **Timeline all-day events overlapping**: All-day and timed events in the timeline view were rendered as points with no width, causing them to overlap instead of stacking vertically. Events now render as compact 4-hour range blocks with proper start/end times. See [Timeline](./features/views/timeline.md).
- **Timeline event text color ignoring settings**: Timeline events always used the default text color regardless of background color contrast. They now use the same primary/alternative text color logic as the calendar view. See [Timeline](./features/views/timeline.md).

### Removed

- **Duplicate Recurring Instance command and Ignore Recurring property**: The "Duplicate recurring instance" context menu option and the `Ignore Recurring` frontmatter property have been removed. The feature was redundant — users can simply clone the event instead, which creates a standalone copy tracked by name. See [Recurring Events](./features/events/recurring-dsl.md).
- **"Generate past events" skipping today's instance**: When a recurring event had "Generate Past Events" enabled, instances were generated for past days and future days, but today's occurrence was skipped. Today's instance is now correctly included. See [Recurring Events](./features/events/recurring-dsl.md).
- **Preview button shown for virtual events**: The hover preview context menu option was visible on virtual events, which have no backing file to preview. It is now hidden for virtual events. See [Virtual Events](./features/events/virtual-events.md).
- **Max events per day off by one**: Setting "max events per day" to 3 showed only 2 events plus a "+2 more" link instead of 3 events plus "+1 more". The "+more" link was incorrectly counted as one of the event rows. See [Calendar View](./features/calendar/calendar-view.md).
- **Name series and category series propagation not detecting property changes**: Editing frontmatter through Obsidian's Properties view did not trigger propagation to name series or category series members. See [Event Groups](./features/events/event-groups.md).
- **Event groups settings scroll position lost on toggle**: Toggling a mutually exclusive setting (e.g., "Propagate frontmatter to name series") in the Event Groups settings tab caused the page to jump, losing the current scroll position. The scroll position is now preserved across re-renders. See [Event Groups](./features/events/event-groups.md).

---

## 2.9.0 - 3/23/2026

### Added

- **Multi-color event mode**: New "Color mode" dropdown in Settings → Rules → Event colors lets you apply up to four color rule matches per event, splitting the event width into equal segments. Options: Don't color events, Color events (default, single color), or 2/3/4 colors. See [Color Rules](./features/organization/color-rules.md).
- **Overflow color dots**: New "Show overflow color dots" toggle in Settings → Rules → Event colors. When enabled, displays color dots for matched color rules that exceed the color mode limit, so you can see all matching rules at a glance. See [Color Rules](./features/organization/color-rules.md).
- **Trigger current event stopwatch**: New hotkey command that converts the active note into a calendar event with start time set to now, starts the time tracker, and auto-minimizes — all in one action. See [Hotkeys — Trigger Current Event Stopwatch](./features/advanced/hotkeys.md#trigger-current-event-stopwatch).
- **Gantt event colors**: Gantt chart bars now use the same color rules as the calendar view. See [Gantt View](./features/views/gantt.md).

### Improved

- **Participants display**: Participants are now displayed individually with remove buttons instead of a plain comma-separated text field, matching how categories and prerequisites look. Supports both plain names and Obsidian `[[links]]`. See [Participants](./features/events/participants.md).
- **Substring matching now applies to category presets**: The "Substring matching" toggle (Settings → Categories) now also applies to category assignment presets — when enabled, preset event names match as substrings instead of requiring exact matches. See [Categories — Substring Matching](./features/organization/categories.md#substring-matching-for-categories-and-presets).
- **Heatmap day labels**: All seven day-of-week labels (Mon–Sun) now display on the heatmap's left axis, and label alignment has been adjusted to sit centered with their corresponding rows. See [Heatmap](./features/views/heatmap.md).
- **Heatmap first day of week**: Both yearly and monthly heatmap views now correctly respect the "First day of week" setting — previously the day labels and cell positions were offset by one when set to Monday. See [Heatmap](./features/views/heatmap.md).

### Fixed

- **Gantt "No prerequisite connections found" shown incorrectly**: The empty-state message was visible even when prerequisite events existed, due to a CSS specificity issue preventing the message from hiding. See [Gantt View](./features/views/gantt.md).
- **Gantt chart not filling the view height**: The chart only sized to its content instead of filling the available tab area. The Gantt container now fills the full view height. See [Gantt View](./features/views/gantt.md).
- **Gantt chart stacking every event on a separate row**: Independent prerequisite chains were rendered as a single waterfall, wasting vertical space. Events from unrelated chains that don't overlap in time now share rows, producing a compact layout. See [Gantt View](./features/views/gantt.md).
- **Gantt drag-to-pan navigation**: Left-click and drag anywhere on the Gantt chart canvas to pan horizontally and vertically. See [Gantt View](./features/views/gantt.md).
- **Color rules matching categories by substring instead of exact name**: Color rules using `.includes()` (e.g., `Category.includes('Work')`) would incorrectly match categories containing that text as a substring (e.g., "Remote Work Planning"). Category values are now normalized to arrays before evaluation, ensuring exact element matching. See [Color Rules](./features/organization/color-rules.md).
- **Edit modal using stale event data**: Editing an event could silently overwrite correct dates with outdated values if the file had been modified since the calendar last refreshed (e.g., after using "Fill end time from next event"). The edit modal now always reads the latest data from the file.
- **Minimized modal losing date fields on restore and stopwatch trigger**: When restoring a minimized modal or triggering a new stopwatch while one was already running, date/time values were not carried through correctly — the previous event's end time could be lost and the restored modal showed empty Start Date and End Date fields. All form state (dates, duration, "generate past events" checkbox) is now fully preserved across minimize/restore cycles and stopwatch transitions. See [Time Tracker](./features/management/time-tracker.md).
- **Keyboard navigation affecting calendar while on other tabs**: Arrow key navigation continued to move the calendar's date interval even when another tab (e.g., Daily Stats, Dual Daily) was active, causing the calendar to silently drift to an unintended date. Keyboard shortcuts are now disabled when the calendar tab is not visible.
- **Daily Stats and Dual Daily calendars not rendering on tab switch**: Switching to Daily + Stats or Dual Daily tabs sometimes showed empty calendars with no events. The calendars were initialized while their container was still hidden, causing incorrect dimension calculations. Calendars also now automatically resize when their container dimensions change (e.g., opening developer tools).

---

## 2.8.0 - 3/21/2026

### Added

- **Context menu customization**: Right-click any event and select "Manage menu items..." at the bottom of the context menu to fully customize it. Items are grouped by section (Navigation, Edit, Move, Danger, Recurring) — reorder within sections via drag-and-drop or arrow buttons, drag items between sections to reassign them, rename labels, change icons, pick custom colors, and show/hide individual actions. All changes persist across sessions. No more digging through settings — configuration lives right where you use it. Existing show/hide preferences from previous versions are automatically migrated. See [Configuration — Context Menu](./configuration/toolbar-and-menus.md#context-menu).

### Improved

- **Timeline performance**: The timeline now loads events on demand as you pan and zoom, fetching only the visible time range instead of the entire event history. Previously, opening the timeline loaded every event in your vault at once. This applies to both the Timeline tab and series/category timeline modals. See [Timeline](./features/views/timeline.md).
- **Gantt performance**: The Gantt tab now uses an incremental prerequisite tracker that updates in real time as events change, instead of rebuilding the entire dependency graph from scratch on every update. Prerequisite lookups are now instant regardless of vault size. See [Gantt View](./features/views/gantt.md).

### Fixed

- **Timezone conversion bugs**: Fixed a systemic UTC conversion issue that affected the entire plugin — most noticeably "Fill start time from previous event" and "Fill end time from next event" which could write incorrect times or clear values entirely. The same bug also affected event store queries, Gantt chart dates, AI context gathering, AI validation, batch selection, capacity indicators, statistics, timeline, and search. All datetime operations now use local time consistently.
- **AI Manipulation modifying unrelated events**: In Manipulation mode, the AI would modify existing events that weren't mentioned by the user in order to resolve pre-existing overlaps. The no-overlap constraint now only applies to newly created events in Manipulation mode; existing events are only modified when the user explicitly requests it. See [AI Chat — Validation](./features/advanced/ai-chat.md#validation--auto-correction).
- **Prerequisite connection arrows not updating on scroll**: Connection arrows were not reactive to scrolling or zoom changes — they stayed frozen in their initial positions. Arrows now update in real time as you scroll or change zoom levels, and render behind sticky headers (toolbar, day headers, all-day section) so they never obscure fixed UI elements. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md).

---

## 2.7.0 - 3/18/2026

### Added

- **Dashboard Tab** (Pro): A group tab with three subtabs — By Name, By Category, and Recurring — accessible via a dropdown chevron or hover on the tab button. Each subtab uses a resizable 2x2 grid layout: pie chart (top-left), summary stat cards with a Top 10 ranking bar chart (top-right), and a full-width sortable, searchable, paginated table with colored rows (bottom). Subtabs can be reordered, renamed, and hidden via the tab manager. Reactive updates keep the dashboard in sync as events change. See [Dashboard](./features/views/dashboard.md).
- **Group tabs (subtabs)**: Tabs can now contain nested subtabs, shown as a dropdown on the tab button. Click or hover the button to pick a subtab. Group tab children can be reordered, renamed, and hidden independently via the tab manager. See [Tabbed Views](./features/views/tabbed-views.md).
- **Header Actions**: Customizable shortcut buttons in the view header that give one-click access to any calendar command. 19 actions shown by default (event creation, search, statistics, category highlighting, undo/redo, AI chat, and more), with 55+ total actions available. Fully customizable — reorder, rename, change icons and colors, show/hide actions via the gear button. Includes a search bar for quick access to any action by name. State persists per calendar. See [Header Actions](./features/views/header-actions.md).
- **Bases Calendar View** (Pro): Render Prisma Calendar events directly inside any Obsidian Base as a fully interactive calendar. Events matching the Base query are displayed in month, week, or day view with the same styling and interactions as the main calendar — including batch selection, untracked events dropdown, context menus, hover previews, drag-and-drop rescheduling, and category/frontmatter batch editing. Configure which calendar to use, the view type, and an optional initial date from the Bases toolbar options. See [Bases Calendar View](./features/views/bases-calendar-view.md).
- **Prerequisite property**: New "Prerequisite" frontmatter property for declaring chronological dependencies between events. Assign prerequisites via a searchable modal (same pattern as category assignment) — available in the create/edit modal and the right-click context menu. Events are displayed with clean names, colored rows, date/time labels, and lazy-loaded pagination (20 per page). Stored as wiki-links in frontmatter. Configurable property name in Settings → Properties. See [Properties](./configuration/properties.md).
- **Tabbed views**: The calendar view now features a tab bar with five tabs — Calendar (original view), Timeline, Heatmap, Daily + Stats, and Dual Daily. Timeline and Heatmap are now persistent embedded views instead of modal overlays. Daily + Stats shows a daily calendar alongside synced statistics with pie chart. Dual Daily shows two independent daily calendars side-by-side. Toolbar buttons for Timeline and Heatmap now switch to the corresponding tab. Tab state (active tab, visibility, order) persists across sessions. Tabs can be reordered, renamed, and hidden via right-click or the settings gear. See [Tabbed Views](./features/views/tabbed-views.md).
- **Auto-assign category by substring match**: New "Auto-assign when name contains category" toggle in Settings → Categories → Auto-assign categories. When enabled, creating an event named "Youtube Analysis" will auto-assign the "Youtube" category — matching by substring instead of requiring an exact name match. See [Categories — Auto-Assignment](./features/organization/categories.md#1-auto-assignment-event-creation-and-editing).
- **Timeline date navigation**: The timeline view now has a date navigation bar at the top with year, month, and day inputs. Enter a date and press Enter or click Go to center the timeline on that date while keeping the current zoom level. A Today button jumps to the current date. See [Event Groups — Timeline View](./features/events/event-groups.md#timeline-view).
- **Heatmap View** (Pro): A GitHub-style contribution heatmap showing event density over time, available as a tab and from the Event Series Modal footer. The "Show all events heatmap" command navigates to the Heatmap tab. The heatmap is centered in the view for both yearly and monthly modes. Supports arrow-key navigation, a "Now" button to jump to the current period, category-colored gradients, click-to-inspect day details, and hover tooltips. See [Event Groups — Heatmap View](./features/events/event-groups.md#heatmap-view-pro).
- **Programmatic AI API** (Pro): All three AI modes — Query, Manipulate, and Plan — are now callable programmatically via `window.PrismaCalendar.aiQuery()` and the `obsidian://prisma-calendar?call=aiQuery` URL protocol. Send a natural-language message with a mode, and receive a structured JSON response containing the AI's answer (for queries) or parsed operations (for manipulation/planning). Operations can optionally be auto-executed by passing `execute: true`. Uses the same context gathering, validation, and retry logic as the AI Chat sidebar — including pattern detection, semantic validation, and automatic reprompting. Requires an open calendar view for context. See [Programmatic AI API](./features/advanced/programmatic-api/ai.md).
- **Periodic mark-past-as-done scan**: "Mark past events as done" now runs a background scan every 5 minutes in addition to startup, so events that end while Obsidian is open are marked promptly. The scan starts and stops automatically when the setting is toggled. See [Configuration — General](./configuration/general.md).
- **Capacity Tracking**: See at a glance how full your calendar is. A compact indicator in the page header shows today's used vs total hours (e.g., "⏱ 7h 30m / 11h (68%)") — hover to see remaining hours and inferred time boundaries. Capacity labels in the Daily + Stats tab and all statistics modals show used vs total, remaining time, and the inferred boundaries inline (e.g., `7:00–21:00`). Boundaries are inferred automatically from your earliest and latest events — no configuration needed. Enabled by default; toggle in Settings → Capacity Tracking. See [Capacity Tracking](./features/views/capacity-tracking.md).
- **Prerequisite Connection Arrows** (Pro): Toggle SVG arrows on the Calendar tab showing directed connections between prerequisite events. Arrows draw from the prerequisite event to the dependent event; dashed stub arrows appear at the calendar edge when a connected event is outside the current view. Toggled via the "Toggle prerequisite connection arrows" command (bindable hotkey) or the header action button. Arrows update automatically on date navigation and event changes. See [Prerequisite Connections](./features/advanced/prerequisite-connections.md).
- **Gantt Tab** (Pro): A new Gantt tab in the Prisma Calendar view renders all events as horizontal bars on a date timeline with native dependency arrows between prerequisite pairs. Independent navigation with Day/Week/Month/Year view modes. "Connected only" filter shows exclusively events participating in prerequisite relationships. Click any bar to open the event preview. See [Gantt View](./features/views/gantt.md).

### Improved

- **Global Search pagination**: The Global Search modal now renders events in pages of 50, with a "Load more" button for the remaining results. Previously all events were rendered at once, causing lag with large calendars.
- **Timeline performance**: The timeline view now opens zoomed in to a one-week window centered on today, so only nearby events are rendered initially. Previously it opened showing the entire date range (potentially years of data), rendering all events at once and causing significant lag with large calendars. The timeline tab also now fills the available height dynamically. Data updates now reuse the existing timeline instance instead of destroying and recreating it, and multiple rapid data changes are coalesced into a single refresh. See [Event Groups — Timeline View](./features/events/event-groups.md#timeline-view).
- **Global Search performance**: The Global Search modal now loads significantly faster. Event data is fetched once instead of twice on open, color computation is deferred to render time (only computed for visible items), date formatting uses cached formatters, and navigation to an event uses the cached data instead of re-querying the full event store.
- **Statistics pie chart category colors**: Pie charts in Daily + Stats, weekly, monthly, and all-time statistics now use the configured category colors when grouped by category, matching the behavior of the Dashboard tab. Previously, auto-generated colors were used regardless of grouping mode. See [Categories](./features/organization/categories.md).

### Fixed

- **Timeline toolbar button always visible**: The Timeline button in the calendar toolbar was always rendered regardless of toolbar button settings. It now correctly respects the toolbar configuration and is hidden when disabled.
- **Time tracker break input NaN**: Starting or continuing the stopwatch with an empty break field caused `NaN` to propagate into the break input, triggering a browser warning. The break field now defaults to `0` when empty. See [Time Tracker](./features/management/time-tracker.md).
- **Already Notified set when notifications disabled**: Creating or editing past/present events wrote `Already Notified: true` into frontmatter even when notifications were disabled. The property is now only set when notifications are enabled. See [Notifications](./features/management/notifications.md).
- **Zoom button text duplication on monthly view**: Switching to month view caused the zoom button to display garbled duplicated text (e.g. "Zoom: 30minZoom: 30min"). The button text is now always kept in sync regardless of the active view.
- **Physical recurring instance date stripped on save**: Editing a physical recurring instance via the edit modal and saving would strip the instance date from the filename (e.g., `Meeting 2025-02-03-00001125853328.md` → `Meeting-00001125853328.md`), triggering an unwanted rename. The instance date is now correctly preserved across all save paths. See [Recurring Events — Moving Physical Recurring Events](./features/events/recurring-dsl.md#moving-physical-recurring-events).

---

## 2.6.1 - 3/11/2026

### Fixed

- **Integrations tab incorrectly gated behind Pro**: The entire Integrations settings tab was blocked for free users, preventing access to holidays and ICS import/export — both of which are free features. Only CalDAV sync and ICS URL subscriptions are Pro features; the tab is now always accessible with Pro upgrade banners shown only for those two sections. See [Integrations](./features/advanced/integrations.md).

---

## 2.6.0 - 3/7/2026

### Added

- **Free vs Pro tiers**: Prisma Calendar now offers a Pro tier for power users. Free users get the full core experience — 4 views, up to 3 calendars, 2 event presets, recurring events, 50-action undo/redo, batch operations, time tracker, statistics, color rules, filtering, notifications, holidays, ICS import/export, and 30+ hotkeys. Pro unlocks AI chat, CalDAV & ICS URL sync, programmatic API, unlimited calendars & presets, custom category assignment presets, and priority support. Visit the [product page](https://matejvavroproductivity.com/tools/prisma-calendar/?utm_source=docs-site&utm_medium=content&utm_content=changelog-product-page) to start a 30-day free trial. See [Free vs Pro](./features/free-vs-pro.md).
- **License verification**: Enter your Pro license key in Settings → General → Obsidian Secrets → License key to activate advanced features. The license section shows your activation status, device count (e.g., 2/5), and offline expiry date. Licenses are cached locally for 7 days of offline use. A "Verify now" button lets you manually refresh your license status at any time. Device IDs are stored locally and never synced across devices. See [Free vs Pro](./features/free-vs-pro.md).

  **A note on feature gating:** Some features that were previously available for free — the programmatic API, CalDAV & ICS URL sync, auto-assign category presets — are now part of the Pro tier. Calendars are now limited to 3 and event presets to 2 in the free tier. I understand this is a big change, and I don't make it lightly. The free tier still gives you an enormous amount of functionality — 4 calendar views, recurring events with 9+ recurrence types, full undo/redo, 10+ batch operations, time tracker, statistics, color rules, advanced filtering, notifications, holidays, title autocomplete, ICS import/export, and 30+ hotkeys — far more than what most calendar plugins offer. Gating the advanced features is what allows me to sustain full-time development of this plugin: maintaining it, fixing bugs, shipping new features, and providing support. If you prefer the previous model, you can stay on the last version before this release and stop updating — but this is the direction of the project going forward. Purchasing the Pro license directly supports development and gets you priority support alongside the advanced capabilities.
- **Title autocomplete**: Inline type-ahead suggestions when typing event titles in the create/edit modal. Suggestions are drawn from categories, event presets, and frequently used event names — prioritized in that order. Press Tab to accept ghost text or use arrow keys to browse the dropdown. Configurable via Settings > General > Parsing > Title autocomplete (enabled by default). See [Title Autocomplete](./features/events/title-autocomplete.md).
- **Time propagation for recurring instances**: Changing the start or end time of a source recurring event now automatically propagates the new time to all future physical instances that still have the original time. Instances where the time was manually changed are left untouched. Always runs automatically regardless of frontmatter propagation settings. See [Recurring Events — Time Propagation](./features/events/recurring-dsl.md#time-propagation).

- **Locale setting**: Choose a display language for calendar headings, day names, month names, toolbar labels, event date suffixes, and statistics date ranges. Supports ~20 languages including French, German, Spanish, Japanese, and more. Defaults to English. See [General Settings](./configuration/general.md#calendar-directory).
- **Custom recurring intervals**: Define arbitrary recurrence patterns beyond the 9 built-in presets — every 5 days, every 3 weeks, every 4 months, etc. Select "Custom interval..." in the recurrence dropdown or use the `FREQ;INTERVAL=N` format directly in frontmatter (e.g., `DAILY;INTERVAL=5`). ICS imports now map all recurrence rules to the custom interval format. See [Recurring Events — Custom Intervals](./features/events/recurring-dsl.md#custom-intervals).
- **Programmatic API** (Pro): Full scripting API on `window.PrismaCalendar` for automating calendar workflows from Templater, Dataview, QuickAdd, or external plugins. Covers the complete event lifecycle — create, edit, delete, clone, move events; mark done/undone and toggle skip; batch operations (mark done, mark undone, delete, toggle skip) that execute as a single undoable command; query events by date range, file path, or category; read calendar metadata and statistics with time breakdowns by name or category; read and update settings programmatically; and navigate to any date and view. All write operations support full undo/redo. Also accessible via `obsidian://prisma-calendar?call=actionName&param=value` URLs for cross-app automation, browser bookmarks, and iOS Shortcuts. See [Programmatic API](./features/advanced/programmatic-api/overview.md).
- **AI Chat** (Pro): A built-in AI chat panel in the right sidebar with three modes — **Query** (ask data-driven questions about your calendar), **Manipulate** (describe changes in natural language and preview structured create/edit/delete operations before executing), and **Plan** (describe how you want to allocate your time and the AI fills your calendar with non-overlapping events, learning your patterns from previous intervals). Supports Anthropic (Claude) and OpenAI (GPT) models with configurable API keys, model selection, and custom system prompts. Calendar context (events and statistics from your active view) is automatically included, and the AI receives your full category list and presets for accurate naming. Conversations persist across panel closes and restarts with a searchable thread list. AI responses are validated with strict schema and semantic checks — detecting overlaps, missing days, gaps, and boundary violations — with automatic reprompting (up to 2 retries). Planning validation toggles for gap detection and day coverage are configurable in Settings > AI > Planning. See [AI Chat](./features/advanced/ai-chat.md).
- **Day cell coloring**: New dropdown in Visual Appearance with three modes — "Off" (default, no change), "Uniform" (single gradient color on all day cells), or "Month boundary" (alternating even/odd month colors to distinguish month transitions). Color pickers appear based on the selected mode. Changes apply immediately. See [Calendar View](./features/calendar/calendar-view.md#day-cell-coloring).
- **Optional integration event color**: CalDAV and ICS subscription event colors can now be cleared, allowing synced events to use your [color rules](./features/organization/color-rules.md) instead of a forced integration color. See [Integrations](./features/advanced/integrations.md).

### Removed

- **Fuzzy event name typo detection**: The "Detect event name typos" setting and "Did you mean?" modal have been removed. Title autocomplete now serves as the primary mechanism for consistent event naming, making fuzzy matching redundant. The `fuzzyset.js` dependency has been removed. See [Title Autocomplete](./features/events/title-autocomplete.md).

### Changed

- **Time tracker initial end time**: Starting the stopwatch now sets the end time to start + 5 minutes (matching the periodic sync interval) instead of using the configured default duration, since the end time is continuously updated while tracking. See [Time Tracker](./features/management/time-tracker.md).
- **`createUntrackedEvent` API signature**: Now takes a single object `{ title, calendarId? }` instead of two arguments `(title, options?)`, consistent with all other API methods. See [Programmatic API](./features/advanced/programmatic-api/overview.md).

### Fixed

- **Time tracker scheduler not cleaned up**: The background scheduler that periodically saves the end date every 5 minutes while an event is minimized was not stopped when the plugin unloaded or when calendar bundles were refreshed. This caused the interval to keep running with stale references, writing to files even after the modal was closed or the calendar was destroyed. See [Time Tracker](./features/management/time-tracker.md).
- **All-day event rendered twice after drag-to-edge navigation**: Dragging an all-day event to the calendar edge to navigate to a new interval, then dropping it, caused the event to appear twice visually. See [Calendar View](./features/calendar/calendar-view.md).
- **Sticky header detached after resize or navigation**: The toolbar and all-day section could lose their sticky positioning after resizing the panel or navigating between dates, causing them to scroll away with the content. See [Calendar View](./features/calendar/calendar-view.md).
- **Custom icon, location, and participants not propagated to physical recurring events**: The custom icon, location, and participants properties were excluded when creating physical recurring instances from a source event. Physical instances now inherit these properties from the source event. The custom icon also takes priority over the recurring marker as intended. See [Event Icons](./features/events/event-icons.md).
- **New calendar with empty folder indexed entire vault**: Creating a new calendar without setting a folder caused the indexer to treat every note in the vault as belonging to that calendar, assigning calendar titles and processing all files. An empty folder now correctly means "no events" until a specific folder is configured. See [Multiple Calendars](./features/calendar/multiple-calendars.md).

---

## 2.5.1 - 2/21/2026

### Fixed

- **Event title not saving in edit modal**: Changing the title of an existing event in the edit modal had no effect — the title remained unchanged after saving in certain scenarios.
- **Time tracker writing end date in wrong format**: The time tracker's periodic end-time sync wrote dates in a truncated format (e.g., `2026-02-21T14:35` instead of `2026-02-21T14:35:00.000Z`), which could cause the end date to not display when reopening the edit modal.

---

## 2.5.0 - 2/19/2026

### Added

- **File operation concurrency limit**: New slider in Configuration > Performance to control the maximum number of files modified in parallel during batch operations (recurring event propagation, name/category series propagation, and file deletions). Lower values reduce the risk of Obsidian freezing on large vaults with many recurring instances. Default: 10, range: 1–50. See [Configuration — Performance](./configuration/toolbar-and-menus#performance).

### Improved

- **Full undo/redo for all global commands**: All global event operations (both manual commands and API methods — `convertFileToEvent`, `addZettelIdToActiveNote`, `openEditActiveNoteModal`) now go through the command system, making them fully undoable and redoable. See [Programmatic API](./features/advanced/programmatic-api/overview.md).
- **Edit current note as event — single undoable operation**: The "Edit current note as event" command no longer adds a ZettelID before opening the modal. Instead, the ZettelID is added together with the edit on save, so both changes are a single undo entry — one Ctrl+Z reverts the edit and the ZettelID addition at once. See [Programmatic API](./features/advanced/programmatic-api/overview.md).
- **Global undo/redo commands**: Undo and Redo are no longer limited to when the calendar view is focused — they now work from anywhere via the command palette, resolving the last used calendar automatically. See [Hotkeys](./features/advanced/hotkeys.md).

### Fixed

- **Duplicate events on plugin hot-reload**: In-flight CalDAV/ICS sync operations from a previous plugin instance could continue running after unload, creating duplicate events alongside the new instance's sync. Sync services now abort all pending file operations immediately on destroy, preventing duplicates at the source rather than relying on reactive self-healing.
- **Imported recurring events disabled by default**: Events imported via CalDAV, ICS subscriptions, or manual ICS import that contain RRULE data (e.g., recurring habits from Reclaim.ai) are now imported with generation disabled (`Skip: true`). Integration sources already provide individual occurrences, so auto-generating instances from the RRULE would create duplicates. The RRULE metadata is preserved — set Skip to `false` to enable generation if needed. See [Integrations — Recurring Event Support](./features/advanced/integrations.md#recurring-event-support).
- **Deleting CalDAV/ICS subscriptions crashes Obsidian**: Deleting an integration account or subscription with many synced events could freeze or crash Obsidian. File deletions are now batched with main-thread yields between batches. Additionally, any recurring instances generated from imported events are now cleaned up when deleting the subscription or account. See [Integrations](./features/advanced/integrations.md).

---

## 2.4.0 - 2/18/2026

### Improved

- **Faster view switching and month navigation**: Switching between monthly and weekly views (and navigating months) is now significantly faster on larger vaults. When most rendered events change at once (e.g., month→week), the calendar now performs a single bulk reload instead of hundreds of individual event removals, eliminating the lag spike during view transitions.
- **Faster event rendering and past-event styling**: Past-event classification no longer allocates Date objects per event — timestamps are cached once per navigation cycle, reducing GC pressure on large calendars.
- **Faster incremental refreshes**: Frontmatter hashing is now cached per object reference across refreshes, and color dot indicators skip DOM rebuilds when nothing changed.

---

## 2.3.0 - 2/18/2026

### Added

- **Detailed documentation with videos**: Added comprehensive video walkthroughs for every major feature, embedded directly into the documentation pages. Browse the full [documentation site](https://prisma-calendar.matejvavroproductivity.com/?utm_campaign=prisma_calendar&utm_source=docs&utm_medium=changelog&utm_content=docs_home) or visit the [Gallery](https://prisma-calendar.matejvavroproductivity.com/gallery?utm_campaign=prisma_calendar&utm_source=docs&utm_medium=changelog&utm_content=gallery) for a visual overview of all features.
- **Templater support for recurring event instances**: Recurring event instances now use your configured Templater template when one is set. The template renders first, and any body content from the source recurring event is appended after the template body. Falls back gracefully if Templater is unavailable. See [Templater Integration — Recurring Event Instances](./features/advanced/templater.md#recurring-event-instances).

### Fixed

- **API datetime timezone normalization**: The programmatic API (`createEvent`, `convertFileToEvent`) now automatically normalizes datetime strings to the expected `.000Z` suffix format. Passing `"2025-02-18T09:00:00"` or `"2025-02-18T09:00"` is now equivalent to `"2025-02-18T09:00:00.000Z"` — the suffix is appended automatically when missing, preventing timezone interpretation conflicts. See [Programmatic API](./features/advanced/programmatic-api/overview.md).
- **Undo frontmatter changes preserves property order**: Undoing batch frontmatter deletions now restores properties to their original position in the YAML frontmatter instead of appending them at the end. See [Batch Operations](./features/management/batch-operations.md#batch-frontmatter-management).

### Improved

- **Batch frontmatter modal redesign**: The batch frontmatter modal now shows all unique properties across selected events (union) instead of only properties common to all. Existing properties are visually distinguished with an accent border. The delete checkbox has been replaced with a toggle-based X button — clicking X on an existing property marks it for deletion (strikethrough), clicking again restores it. New properties are removed immediately on X. Non-core properties like location, participants, and icon are now visible. See [Batch Operations](./features/management/batch-operations.md#batch-frontmatter-management).

---

## 2.2.0 - 2/17/2026

### Added

- **Create untracked event from dropdown**: A "+ Create untracked event" button is now shown at the top of the untracked events dropdown. Clicking it opens the same modal as the "Create new untracked event" command. See [Untracked Events](./features/events/untracked-events.md#create-from-dropdown).

### Fixed

- **Templater template properties overwritten on event creation**: When creating an event with a Templater template configured, the plugin's own frontmatter properties could be dropped or overwritten by a race condition between Prisma, Templater's folder-template handler, and the metadata indexer. The Templater integration now renders templates in memory and writes the final merged content in a single vault operation, fully eliminating the race. Prisma Calendar now uses **exclusively** the template path configured in its own settings — Templater's folder-template assignment for the same directory is bypassed for Prisma-created events. Notes created manually in the same folder still follow Templater's normal folder-template rules. See [Templater Integration](./features/advanced/templater.md).

- **Self-healing for duplicate events**: The indexer now automatically detects and trashes duplicate recurring event instances and duplicate integration events (ICS/CalDAV) caused by race conditions during concurrent syncs. Duplicates are moved to trash as they are indexed, keeping the first-seen file. The recurring event manager also enforces uniqueness per `(rruleId, instanceDate)` — if a second file claims the same slot (from vault copies, sync conflicts, or race conditions), the newcomer is trashed immediately without being registered.

- **Date format corruption on drag-drop**: Fixed `shiftISO()` corrupting date-only values (e.g. `2026-01-25`) into full timestamps (e.g. `2026-01-25T00:00:00.000Z`) when all-day events were drag-dropped or shifted. The function now preserves the original date-only format.

- **Physical instances not correctly renamed when source recurring event is renamed**: When renaming a recurring source event, physical instance files were not correctly renamed — the old event name would persist in their filenames (e.g. `Old Name 2026-01-15-…` instead of `New Name 2026-01-15-…`).

---

## 2.1.0 - 2/16/2026

### Added

- **Sorting normalization strategy**: A new sorting normalization system writes a consistent datetime to a dedicated `Sort Date` property, enabling external tools (Bases, Dataview) to sort all event types by a single field. Six modes are available: none (default), timed-only (start or end), all-day only, and all events (start or end). All-day events get `T00:00:00` appended for consistent cross-type sorting. See the [Configuration](./configuration/properties#sorting-normalization-for-external-tools) documentation.
- **Auto-assign Zettel ID**: New setting to automatically add a Zettel ID timestamp to filenames of events in the calendar directory that don't have one. Three modes: disabled (default), calendar events only (timed and all-day), or all events (including untracked). When active, files like `My Event.md` are renamed to `My Event-20260216120000.md` as they are indexed. See the [Configuration](./configuration/general) documentation.
- **Note preview in event tooltips**: Hovering over an event now shows the first three lines of the note's body content appended to the tooltip. The content is loaded lazily on first hover to avoid unnecessary file reads.
- **Event name typo detection**: When creating or editing an event, the plugin now uses fuzzy matching to detect likely typos in event names. If the entered name closely matches a known category, preset event name, or existing event series, a "Did you mean?" modal appears with up to 3 ranked suggestions. Navigate with arrow keys, accept with Enter, or dismiss with Escape. This feature can be toggled in **Settings → General → Parsing**. See the [Categories](./features/organization/categories.md#event-name-typo-detection) documentation.
- **Duplicate remaining week days**: New context menu option to duplicate an event to all remaining days of the current week (Monday through Sunday). Hidden by default — enable it in Settings → Configuration → Context Menu Items. See the [Batch Operations](./features/management/batch-operations.md#duplicate-remaining-week-days) documentation.

### Fixed

- **CalDAV sync rename format**: Fixed CalDAV sync to use the standard `Title-ZETTELID` filename format when renaming events, instead of the inconsistent `Title - ZETTELID` (space-dash-space) format. Existing files using the legacy format are still recognized and parsed correctly.
- **Recurring event duplicate detection**: Fixed a race condition where duplicate recurring event instances could be created when the in-memory map was updated between the initial check and file creation. The creation lock now re-checks the in-memory instance map before writing a new file.

### Changed

- **Date normalization now uses a dedicated Sort Date property**: Previously, date normalization wrote to the `Date` property, which conflicted with the all-day event date. Normalization now writes to a separate `Sort Date` property by default, and the default strategy is "None". We acknowledge this is a breaking change for users who relied on the old `Date`-based sorting — we apologize for the inconvenience. However, the old approach was fundamentally flawed (overwriting the all-day date property) and this dedicated sort property is the correct long-term solution for the plugin. If you previously relied on the `Date` property for sorting timed events in Bases or Dataview, enable the sorting normalization strategy (recommended: "All events — start datetime") and update your queries to sort by `Sort Date` instead. If events are not sorting correctly in Bases, make sure the `Sort Date` property is configured as a **Date & time** property type in Obsidian's property settings. See the [Configuration](./configuration/properties#sorting-normalization-for-external-tools) documentation and the [FAQ](./faq.md#events-are-not-sorting-correctly-by-sort-date-in-bases) for troubleshooting.

---

## 2.0.1 - 2/15/2026

### Fixed

- **Recurring events and ICS import**: Internal and integration metadata (CalDAV sync metadata, ICS subscription metadata) are no longer copied when creating recurring event instances from a source event or when importing events from ICS files. Previously, these properties could be propagated to generated instances, causing incorrect sync behavior and unnecessary duplication of integration metadata.
- **Recurring source ID replacement no longer duplicates series**: Changing a source event's `RRuleID` now migrates existing physical instances to the new ID instead of treating it as a separate series. This prevents duplicate recurring instance generation caused by old/new ID split state during live updates and startup indexing.
- **Recurring modal instance counts now match series statistics**: The main Events browser now counts recurring instances using the same resolved series events as the recurring details modal. This fixes inflated instance numbers and mismatched totals between the list card and the series statistics panel.

---

## 2.0.0 - 2/15/2026

### Added

- **Name series tracking toggle**: New "Enable name series tracking" setting under Configuration → Performance. Disabling it stops the name series tracker from indexing events by title, reducing memory usage in large vaults. The "By Name" tab in the Events modal is hidden when disabled.

### Changed

- **License changed from MIT to AGPL-3.0**: Starting with v2.0.0, Prisma Calendar is licensed under the [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html). Prisma Calendar remains fully open source. The AGPL-3.0 ensures all derivative works also remain open source, preventing closed-source commercial forks. Versions prior to v2.0.0 remain available under the MIT License.

- **Secure credential storage**: ICS subscription URLs and CalDAV passwords are now stored in Obsidian's [SecretStorage](https://docs.obsidian.md/Reference/TypeScript+API/SecretStorage) instead of plaintext in `data.json`. The Add/Edit modals for CalDAV accounts and ICS subscriptions use Obsidian's SecretComponent picker to select secrets. Existing subscriptions and accounts will need to be re-configured to use SecretStorage. See the updated [Integrations](./features/advanced/integrations) documentation.

- **ICS/CalDAV sync stability**: ICS subscription and CalDAV sync no longer rewrite event notes on every sync cycle when no actual event data has changed. The `DTSTAMP` field (which changes on every ICS export) is no longer used as a change indicator — only `LAST-MODIFIED` is considered. A content-based dirty check compares event frontmatter before writing, skipping no-op updates that previously caused unnecessary git changes and Obsidian sync noise. Events with the same UID are now deduplicated across subscriptions and CalDAV accounts — if one subscription already tracks an event, other subscriptions containing the same event will skip it instead of creating a duplicate note.

- **Performance improvements**: Live event processing is now significantly faster. Event color computation is cached and reused instead of recalculated on every render. Frontmatter property extraction results are cached to avoid repeated parsing. Skipped events are tracked in a dedicated index, eliminating full-list scans. Frontmatter change detection uses hashing to short-circuit unchanged files during resyncs. Frontmatter writes are serialized per file to prevent interleaving and redundant reprocessing. Startup may be slightly slower in large vaults — the plugin now waits for Obsidian's metadata cache to fully resolve before indexing, which provides stronger guarantees against duplicate events and stale data during sync. If startup feels unusually slow, please [report an issue](https://github.com/real1tyy/obsidian-prisma-calendar/issues).

---

## 1.33.0 - 2/14/2026

### Added

- **ICS RRULE Recurring Event Import**: Importing ICS files (manual import, ICS subscription sync, or CalDAV sync) now preserves recurring event rules. RRULE properties are parsed and mapped to Prisma's internal recurrence types — daily, bi-daily, weekly, bi-weekly, monthly, bi-monthly, quarterly, semi-annual, and yearly — with BYDAY weekday support for weekly/bi-weekly patterns. Imported recurring events automatically generate instances via the existing recurring event system. Unsupported RRULE patterns fall back to single-event import.

- **Bi-daily recurrence type**: A new "Bi-daily (every 2 days)" recurrence option is available when creating or editing recurring events. It also maps from `FREQ=DAILY;INTERVAL=2` during ICS import.

- **Event Icon Property**: Events can now have a custom icon (emoji or text) displayed on the calendar via a configurable frontmatter property (default: `Icon`). The icon takes highest precedence — it overrides CalDAV account icons, ICS subscription icons, and recurring event markers. Set it directly in frontmatter (e.g., `Icon: 🎉`) or use the new **Icon** field in the Create/Edit Event modal. Icons are also saved in event presets and restored from minimized modals. Configure the property name in Settings → Properties → "Icon property". See the [Event Icons](./features/events/event-icons) documentation for full details.

- **Global event creation commands**: `Create new event` and `Create new event with stopwatch` now work from anywhere in Obsidian (not only when a calendar view is focused). They use the last opened Prisma calendar, with fallback to the first enabled calendar.

- **Untracked event creation command**: New `Create new untracked event` command opens a minimal modal (name only) and creates a Prisma note with ZettelID while keeping `Start Date`, `End Date`, `Date`, and `All Day` empty.

- **Current note event tooling**: Two new commands for manual conversion workflows:
  - `Edit current note as event` opens Prisma's full edit modal for the active note (outside calendar view), ensuring ZettelID first.
  - `Add ZettelID to current note` quickly converts the active note into a Prisma-compatible event skeleton.

- **Programmatic API on `window.PrismaCalendar`**: Initial scripting API with event creation, untracked event creation, file-to-event conversion, modal controls, and ZettelID enforcement. Expanded significantly in v2.6.0. See [Programmatic API](./features/advanced/programmatic-api/overview.md).

- **Event text colors**: Two new settings in Calendar → Event text colors let you configure text colors for calendar events:
  - **Default event text color**: Used for events with dark backgrounds (default: white). This is the standard text color you see on most events.
  - **Alternative event text color**: Used automatically when an event's background is light or white (e.g., pastel colors, shades of white). Default: black. The calendar detects light backgrounds and switches to this color for better readability.

- **Settings Reorganization**: The settings panel now has 10 tabs (up from 7) for better organization. Three new tabs have been added:
  - **Event Groups**: Recurring event settings, propagation toggles (recurring, name series, category series), shared propagation settings, and event markers — all extracted from the Calendar tab.
  - **Configuration**: Desktop/mobile toolbar button toggles, batch selection button toggles, and context menu item toggles — extracted from the Calendar tab.
  - **Integrations**: ICS export/import, CalDAV settings, ICS URL subscriptions, and holiday settings — extracted from the General tab.

  The **General** tab now focuses on directory, parsing, stopwatch, statistics, and event presets. The **Calendar** tab now focuses purely on display options (views, density, overlap, time grid, etc.). Tab order: General, Properties, Calendar, Event Groups, Configuration, Notifications, Rules, Categories, Bases, Integrations.

- **All Events Timeline**: A new **Timeline** toolbar button and command ("Show all events timeline") that opens an interactive vis-timeline visualization of every event in your calendar. Unlike the Event Series timeline which shows events from a single series, this displays all events at once for a complete overview. Zoomable, pannable, with category colors, click-to-preview, and current time indicator. Toggle the button visibility in Settings → Configuration → Desktop/Mobile toolbar buttons.

- **Settings Search**: A search input to the right of the section tabs (General, Properties, Calendar, etc.) lets you instantly filter settings across all sections. Matching settings are shown with their section headings, while non-matching items are hidden. Supports debounced input (300ms), immediate filtering on Enter or blur, and preserves focus while filtering. Clear the search or click any tab to return to normal tabbed navigation.

- **Holiday calendar integration**: Display public holidays on your calendar with automatic detection based on country, state, and region. Support for multiple holiday types (public, bank, school, observance, optional), intelligent caching per year, customizable timezone, and works completely offline. Configure in Settings → Calendar Name → General (scroll to bottom). See the [Holidays](./features/calendar/holidays) documentation for full details.

- **Calendar Title Property**: Prisma Calendar now automatically assigns a **Calendar Title** property (default: `Calendar Title`) to event files. The property stores a wiki link with the ZettelID and recurring instance dates stripped from the filename (e.g., `[[Events/Meeting-20250106143022|Meeting]]`). This pre-computed clean title is used everywhere — calendar view, Bases views, modals, notifications, and context menus — eliminating the need for runtime stripping. The property is always kept in sync automatically. See the [Event Naming](./features/management/zettelid-naming#calendar-title-property) docs for details.

- **Events Browser**: The toolbar now features a permanent **"Events"** button that opens a unified modal with three tabs — **Recurring**, **By Category**, and **By Name** — each showing a count in its label. Browse all recurring event sources (with instance counts, type badges, and category/navigate/disable actions), all category-based groups, and all name-based groups from a single modal. Clicking any item opens the Event Series Modal for drill-down. The Recurring tab retains its type filter dropdown and disabled-events toggle. A shared search input filters items across all tabs, and a sort dropdown lets you order by count (descending by default) or name (ascending/descending). See the [Events Browser](./features/events/event-groups#events-browser) docs for details.

- **Series Frontmatter Propagation**: Frontmatter propagation now works for name-based series and category-based series, not just recurring events. When you change a custom property on one event, the change can automatically propagate to all other events sharing the same name or category value. Four new toggles are available in Settings: "Propagate frontmatter to name series", "Ask before propagating to name series", "Propagate frontmatter to category series", and "Ask before propagating to category series". The existing excluded properties and debounce delay settings now apply to all propagation types. Loop prevention ensures propagated changes don't cascade infinitely. See the [Event Series](./features/events/event-groups#frontmatter-propagation) and [Frontmatter Propagation](./configuration/event-groups#frontmatter-propagation) docs for details.

- **Event Groups**: A new system for tracking and managing groups of related events. Events are automatically grouped in three ways — by recurring event rules, by shared category, and by shared name (with ZettelID stripped). Right-click any event and select **"View event groups"** to open the Event Series Modal, which shows all related events across up to three tabs: **Recurring**, **By Category**, and **By Name**. Each tab provides completion statistics (past events, skipped count, completion percentage), filter toggles to hide past or skipped events, debounced search, smart sorting (ascending for future events, descending when showing all), and color-coded rows matching your calendar color rules. Events with multiple categories show a category chooser before drilling into a specific category's event list. See the new [Event Groups](./features/events/event-groups) documentation for full details.

- **Category Modal Arrow Key Navigation**: Navigate through category items in the assignment modal using Arrow Up/Down keys. Press Enter to toggle the highlighted category, or press Enter with no highlight to submit the form. The highlight wraps around and auto-scrolls into view.

- **ICS URL Subscriptions**: Subscribe to external calendars (Outlook, Google, etc.) via public ICS URLs for automatic, periodic syncing. Events are synced one-way into your calendar — new events are created, changed events are updated, and removed events are deleted locally. Configure sync interval, timezone, and auto-sync in Settings → Integrations → ICS URL Subscriptions. Use the "Sync ICS subscriptions" command for manual sync.

- **Periodic End Time Sync for Minimized Stopwatch**: While a stopwatch is running in a minimized modal, the event's end time is now automatically persisted to the file every 5 minutes. This keeps the end time in sync with reality and protects against data loss if the app crashes.

- **Custom Done/Undone Properties**: Two new settings in **Settings → Properties** that let you override what "mark as done" does for manual actions. Both use a simple `propertyName value` format (e.g., `archived true` / `archived false`). When **Custom done property** is configured, it replaces the default status property behavior for manual mark-as-done actions (context menu, event modal checkbox, batch operations). **Custom undone property** is applied when marking as undone — it requires the done property to be configured first. If the undone property is left empty, the done property key is removed instead. The custom done property is also used to evaluate whether an event is currently done (the context menu shows "Mark as undone" when the custom property matches). Auto-mark past events continues to use the standard status property. Values are auto-parsed (`true`/`false` → boolean, numbers → number, rest → string). Fully supports undo/redo. Both default to empty (disabled — standard status property is used).

- **Location and Participants properties with full ICS support**: Added first-class support for event location and participants with seamless ICS import/export. Location is stored as a single string, participants as an array of strings. Default property names are `Location` and `Participants` (configurable in Settings → Properties). These are now core event properties, not just custom frontmatter fields. The Create/Edit Event modal includes dedicated Location and Participants input fields, and presets can save location and participants for quick event creation. When exporting to ICS format, location maps to the standard `LOCATION` field and participants map to `ATTENDEE` fields with proper `mailto:` URIs and common name (CN) parameters. When importing from ICS files (Google Calendar, Outlook, Apple Calendar, etc.), `LOCATION` and `ATTENDEE` fields are automatically extracted and stored in your configured properties. This enables full round-trip compatibility with external calendar applications.

- **Bases View for Event Series**: The Event Series Modal now includes a "Bases" footer with three view type buttons — **Table**, **List**, and **Cards**. Click any button to open a Bases view filtered to show only events from the current series (recurring events by RRule ID, name-based series by Calendar Title, or category-based series by category value). The Bases footer is hidden in the category tab until you select a specific category. This provides a seamless way to view and edit event series in Bases' powerful table/card interfaces.

- **Enhanced Event Series Statistics**: The Event Series Modal now displays comprehensive statistics with two rows. The first row shows total events, past events, skipped count, and completion percentage. The second row shows time-based breakdowns (this year, this month, this week) and automatic frequency calculation. Frequency is calculated from past event history and displayed in the most appropriate unit (e.g., "3.2x/week" for multiple times per week, "1.5x/month" for roughly monthly events). Requires at least 2 past events to calculate frequency. All statistics are computed from the full unfiltered list regardless of filter settings.

- **Timeline View for Event Series**: Added a **Timeline** button to the Event Series Modal footer alongside Table, List, and Cards. Click Timeline to open an interactive timeline visualization powered by vis-timeline showing all events in the series as labeled points on a time axis. The title clearly shows the context (e.g., "Timeline for Recurring - Gym", "Timeline for Category - Health"). Features include: zoomable and pannable timeline (zoom with mouse wheel, pan by dragging), event type distinction (timed events show a square dot, all-day events show a hollow circle dot with dashed border), events displayed with their clean titles, category-based coloring matching your color rules, hover tooltips showing the same detailed information as the calendar view (time range with duration for timed events, date for all-day events, plus configured display properties differentiated between timed and all-day), skipped event indicators (faded with strikethrough), click any event to open the preview modal. Perfect for visualizing event patterns and distributions over time.

- **Category-Colored Rows in All Event List Modals**: The Filtered Events, Skipped Events, Global Event Search, and Selected Events modals now color each row with a tinted background and left border based on the event's category, matching the category coloring used in the Events Browser.

- **Calendar Sync Icons**: Both CalDAV and ICS URL subscriptions now support optional calendar icons. Set an icon (emoji or Unicode character) for each account/subscription in the configuration modal, and it will appear in the top-right corner of all synced events from that calendar. This makes it easy to visually identify which external calendar each event came from. Icons use the same marker system as recurring events and holidays.

- **ICS Subscription Integration Color**: ICS URL subscriptions now have their own "Integration event color" setting (matching CalDAV's existing setting). This color is applied to all events synced from ICS subscriptions and overrides color rules, just like CalDAV integration colors. Configure in Settings → Integrations → ICS URL Subscriptions.

### Changed

- **Untracked save behavior in event modal**: Saving with empty date/time inputs now explicitly keeps the event untracked by clearing Prisma date fields instead of forcing a timed event payload.

- **Event modal sticky footer**: Cancel, Save as preset, and Save buttons now stay visible at the bottom of the Create/Edit Event modal even when the form overflows and requires scrolling.

- **Toolbar button renamed**: The old "X recurring" toolbar button has been replaced with an always-visible **"Events"** button that opens the new unified Events Browser instead of the old recurring-only modal.

- **Incremental Calendar Rendering**: The calendar no longer destroys and recreates every DOM element on each update. Changes are now diffed against the previous state — only added, removed, or modified events touch the DOM. Editing a single event in a view with hundreds of events now updates just that one element instead of rebuilding all of them. Settings changes that don't affect event rendering (hour range, weekends, slot duration) no longer trigger any event refresh at all.

### Fixed

- **Sticky Toolbar + Sticky Headers Conflict**: When both "Sticky day headers" and "Sticky all-day events" are enabled, the top toolbar (including the Untracked Events dropdown) now stays visible while scrolling. Sticky day headers and the all-day section are now offset dynamically to sit below the toolbar instead of overlapping/pushing it away.

- **Zoom Level Text Duplication**: Fixed a race condition that caused the zoom level button text to duplicate (e.g., "Zoom: 30 minutes, 30 minutes") when changing viewports, intervals, or navigating the calendar.

- **Keyboard Navigation Focus on Leaf Switch**: Arrow key interval navigation (left/right) now works immediately when switching back to the calendar tab. Previously, you had to click the calendar to restore focus before keyboard navigation would respond.

- **Stopwatch Continue with Past End Date**: When using "continue" on the stopwatch, if the end date is in the past it is now automatically updated to the current time. Previously, the stale end date would remain unchanged.

- **Filter Expressions Not Applied Immediately**: Adding or changing JavaScript filter expressions in Settings → Rules now takes effect immediately without requiring a plugin restart. Previously, the event store cache retained stale entries because file modification times hadn't changed during the resync, causing the filter to be silently skipped until the next cold start.

- **Enter Key Not Working in Modals**: Pressing Enter to submit now works reliably in all modals (event modal, move-by modal, save preset modal, batch frontmatter modal) regardless of which element has focus. Previously, keyboard handlers were attached to the modal's content area, so clicking buttons or expanding sections like the stopwatch could move focus outside the handler's reach, causing Enter to stop responding. All modals now use Obsidian's modal-wide scope system instead.

- **ICS/CalDAV Sync Creating Duplicate Events on Startup**: External calendar sync (ICS subscriptions and CalDAV) no longer creates duplicate notes for the same remote event. Previously, a race condition allowed sync to start before the vault had been fully indexed — the sync state manager didn't yet know about existing events, so `findByUid()` returned null and created a new file instead of updating the existing one. Sync now waits for all async indexer event handlers to complete before proceeding.

- **Renaming Recurring Source Event Creates Duplicate Instances**: Renaming a recurring source event file no longer generates a duplicate set of instances. Previously, the rename was processed as a delete + create — the delete wiped all physical instance tracking, then the create saw zero instances and generated new ones from scratch, resulting in two complete series sharing the same RRule ID. The rename now preserves physical instance tracking and renames existing instance files instead.

---

## 1.32.0 - 2/8/2026

### Added

- **Auto-stop Stopwatch on New Event**: When using "Create new event with stopwatch" (`Ctrl+Shift+O`), any currently running stopwatch event is automatically stopped and saved before the new event is created. This allows you to chain event tracking without manually closing the previous event — just press the shortcut and a new tracking session begins instantly.

- **Trigger Stopwatch Context Menu Action**: Right-click any event and select "Trigger stopwatch" to instantly start time tracking on it. This one-click action sets the start time to now, starts the stopwatch, saves the event, and minimizes — all without opening the edit modal. If another stopwatch is already running, it is automatically stopped and saved first. All-day events are automatically converted to timed events. Shown by default in the context menu, but can be hidden via Settings → Context menu items.

- **Separate Mobile Toolbar Configuration**: You can now independently configure which toolbar buttons appear on mobile vs desktop. A new "Mobile toolbar buttons" section in Settings lets you hide buttons on mobile without affecting the desktop layout.

- **Go to Today Hotkey**: New `Go to today` command navigates the calendar to show today's date. Assign a hotkey via `Settings` → `Hotkeys` → search "Prisma Calendar: Go to today". The existing `Scroll to current time` command continues to scroll the viewport to the now-indicator within the current view.

- **Bases Settings Tab**: New dedicated settings tab for configuring Bases views. Access via Settings → Bases.

- **Bases View Type Setting**: Choose between cards, table, or list view for all Bases views throughout Prisma Calendar. Cards view (default) displays events as visual cards, table view as a sortable table with columns, and list view as a simple list. This setting applies to category events views and interval-based Bases views.

### Changed

- **Scroll-Preserving Zoom**: Changing zoom levels (via `Ctrl+Scroll` or the zoom menu) now keeps the same time centered in the viewport. Previously, zooming would reset the scroll position and lose your place in the day.

- **Collapsible Property Sections**: The "Display Properties" and "Other Properties" sections in the event modal are now collapsed by default to reduce visual clutter. Click the section header to expand/collapse. Clicking "Add property" auto-expands the section.

- **Even Time Split for Multi-Category Statistics**: Events with multiple categories now split their duration evenly across all assigned categories in statistics views. Previously, the full duration was counted for each category, inflating totals. For example, a 2-hour event with categories "Work, Learning" now contributes 1 hour to each category instead of 2 hours to each.

- **Mobile calendar toolbar**: The search and expression inputs (plus zoom and filter presets) are now collapsed by default on mobile to save space. Tap **Filters** to expand/collapse them.

---

## 1.31.0 - 1/27/2026

### Added

- **Clickable Recurring Events in List Modal**: Clicking on a recurring event in the "Show recurring events" modal now opens a detailed list of all physical instances for that specific recurring event. This allows you to quickly view and navigate to individual occurrences. Hold Ctrl/Cmd while clicking to open the source event file in a new tab instead.

- **Smart Instance Sorting**: The recurring event instances list now sorts intelligently based on the view mode. When showing past events, instances are sorted from newest to oldest (most recent first). When showing only future events, instances are sorted from oldest to newest (next occurrence first). This makes it easier to find the most relevant instances regardless of which time period you're viewing.

### Changed

- **Read-only Mode Storage**: Read-only mode is now stored in a separate `sync.json` file instead of the main settings. This allows you to prevent the read-only state from syncing across devices when using Git or other sync solutions. The setting remains accessible in Settings → General → "Read-only mode". To prevent syncing read-only mode state, add `.obsidian/plugins/prisma-calendar/sync.json` to your `.gitignore` file.

---

## 1.30.0 - 1/26/2026

### New Video

- [Prisma Calendar — Major Productivity Improvements Breakdown](https://www.youtube.com/watch?v=p4yGAGTyoyI)

**What's Covered**:
- Untracked events dropdown showing all events without dates
- Bidirectional drag & drop to track and untrack events visually
- Untracked event filtering using JavaScript expressions
- Customizable calendar toolbar with per-button control
- Drag-to-create events by clicking or dragging on the timeline
- Keyboard-first commands for fast event time editing
- Stopwatch improvements including resume and mid-session timers
- Visual markers distinguishing recurring event sources and instances
- Improved recurring events modal and frontmatter propagation
- Category assignment everywhere with full undo support
- Auto-category assignment based on event name
- Category statistics with totals, breakdowns, and percentages
- Statistics commands for today, this week, and this month
- Configurable desktop event limits with "+more" overflow
- Configurable all-day event height with scrollable content
- Sticky headers and all-day sections for easier scrolling
- Navigate-back command for fast context switching
- Clickable categories opening Bases views

### New Features

- **Read-only Mode**: New setting to prevent automatic file modifications. When enabled in Settings → General → "Read-only mode", the plugin will not automatically write to files, including marking events as notified, generating recurring event instances, or marking past events as done. Manual actions triggered by the user (like propagating frontmatter from context menu) will still work. This is useful for preventing sync conflicts or when you want full control over when files are modified.

- **Edit Source Event Context Menu Option**: New context menu option "Edit source event" for physical and virtual recurring event instances. When you right-click on a recurring event instance (either a physical file or virtual occurrence), you can now select "Edit source event" to open the edit modal with the source recurring event's data. This allows you to quickly modify the recurring event template without navigating to the source event first. Enabled by default, can be toggled in Settings → Calendar → Context menu items.

- **Show Duration in Event Title**: New setting to display event duration directly in the event title. When enabled in Settings → Calendar → "Show duration in event title", timed events will show their duration in parentheses after the event name (e.g., "Meeting (2h 30m)"). This makes it easy to see event durations at a glance without hovering over events. The duration is displayed in a compact format (e.g., 1h, 30m, 2h 15m) and only appears for timed events with both start and end times. Enabled by default.

- **Quick Category Removal in Event Modal**: Categories displayed in the event create/edit modal now include a small "×" button on the right side of each category tag. Click this button to instantly remove that category from the event without opening the category assignment modal. This provides a faster workflow for removing individual categories while still allowing full category management through the "Assign categories" button.

- **Assign Categories to Minimized Event**: New command "Assign categories to minimized event" allows you to quickly assign categories to a minimized event modal without restoring the full modal. When you have a minimized event, you can run this command to open the category assignment modal directly, make your changes, and continue working - perfect for fast category updates while keeping your event minimized. Access via command palette when a minimized modal is present.

- **Category Rename and Delete**: Users can now rename and delete categories directly from Settings → Categories using the new edit (pencil) and delete (trash) buttons next to each category. When you click rename, a modal prompts you to enter the new category name and shows how many events will be affected. When you click delete, a confirmation modal appears showing the number of events that will be modified. Both operations work automatically in the background, updating the category property in all affected event files and adjusting the associated color rules. This makes category management effortless - no need to manually edit individual event files or color rules.

  **Note:** After renaming or deleting categories, restart Obsidian for changes to fully propagate across all calendar views and settings.

- **Category Auto-Assignment in Edit Modal**: The event edit modal now applies category auto-assignment when you change the event title, matching the behavior of the create modal. When you modify an event's title and blur the title field, categories are automatically assigned based on configured rules (name matching and custom presets). This ensures consistent category assignment behavior across both create and edit workflows.

- **Stopwatch Auto-Fill End Time**: When you click "start" on the stopwatch, it now automatically fills both the start time (current time) and the end time (start time + default duration from settings). This provides a complete time block immediately, which you can adjust as needed. The default duration is configured in Settings → General → "Default duration (minutes)".

- **Multiple Event Names in Category Assignment Presets**: Category assignment presets now support comma-separated event names in a single preset. Instead of creating separate presets for similar events, you can now define multiple event names that should receive the same categories. For example, a preset with event names "Coding, Work, Dev" will automatically assign the configured categories to events named "Coding", "Work", or "Dev". This makes category auto-assignment more flexible and reduces the number of presets needed. Configure in Settings → Categories → Auto-assign categories → Custom category assignment presets.

### Changed

- **Category Assignment Modal**: Selected categories now appear at the top of the list, followed by unselected categories sorted alphabetically. This makes it easier to see which categories are already assigned when working with multiple events.

- **Improved Category Settings UI**: Enhanced the visual design of category cards in Settings → Categories. Each category card now displays with a subtle background tint matching the category's configured color, making it easier to visually identify categories at a glance.

- **Improved Category Assignment Preset UI**: Completely redesigned the category assignment preset interface in Settings → Categories for better usability and visual appeal. Each preset now displays in a compact single-row layout with colorful category tags showing their configured colors, larger spacing for easier interaction, and improved buttons ("+" for adding categories, "×" for removing). The event name input supports word-break for long comma-separated names, and a visual arrow (→) shows the relationship between event names and categories. The layout naturally wraps to multiple rows when needed.

- **Improved Color Rules Settings UI**: Enhanced the color rule interface in Settings → Rules for a cleaner, more professional appearance. Color pickers now appear as standalone elements without bulky setting wrappers, using native HTML color inputs that blend seamlessly into the rule layout.

- **Improved Modal Button Styling**: Enhanced the visual design of modal action buttons across the plugin. Modal buttons (Cancel, Delete, etc.) are now centered horizontally for better visual balance, with consistent 8px spacing using flexbox. Delete confirmation modals for batch operations now have cleaner, more centered button layouts.

- **Stopwatch Continue Button**: The stopwatch "start (no fill)" button has been renamed to "continue" and now continues from the existing start time in the event rather than creating a new start time. When you click "continue", the timer calculates the elapsed time based on the event's start date and continues tracking from that point, making it perfect for resuming work on existing events. This provides accurate time tracking when you return to an event after a break.

### Bug Fixes

- **Virtual Event Context Menu**: Fixed virtual recurring events showing incorrect context menu options. Virtual events now properly display only relevant actions (Enlarge, Go to source, Edit source event, View recurring events, Enable/Disable recurring event) and hide file-based operations that don't apply to read-only virtual instances. This ensures a cleaner, more appropriate context menu for virtual events.

- **Category Assignment Preset Input State Preservation**: Fixed a bug where typing an event name in a category assignment preset would reset when adding or removing categories. The input field now preserves its value, focus state, and cursor position during category operations. This allows you to type event names and manage categories simultaneously without losing your input.

- **Event Name Reset Bug in Category Assignment**: Fixed a bug where the event name would be reset to an empty string when adding or removing categories from a preset. The current input value is now properly preserved when updating preset categories, ensuring that unsaved event names are not lost during category operations.

- **Daily Statistics in Day View**: Fixed daily statistics modal showing today's date instead of the selected day when opened from day view. Previously, opening daily statistics while viewing a specific day would incorrectly display statistics for today. Now it correctly shows statistics for the day being viewed. Weekly and monthly views retain the original behavior of showing today if within the visible interval.

- **Event Edit Modal ZettelID Preservation**: Fixed saving from a restored minimized event modal incorrectly renaming the event file with a new ZettelID. Previously, when you created an event with stopwatch tracking, saved it, then reopened the minimized modal and saved again, the file would be renamed with a new ZettelID. The edit modal now correctly preserves the ZettelID.

- **Duplicated Recurring Instances Visibility**: Fixed duplicated recurring event instances disappearing from the calendar. Previously, when duplicating a recurring instance, the original event would become invisible because the system only tracked one physical instance per date. Now the system correctly supports multiple physical instances sharing the same instance date, ensuring both the original and duplicated events remain visible on the calendar. This fix enables proper tracking of duplicated instances while maintaining correct virtual event generation (virtual events still start after the latest non-ignored physical instance).

---

## 1.29.1 - 1/14/2026

### Bug Fixes

- **Event Creation Race Condition**: Fixed events occasionally failing to appear on the calendar immediately after creation. The indexer now properly validates that required properties (start/date) have actual values before processing events, preventing race conditions where the metadata cache updates before property values are fully populated.

---

## 1.29.0 - 1/12/2026

### New Features

- **Category Statistics Display**: The categories settings page now displays comprehensive event statistics at the top showing total events, timed events count and percentage, and all-day events count and percentage. Each individual category also shows its detailed breakdown of total events, timed events, and all-day events with percentages. This provides instant insight into your event distribution patterns.

- **Event Markers for Recurring Events**: Visual indicators now appear in the top-right corner of recurring events to distinguish between source events and physical instances. Source recurring events (the original recurring event template) display a configurable marker (default: ⦿), while physical recurring instances (actual generated events) show a different marker (default: 🔄). Both markers and their visibility can be customized in Settings → Calendar → Recurring events → Event markers. This makes it instantly clear which events are source templates versus generated instances when viewing your calendar.

- **Enhanced Event Tooltips**: Event hover tooltips now display start/end times and duration for timed events, and date for all-day events. Wikilink properties are displayed cleanly showing only the alias or filename. Provides quick time and property information without opening the event.

- **Configurable All-Day Event Height**: Individual all-day events now have a configurable maximum height (default 75px, range 30-500px). Events that exceed this height become scrollable, allowing you to see all frontmatter properties while keeping the calendar compact. Configure via Settings → Calendar → User interface → "All-day event height".

- **Statistics for Now**: Added new statistics commands that use the current date/time instead of the calendar's visible interval. When viewing a past or future date in the calendar, these commands show statistics for today/this week/this month. Available commands: "Show daily statistics for now", "Show weekly statistics for now", and "Show monthly statistics for now". The original statistics commands use the currently visible calendar interval.

- **Recurring Events Modal Improvements**: Enhanced recurring events management with category support and visual improvements.
  - **Category Color Backgrounds**: Recurring events display their category color as a semi-transparent background across the entire row with a left border accent
  - **Category Assignment Command**: "Category" button uses the unified category assignment command for consistent behavior
  - **Clean Display**: Zettelkasten IDs are automatically stripped from event titles for better readability (handles both prefix and suffix formats)
  - **Removed File Paths**: Subtitle file paths removed as they're redundant with the title
  - Access via command palette: "Show recurring events"

- **Recurring Events List Modal Enhancement**: When viewing instances of a recurring event, the modal background displays a subtle gradient using the source event's category color

### Bug Fixes

- **Untracked Events Drag & Drop**: Fixed duplicate command execution when dragging calendar events to the untracked dropdown. Previously required 2 undo actions to revert, now correctly requires only 1 undo.

---

## 1.28.0 - 1/11/2026

### New Features

- **Desktop Event Limit**: Added setting to control how many events show per day on desktop before displaying a "+more" link. Configure "Desktop events per day" in Settings → Calendar → Visual Appearance (0 = unlimited, range: 0-10). Previously, only mobile had configurable event limits.

### Bug Fixes

- **Event Modal Updates**: Fixed crash when updating events after save operations. The modals now properly update internal event properties when files are renamed, preventing "Cannot set property extendedProps" errors during create/edit workflows.

- **Event Modal Rendering**: Fixed event modal inputs not rendering correctly on certain devices due to CSS conflicts with other plugins and themes. All form elements now use the `prisma-` prefix to prevent naming collisions. The modal has been restyled with improved layout, proper spacing.

---

## 1.27.0 - 1/11/2026

### New Features

- **What's New Modal**: When you update Prisma Calendar, a modal automatically appears showing all changes since your last version. The modal displays the changelog entries for versions between your previous and current version, making it easy to see what's new. The modal includes links to the full changelog, documentation, and support options.

- **Customizable Calendar Toolbar**: Configure which buttons appear in the calendar toolbar to optimize space usage in narrow sidebars. Choose from Previous/Next navigation, Today, Now, Create Event, Zoom Level, Filter Presets, Search Input, Expression Filter, and Untracked Events dropdown. All buttons are enabled by default. Access via Settings → Calendar → Toolbar buttons. **Note**: Reopen the calendar view for changes to take effect.

### Breaking Changes

- **Deprecated Setting Removed**: The "Show untracked events dropdown" toggle has been removed in favor of the unified toolbar buttons configuration. If you previously disabled the untracked events dropdown, you'll need to uncheck "Untracked Events" in the new toolbar buttons section.

---

## 1.26.0 - 1/9/2026

### New Features

- **Untracked Event Filtering**: Filter untracked events based on frontmatter properties using JavaScript expressions. Configure global filters in Settings → Rules & Filters → Untracked Event Filtering to control which untracked events appear in the dropdown. Works identically to regular event filtering but applies only to events without dates.

- **Untracked Events Dropdown**: New reactive dropdown showing events without date properties
  - Displays in calendar toolbar as "Untracked" button
  - Shows all events that don't have Start Date, End Date, or Date properties
  - Search functionality to filter untracked events
  - Display properties support (configurable in settings)
  - Color rules apply automatically
  - Double-click to open event file

- **Bidirectional Drag & Drop for Untracked Events**
  - **Dropdown → Calendar**: Drag untracked events from dropdown to calendar to assign dates
    - Drop on time slot = timed event with start/end times
    - Drop on all-day area = all-day event with date
  - **Calendar → Dropdown**: Drag calendar events to dropdown to remove dates and make them untracked
    - Drop on "Untracked" button (closed dropdown)
    - Drop anywhere in open dropdown area
    - Clears Start Date, End Date, Date, and All Day properties
  - Full undo/redo support for all drag operations
  - Smart dropdown behavior: temporarily hides after 1.5s of hovering while dragging to prevent blocking calendar
  - Stays open after dropping events for easier bulk operations

- **New Command**: "Toggle untracked events dropdown" (`show-untracked-events`)
  - Toggle dropdown visibility via command palette or hotkey
  - Configurable in Settings → Hotkeys
  - Quick access to untracked events without using mouse

- **Reactive Untracked Events System**
  - Dropdown automatically updates when files change
  - Instant refresh when events become tracked/untracked

### Improvements

- **Immediate Command Availability**: Commands now work immediately after switching to a calendar view. Previously, you had to click on the calendar before commands would respond. Now when you switch tabs or use ribbon icons or the specific command to open a calendar, all the other commands are instantly available without extra interaction.

- **Smart Minimized Modal Updates**: When tracking time with the stopwatch in a minimized modal, the modal now automatically updates if the underlying event file is modified from another window or source. This prevents data inconsistencies and ensures you're always working with the latest event information. If the event file is deleted while tracking, the minimized modal is automatically cleared with a notification.

---

## 1.25.0 - 1/8/2026

### New Features

- **Drag-to-Create Events**: You can now drag on the timeline to create events by defining the start and end time in one gesture. Click and drag on any empty time slot in week or day views, and the event creation modal opens with the selected time range pre-filled. Single clicks use your configured default duration, while dragging uses the exact range you selected. This matches the behavior of Google Calendar and Notion Calendar, making time-blocking workflows faster and more intuitive.

- **Fast Event Editing Commands**: Added five keyboard-friendly commands for rapid event time management. Hover over any event to focus it, then trigger commands via hotkeys:
  - **Edit last focused event**: Opens the edit modal for the last hovered event (for virtual events, opens the source event)
  - **Set start time to now**: Updates the focused event's start time to the current moment
  - **Set end time to now**: Updates the focused event's end time to the current moment
  - **Fill start time from previous event**: Sets start time to match the end time of the previous event (perfect for chaining tasks)
  - **Fill end time from next event**: Sets end time to match the start time of the next event

  These commands are ideal for logging actual execution times after completing tasks, eliminating the need to right-click and navigate menus. Assign hotkeys in Settings → Hotkeys.

  Additionally, the right-click context menu now includes "Fill start/end time from current time" options for quick time logging without leaving the calendar view.

- **Configurable Context Menu**: You can now customize which actions appear when right-clicking events. All 23 context menu items (enlarge, edit, duplicate, move, fill time, etc.) are enabled by default, but you can disable any items you don't use in Settings → Calendar → Context Menu. This declutters the right-click menu and keeps only the actions relevant to your workflow.

### Bug Fixes

- **Fixed Default Duration for Timeline Click-to-Create**: Fixed an issue where clicking on the timeline to create events always used a fixed 60-minute duration instead of respecting the configured default duration setting. Timeline-created events now correctly use your configured default duration (found in Settings → Event Defaults), matching the behavior of the "Create Event" button for consistent event creation across all methods.

- **Fixed Recurring Events Not Being Detected After Editing**: Fixed an issue where recurring events (especially non-weekly events like daily, monthly, or yearly) sometimes weren't being picked up by after editing. The system now properly detects and processes recurring events immediately after changes, ensuring all recurrence patterns are correctly identified and physical instances are generated as expected.

- **Fixed Recurring Event ID Overwriting**: Fixed an issue where the plugin could overwrite existing recurring event IDs due to stale metadata cache. The system now waits and rechecks the metadata cache before generating a new ID, preventing duplicate physical instances from being created when an ID already exists in the file.

- **Fixed Newly Created Future Events Notifications**: Fixed an issue where newly created events with future start/end times were being marked as already notified. The system now checks the event start date when creating or editing events. If the start date is in the past or within 1 minute of now, the event is automatically marked as already notified at submission time, preventing notification spam for actual or past events.

---

## 1.24.0 - 1/7/2026

### New Features

- **Auto-Category Assignment**: Categories can now be automatically assigned to new events based on the event name. When you finish typing the event title, the system checks for matches and replaces categories accordingly. Enable "Auto-assign when name matches category" to automatically assign categories when the event name matches a category name (case-insensitive, ignoring ZettelID and instance dates). Configure custom assignment presets to map specific event names to multiple categories (e.g., "Coding" → Software, Business). The behavior is intentional and predictable - you see exactly what gets assigned before saving the event.

---

## 1.23.0 - 1/6/2026

### New Features

- **Sticky Headers for Better Scrolling**: Added configurable sticky headers for weekly and daily views. Enable "Sticky day headers" to keep day/date headers visible at the top when scrolling through time slots. Enable "Sticky all-day events" to keep the all-day event section pinned below the headers. Both options work independently or together, making it easier to navigate long calendars without losing context of which day you're viewing.

- **"Now" Button for Timeline Navigation**: Added a "Now" button to the calendar toolbar that scrolls to the current time or day. In week and day views, it navigates to today and centers the view on the current time marker. In month view, it navigates to today and centers the current day in the viewport. Especially useful after scrolling or zooming to quickly return to the present moment. Also available as an Obsidian command "Scroll to current time". The now indicator line has also been made thicker (2.5px) for better visibility.

- **Date Property Normalization for Sorting**: Added setting to copy start or end datetime into the `Date` property for timed events, enabling external tools (Dataview, Bases, etc.) to sort all events chronologically by a single field. Solves the problem where mixed timed and all-day events can't be sorted together. Configure in Properties Settings.

- **Batch Frontmatter Management with Smart Prefilling**: Added comprehensive frontmatter editing in batch selection mode. The "Frontmatter" button opens a modal that automatically prefills properties common to all selected events, making bulk editing efficient and intuitive. Add new properties, update existing ones, or mark properties for deletion across multiple events at once. All operations are fully undoable.

- **Category Percentages**: Categories list now displays percentages alongside event counts (e.g., "91 events - 45.5%") to quickly see the distribution of events across categories.

- **Category Events Sorting**: Category events modal now sorts events by the configured date property from newest to oldest, making it easier to see recent events first.

- **Bases View Properties**: Added setting to configure additional frontmatter properties to display as columns in the category events bases view. Configure comma-separated properties in Properties Settings → Bases view properties.

- **Current Interval Bases View**: Added command to view events from the current calendar interval (day/week/month) in a Bases table format. Use "Show current interval in Bases" command to open a modal showing all events within the visible calendar range, with full Bases filtering and sorting capabilities.

- **Keyboard Navigation for Category Modals**: Category assignment and selection modals now support full keyboard navigation. Press Enter to select the first filtered category when searching, or press Enter again to submit the form with selected categories.

### Bug Fixes

- **Fixed Button Text Rendering**: Fixed an issue where event count buttons (filtered, skipped, recurring) would sometimes render their text twice on rerenders. Button text now updates correctly without duplication.

---

## 1.22.3 - 1/5/2026

### Performance Improvements

- **Optimized Category Color Changes**: Changing category colors (and also other settings changes) are now significantly more responsive and no longer causes UI lag. This prevents unnecessary vault-wide rescans when tweaking visual settings.

### Bug Fixes

- **Fixed Excluded Properties in Frontmatter Propagation**: Excluded properties from settings (`excludedRecurringPropagatedProps`) are now properly filtered out during frontmatter propagation to recurring event instances. Excluded props no longer appear in the propagation confirmation modal and are filtered before propagation, preventing unnecessary processing.

---

## 1.22.2 - 1/5/2026

### Bug Fixes

- **Fixed Obsidian Share Import Failure**: Fixed "Request failed. Unsupported URL" when importing shared files into Obsidian.

---

## 1.22.1 - 1/4/2026

### Bug Fixes

- **Fixed Event Synchronization Issues**: Resolved the event synchronization problem mentioned in 1.22.0. Events now consistently appear in the calendar immediately after creation, editing, or duplication. Creating events, duplicating events, and editing events now feels instant and responsive.

---

## 1.22.0 - 12/27/2025

### New Features

- **Navigate Back Command**: Added "Navigate back" command that allows you to quickly return to the previous calendar view. When you navigate to an event's date (e.g., from global search, clicking a date link, or opening an event from a modal), the calendar stores the previous view state. Use the command (or assign a hotkey) to jump back to where you were before. Perfect for quickly navigating between your current view and specific events without losing your place.

- **Quarterly and Semi-Annual Recurring Events**: Added `quarterly` (every 3 months) and `semi-annual` (every 6 months) options to recurring events. Perfect for quarterly reviews, semi-annual checkups, and other regular intervals. Configure with `RRule: quarterly` or `RRule: semi-annual` in frontmatter, or select from the recurring event modal dropdown.

- **Time Tracker Resume Button**: Added a "Resume" button to the time tracker (stopwatch) that appears after stopping the timer. This allows you to continue tracking time without resetting the start time or creating a new event. Perfect for resuming work after breaks or interruptions.
  - **How it works**: When you press "Stop", the timer stops and fills the end time. The "Resume" button appears alongside "Start new" and "Start new (no fill)" buttons.
  - **Resume behavior**: Pressing "Resume" continues the timer from where it left off without modifying the start time or end time fields. The total elapsed time and break time continue to accumulate accurately.
  - **Use case**: Ideal for tracking work sessions with interruptions - stop the timer when interrupted, then resume when you're ready to continue without losing your timing data.

### Bug Fixes

- **Fixed Calendar Indexer Race Condition**: Fixed an issue where newly created events wouldn't appear in the calendar until manual refresh. The calendar now immediately shows new events, even when Obsidian's metadata cache is still processing the file.

---

## 1.21.0 - 12/25/2025

### New Features

- **Mobile Default View Configuration**: Added a separate "Default mobile view" setting that allows you to configure which calendar view to use when opening the calendar on mobile devices (screen width ≤ 768px). The mobile default view is independent from the desktop default view, giving you full control over the mobile calendar experience. Configure it in Settings → Calendar → User Interface → "Default mobile view".

### Improvements

- **Robust Settings Migration**: Settings validation is now more forgiving and robust. When loading settings with extra fields or incorrect values, the system no longer fails or resets all settings. Instead, it gracefully handles invalid or outdated settings by replacing only the problematic fields with their default values while preserving all other valid settings. This makes the plugin more resilient to:
  - Settings from older plugin versions
  - Manually edited settings files with typos or invalid values
  - Settings corrupted by external tools or sync conflicts
  - Missing or partially migrated settings

---

## 1.20.2 - 12/24/2025

### Bug Fixes

- **Fixed ZettelID Preservation with Time Tracker**: Fixed a bug where ZettelIDs were lost when using the time tracker with minimized modals. When creating or editing events with the time tracker running, the system now correctly preserves ZettelIDs and synchronizes file paths. This prevents duplicate files and ensures the minimized modal can be restored with the correct file path, even after renaming events.

---

## 1.20.1 - 12/24/2025

### Improvements

- **Undoable Category Assignment**: Category assignment from the event context menu now uses the command system, making it fully undoable. Previously, category assignments were applied directly to frontmatter without undo support. Now all category assignments (both individual and batch) support undo/redo operations.

- **Hotkey-Configurable Batch Category Assignment**: Added a new command "Batch: Assign categories to selection" that allows you to assign categories to multiple selected events via keyboard shortcut. The command can be assigned a custom hotkey in Obsidian's settings for quick access during batch operations.

---

## 1.20.0 - 12/24/2025

### New Features

- **Category Assignment Everywhere**: Comprehensive category management across all event interactions:
  - **Event Context Menu**: Added "Assign Categories" button in the event tooltip/context menu (appears when you click on an event). Opens the category assignment modal with the event's current categories pre-selected.
  - **Event Modal (Create/Edit)**: Added "Assign Categories" button in the event creation and editing modal. Categories are displayed with their configured colors, and the button allows you to modify categories before saving the event.
  - **Batch Category Assignment**: Added "Categories" button in batch selection mode for assigning categories to multiple events at once.

  All category assignment interfaces feature:
  - **Multi-select with search**: Filter and select multiple categories simultaneously
  - **Pre-selected categories**: Current event categories are automatically checked
  - **Create new categories**: Type a non-existent category name and click "Create New" to add it on the fly with the default event color
  - **Color indicators**: Each category displays its configured color from Settings → Categories
  - **Override behavior**: Assigned categories completely replace existing categories (doesn't merge)
  - **Remove all categories**: Uncheck all categories and click "Remove Categories" to clear categories
  - **Full undo support**: Restores previous category state (batch operations only)
  - **Format support**: Works with both YAML array format (`Category: - Work - Meeting`) and single string format (`Category: Work`)

  See [Categories Documentation](/features/organization/categories) for complete usage instructions, including assignment, color management, and viewing events by category.

- **Time Tracker "Start Without Fill" Button**: Added an optional "Start without fill" button to the time tracker that allows you to begin time tracking without updating the event's start date field.
- **Create Event With Stopwatch Command**: Added a new command "Create new event with stopwatch" that opens the event creation modal with the time tracker automatically started, allowing you to immediately begin tracking time for a new event.
- **Clickable Categories with Bases View**: Categories are now clickable throughout the plugin, opening a Bases table view that shows all events with that category:
  - **Event Modal**: Click any category badge in the event creation/edit modal to view all events with that category
  - **Settings → Categories**: Click any category name in the categories settings page to view all events with that category
  - **Bases Integration**: The category view uses Obsidian Bases to display a sortable, filterable table with all events in that category
  - **Smart Column Layout**: Automatically displays relevant columns (file name, start/end dates, date, status) with optimized sizing
  - **Recent First**: Events are sorted by modification time (most recent first) for easy access to recently updated events
  - **Full Bases Features**: Complete access to Bases functionality including sorting, filtering, and direct note opening

  See [Categories Documentation](/features/organization/categories#viewing-events-by-category) for detailed usage instructions and screenshots.

### Improvements

- **Mobile Event Interaction**: Improved mobile event interaction with intuitive tap gestures. Single tap on any event now opens the context menu, making it easier to access event actions on mobile devices. Double tap opens the event note.
- **Settings Organization**: Reorganized settings for better clarity and usability:
  - General settings now have dedicated sections for Time tracker and Statistics
  - Notification property names moved to Properties tab for single source of truth
  - Notifications tab simplified to focus only on notification behavior and default times

### Bug Fixes

- **Minimized Modal State Synchronization**: Fixed an issue where creating a new event with active time tracking would save the minimized modal state as "create" mode instead of "edit" mode. When restoring the minimized modal, it would attempt to create a duplicate event instead of editing the existing one. The minimized modal manager now correctly updates to "edit" mode with the newly created file path after event creation, ensuring proper synchronization between the modal state and the actual event file.

---

## 1.19.0 - 12/22/2025

### New Features

- **Skip Event Checkbox in Event Modal**: Added a "Skip event" checkbox to the Create/Edit Event modal that allows you to mark events as skipped directly from the form. When checked, the event is hidden from the calendar using the configured skip property. The skip state is preserved in event presets, allowing you to create presets that include skipped events. The checkbox appears when the skip property is configured in Settings → Properties.

### Improvements

- **Better performance and more precise "Fill prev"/"Fill next"**: The "Fill prev" and "Fill next" time-filling features are now much faster and find the correct adjacent events anywhere in your calendar.

### Bug Fixes

- **Fixed Property Removal in Event Editing**: Fixed certain scenarios where removing properties from events didn't apply correctly. The `EditEventCommand` now properly detects and applies property deletions, ensuring that when you remove custom properties or other frontmatter fields from an event, they are correctly deleted from the file's frontmatter.

- **Prevented Prisma Internal Properties in Custom Properties**: Ensured that display properties and other frontmatter properties don't include any Prisma internal properties. Custom properties can no longer overwrite Prisma-managed properties (like status, category, break, skip, recurring event properties, etc.), preventing conflicts and ensuring data integrity. Prisma internal properties are automatically excluded from custom property management in the event modal.

---

## 1.18.2 - 12/22/2025

### Bug Fixes

- **Fixed Color Rule Evaluation Errors**: Fixed an issue where color rules using `.includes()` (like `Category.includes('Work')`) would fail with "Cannot read properties of undefined" errors when the referenced property was missing from event frontmatter. The system now automatically normalizes frontmatter before color evaluation, ensuring properties used with `.includes()` default to empty arrays when missing, preventing evaluation errors and eliminating console warnings.

---
## 1.18.1 - 12/22/2025

### Bug Fixes

- **Fixed Color Rules Not Applying Correctly**: Fixed an issue where color rules would sometimes fail to apply to events, causing them to display with incorrect or default colors. Color evaluation now works consistently across all calendar views.

---

## 1.18.0 - 12/22/2025

### New Features

- **Mark as Not Done in Batch Selection**: Added a new "Mark as Not Done" button in batch selection mode that allows you to mark multiple selected events as not done at once. This complements the existing "Mark as Done" functionality and uses the status property and not done value configured in Settings → Properties. The operation is fully undoable.

- **Highlight Events With Category**: Added a new command that opens a modal to select a category and temporarily highlights all events assigned to that category. The modal displays all available categories from your events in a dropdown, and events are highlighted for 10 seconds. This complements the existing "Highlight events without categories" command, making it easy to visually identify events by category across your calendar.

- **Configurable Default Statistics Grouping**: Added a new setting "Default statistics grouping" in Settings → Parsing that allows you to configure whether statistics modals start grouped by event name or by category. The default is "Event Name", but you can change it to "Category" if you prefer to see category-based statistics by default. You can still toggle between modes within each statistics modal using the "Group by" button.

- **Categories Settings**: Added a new "Categories" section in Settings that provides a convenient interface for managing category colors. The section displays all categories automatically detected from your events, shows the event count for each category, and allows you to configure colors for each category with a color picker. Behind the scenes, category colors are managed as color rules using expressions like `Category.includes('Work')`. The section also includes a pie chart visualization showing the distribution of events across categories with percentages. Categories are read-only (automatically detected from event usage) and sorted by event count. This makes it easy to visually organize and understand your category usage at a glance.

  📖 See [Color Rules Documentation](/features/organization/color-rules#category-color-management) and [Configuration Settings](/configuration/rules#categories-settings) for detailed information.

### Improvements

- **Optimized Default Batch Action Buttons**: To reduce toolbar clutter and keep the batch selection toolbar on a single row, the following buttons are now disabled by default: "Move By", "Open All", "Move Prev", and "Clone Prev". All batch action buttons remain fully configurable in Settings → Calendar → Batch Selection, so you can enable any combination of buttons to match your workflow. Enabling all buttons would cause the toolbar to span two rows, so we've optimized the defaults to show the most commonly used actions while keeping the interface compact. **Note:** All batch operations available via buttons can also be performed using Obsidian commands, which can be assigned custom hotkeys for even faster access. See the [Hotkeys documentation](/features/advanced/hotkeys) for details.

### Bug Fixes

- **Fixed Event Presets Not Preserving Date/Time Values**: Fixed an issue where applying an event preset would incorrectly override the start and end date/time values in the form. Event presets now correctly preserve your existing date/time values and only apply template settings (title, categories, recurring settings, etc.). This ensures that presets work as intended - as reusable templates that don't lock you into specific dates or times.

---

## 1.17.0 - 12/21/2025

### New Features

- **Enhanced Stopwatch with Mid Timers**: Improved time tracking with additional timer displays:
  - **Mid Session Timer**: Shows the current session time (time since last start/resume) when the stopwatch is running. Displays in `HH:MM:SS` format at the bottom of the stopwatch component.
  - **Mid Break Timer**: Shows the current break duration (time since break started) when the stopwatch is paused. Displays in `HH:MM:SS` format at the bottom of the stopwatch component.
  - **Unified Break Time Format**: Both "Total Break" and "Current Break" timers now display in `HH:MM:SS` format (previously "Total Break" used `MM:SS` format) for consistency.
  - **Improved Layout**: Mid timers are now displayed at the bottom of the stopwatch component, below the control buttons, with a visual separator for better organization.

- **Enhanced Frontmatter Propagation for Recurring Events**: Completely redesigned frontmatter propagation system with advanced diff detection, debouncing, and user control:
  - **Automatic Propagation Mode**: Automatically propagate frontmatter changes from source recurring events to all physical instances without confirmation. Enabled via Settings → Calendar → Recurring Events → "Propagate frontmatter to instances".
  - **Ask Before Propagating Mode**: Show a confirmation modal before propagating changes, allowing you to review all accumulated changes before applying them. Enabled via Settings → Calendar → Recurring Events → "Ask before propagating".
  - **Intelligent Diff Detection**: The system now detects three types of changes:
    - **Added**: New properties added to the source event
    - **Modified**: Existing properties changed in the source event
    - **Deleted**: Properties removed from the source event
  - **Accumulated Changes**: Multiple rapid changes within the debounce window are automatically accumulated and merged together, so you see all changes in a single propagation operation.
  - **Configurable Debounce Delay**: Control how long the system waits before propagating changes (Settings → Calendar → Recurring Events → "Propagation debounce delay"). Range: 100ms to 10,000ms (default: 3000ms). Lower values propagate faster but may trigger more operations; higher values accumulate more changes before propagating.
  - **Excluded Properties**: Specify additional frontmatter properties to exclude from propagation (Settings → Calendar → Recurring Events → "Excluded properties"). Enter a comma-separated list of property names. These properties, along with all Prisma-managed properties (time, date, RRule, etc.), will never be propagated to instances.
  - **Change Preview Modal**: When using "Ask before propagating" mode, a modal shows all accumulated changes (added, modified, deleted properties) with their old and new values, allowing you to review before confirming.

  📖 See [Recurring Events Documentation](/features/events/recurring-dsl#propagation-modes) and [Configuration Settings](/configuration/event-groups#frontmatter-propagation) for detailed information.

---

## 1.16.0 - 12/20/2025

### New Features

- **Mark as Undone**: Added the ability to mark completed events as "not done" through the context menu. When you right-click on an event that has already been marked as done, you'll now see a "Mark as undone" option instead of "Mark as done". The value used for marking events as undone can be customized in Settings → Properties → "Not done value" (defaults to "Not Done"). This feature works alongside the existing "Mark as done" functionality and is fully undoable.

- **Skip Notifications for Newly Created Events**: Added a new setting "Skip newly created events" (enabled by default) that automatically marks events as notified if they were created within the last minute. This prevents unwanted notifications when creating events via Create Event modal, Stopwatch, or other creation methods. The feature uses the ZettelID timestamp embedded in the filename to detect newly created events. Can be toggled in Settings → Notifications → General.

### Bug Fixes

- **Fixed Expression Filter with Missing Properties**: Fixed expression filters failing when events don't have properties referenced in the filter. Now handles missing properties intelligently: equality checks (`===`) return `false` when the property is missing, while inequality checks (`!==`) return `true`. For example, `Category === 'Reading'` now correctly filters out events without a `Category` property, and `Category !== 'Work'` correctly includes them.

---

## 1.15.1 - 12/20/2025

### Bug Fixes

- **Fixed Events Disappearing on Last Day of Week**: Fixed a timezone conversion bug where events after a certain time (e.g., 3 PM) on the last day of the week would disappear from weekly, daily, and list views. Events now display correctly on the last day of the week regardless of timezone.

---

## 1.15.0 - 12/20/2025

### New Features

- **Mark Events as Done**: Added support for manually marking events as done using the status property configured in settings. This feature is available in multiple places:
  - **Event Edit Modal**: A "Mark as done" checkbox allows you to mark events as done when editing them
  - **Event Context Menu**: Right-click on any event and select "Mark as done" to quickly mark it as complete
  - **Batch Operations**: Select multiple events in batch selection mode and use the "Mark Done" button to mark them all as done at once
  - **Undoable Command**: All mark as done operations are undoable through the standard undo/redo system
  - This complements the existing "Mark past events as done" setting which automatically marks past events as done on startup

- **Frontmatter Propagation for Recurring Events**: Changes to non-Prisma frontmatter properties in source recurring events now automatically propagate to all physical instances. When you update custom properties (like Category, Priority, Status, or any user-defined fields) in a recurring event source, all existing physical instances are updated immediately. Time-related and system-managed properties (Start, End, RRule, etc.) are never propagated to preserve instance-specific timing. This feature is enabled by default and can be toggled in Settings → Calendar → Recurring Events → "Propagate frontmatter to instances".

### Improvements

- **Customizable Batch Action Buttons**: Added a new setting in Settings → Calendar → Batch Selection to customize which action buttons appear in the batch selection mode toolbar. You can now enable or disable individual buttons (Select All, Clear, Duplicate, Move By, Mark as Done, Clone Next, Clone Prev, Move Next, Move Prev, Open All, Skip, Delete) to streamline your batch operations workflow. The Counter and Exit buttons are always shown. All buttons are enabled by default.
- **Sticky Calendar Header**: The calendar header (navigation buttons, filters, and view controls) now stays visible when scrolling down the calendar, making it easier to navigate and filter events without scrolling back to the top.
- **Configurable Drag Edge Scroll Delay**: Added a new setting "Drag edge scroll delay" in Settings → Calendar → User Interface to control the delay (in milliseconds) before the calendar scrolls when dragging events near the edge. The default is 600ms, and it can be adjusted from 50ms to 2000ms in 50ms increments. Lower values make the calendar scroll more quickly when dragging events to the edge, while higher values require holding the event at the edge longer before scrolling occurs.

### Bug Fixes

- **Fixed Batch Selection for Timed Events in Monthly View**: Timed events (dot events) in monthly view can now be properly selected in batch selection mode. The selection checkbox is now visible.

---

## 1.14.2 - 12/18/2025

### Bug Fixes

- **Fixed Stopwatch Break Time Accumulation**: The stopwatch in the event modal now correctly adds break time to any existing break value instead of overriding it. Previously, if an event had 10 minutes of break time and you took a 5-minute break using the stopwatch, it would override the value to 5 minutes instead of accumulating to 15 minutes.

---

## 1.14.1 - 12/16/2025

### Bug Fixes

- **Fixed Generate Past Events Logic**: Corrected the "Generate Past Events" feature to work as intended. The system now properly generates future instances from today (as normal) and additionally backfills all missing past instances from the source event date when the feature is enabled. Previously, it incorrectly shifted all generation to start from the past, which didn't match the expected behavior of maintaining both historical records and future planning.

---

## 1.14.0 - 12/16/2025

### New Features

- **Thicker Hour Lines**: Added a new setting "Thicker hour lines" in Settings → Calendar → User Interface to make full-hour lines (12:00, 13:00, 14:00, etc.) thicker in day and week views for better visual contrast and easier time identification. This setting is enabled by default and helps distinguish major time divisions from minor slot intervals.
- **ICS Import Progress Modal**: When importing ICS files, a progress modal now displays the import status in real-time, showing the number of events being processed and the current event being imported. This prevents users from accidentally triggering multiple imports and provides clear feedback on the import progress. The modal automatically closes when the import completes and shows a summary of imported, skipped, and failed events.
- **Create Event Command**: Added a new "Create new event" command that opens the event creation modal when a calendar view is focused. This command can be triggered via keyboard shortcuts, allowing quick event creation without clicking on the calendar. The event is created at the current time rounded to the nearest hour with the default duration from settings.
- **Generate Past Recurring Events**: Added a new frontmatter property "Generate Past Events" (configurable in Settings → Properties) that allows recurring events to generate instances from the source event's start date instead of from today. When enabled on a recurring event, physical instances are created starting from the source event date onwards, making it possible to track historical recurring events.

### Improvements

- **Recurring Event Type Display**: The "View Recurring Events" modal now displays the recurrence pattern (Daily, Weekly, Bi-weekly, Monthly, Bi-monthly, Yearly) at the top of the modal. For weekly and bi-weekly events, it also shows which days of the week the event occurs on (e.g., "Recurrence: Weekly • Days: Monday, Wednesday, Friday"), making it easier to understand the recurring event pattern at a glance.

---

## 1.13.0 - 12/12/2025

### New Video

- [The Most Advanced Calendar Plugin for Obsidian — Prisma Calendar Feature Showcase (Part 3)](https://www.youtube.com/watch?v=QuTyruv7uhU)

### New Features

- **Open File in New Window**: Added "Open file in new window" option to the event context menu (right-click). This opens the event file in a detached popout window, making it easier to edit complex properties like checkboxes and list properties directly in the markdown editor without leaving the calendar view.

### Bug Fixes

- **Fixed Double Timestamps on Manual Events**: Events created manually with Prisma's ZettelID format (`-YYYYMMDDHHmmss`) no longer get double-timestamped when cloned or moved. The calendar now detects existing Prisma ZettelIDs and preserves them instead of adding a new one, preventing filenames like `Meeting-20250106120000-20250112153045.md`.

---

## 1.12.0 - 12/10/2025

### Improvements

- **Separate Display Properties for All-Day Events**: Added a new setting "Display properties (all-day events)" in Settings → Properties → Frontmatter display, allowing you to configure different frontmatter properties to display for all-day events versus timed events. The existing "Display properties (timed events)" setting now explicitly applies only to timed events. Both settings work independently, giving you full control over which properties appear in each event type.

### Bug Fixes

- **Fixed All-Day Event Drag Offset**: Fixed an issue where all-day events appeared offset from the cursor (approximately 10 pixels below) when dragging, making the drag operation feel misaligned. The event box now follows the cursor correctly for both all-day and timed events.
- **Fixed Highlight Upcoming Event**: The upcoming event highlight now correctly ignores all-day events and only highlights all currently active timed events. Previously, it would highlight all events including all-day events, but now it prioritizes timed events and ignores all-day events completely.

---

## 1.11.0 - 12/9/2025

### New Video

- [Prisma Calendar Tutorial: Build a Real Calendar Workflow in Obsidian (Start to Finish)](https://www.youtube.com/watch?v=aARXf9ehgaw)

### New Features

- **Edge Scrolling During Drag**: When dragging events, moving the cursor to the left or right edge of the calendar automatically navigates to the previous or next week, allowing easy cross-week event movement. Works in week and day views with a 500ms throttle to prevent excessive scrolling.
- **Highlight Events Without Categories**: New command "Highlight events without categories" temporarily highlights all events missing category assignments for 10 seconds, making it easy to identify which events need category assignment.
- **Keyboard Navigation**: Use left/right arrow keys to navigate calendar intervals, with automatic disabling when filter inputs are focused and a configurable toggle in Settings → General.

### Improvements

- **Improved Overlapping Event Appearance**: Overlapping events now look much better—the date/time and title are both clearly readable even when events are stacked or space is tight. The event header layout has been redesigned so the date always appears first, followed by the title, both wrapping inline as needed to fully utilize available space and prevent important details from being cut off.
- Color indicator dots now appear inline with the day number on the same row, preventing layout shifts and ensuring the day number always remains visible.
- **Confirmation Modal for Deleting Physical Events**: When disabling a recurring event or deleting a source recurring event that has physical instances, a confirmation modal now appears asking whether to delete all associated physical events. This helps clean up history by removing past and present physical instances when disabling or deleting recurring events.
- **CalDAV Integration Deletion Confirmation**: When removing a calendar from a CalDAV account or deleting a CalDAV account, a confirmation modal appears if there are associated synced events. You can choose to delete both the account/calendar and all associated events, or just remove the account/calendar while keeping the events in your vault.
- **Fixed Undo/Redo for Renamed Events**: File renames that occur when moving physical recurring events are now properly tracked in the undo/redo system. Undoing a move operation now correctly restores both the event date and the original filename.
- **Fixed Past Event Contrast for All-Day Events**: All-day events on the current day are no longer dimmed by the past event contrast setting. Only all-day events from previous days are affected by the contrast setting, while timed events continue to use time-based comparison.
- **Always Include Date and Time Properties**: Both date and time properties are now always present in event frontmatter, regardless of whether the event is all-day or timed. This makes it easy to convert between all-day and timed events by manually editing the frontmatter. For all-day events, the date property contains the date while start/end properties are empty strings. For timed events, start/end properties contain the full datetime while the date property is an empty string.
- **Consistent Frontmatter Display**: Frontmatter properties are now displayed for all-day events in weekly and daily views, matching the behavior of timed events. Properties remain hidden in the monthly view to save space.

### Bug Fixes

- **Fixed Preset Synchronization**: Event presets are now properly synchronized between the event modal and settings. Presets created or deleted in the modal immediately appear in settings, and presets deleted in settings are automatically removed from the modal dropdown.

---

## 1.10.0 - 12/6/2025

### New Features

#### CalDAV Integration

:::danger SECURITY WARNING
**CalDAV credentials are stored in PLAINTEXT in your vault's `data.json` file.**

- ⚠️ **NEVER use your main account password**
- ✅ **ALWAYS use app-specific passwords** (iCloud, Google, Fastmail all support them)
- 🔒 See [Security Considerations](https://prisma-calendar.matejvavroproductivity.com/features/advanced/integrations?utm_campaign=prisma_calendar&utm_source=docs&utm_medium=changelog&utm_content=integrations_security#security-considerations) for detailed information

Anyone with access to your vault can read your credentials. Use with caution.
:::

- **Read-Only Calendar Sync**: Connect to external CalDAV servers (Fastmail, Nextcloud, iCloud, etc.) to automatically import events into your Obsidian calendar
- **Account Management**: Add multiple CalDAV accounts with separate configurations. Each account can sync multiple calendars to different Prisma calendars
- **Calendar Selection**: Browse and select which calendars to sync from each account. Support for syncing multiple remote calendars to a single Prisma calendar
- **Intelligent Sync System**:
  - **Auto-sync**: Configurable sync intervals (1-1440 minutes, default: 15 minutes)
  - **Sync on startup**: Automatically sync when Obsidian starts
  - **Manual sync**: "Sync now" button in settings for on-demand synchronization
  - **Incremental sync**: Uses ETags for efficient updates - only changed events are processed
  - **Conflict detection**: Tracks event modifications using lastModified timestamps
- **Event Management**:
  - **Create notes automatically**: Synced events are created as Obsidian notes in the calendar's folder
  - **Update detection**: Changed events are automatically updated in your vault
  - **Title change handling**: File is automatically renamed when event title changes on the server while preserving Zettel ID
  - **Zettel ID integration**: CalDAV events get Zettel IDs (format: `Event Name - YYYYMMDDHHmmss`) for conflict-free filenames
  - **Metadata tracking**: Sync state stored in frontmatter (accountId, calendarHref, objectHref, etag, uid, lastModified, lastSyncedAt)
- **Timezone Handling**: Configure timezone per CalDAV account to ensure correct time conversion between server events and your local calendar
- **Visual Integration**:
  - **Integration event color**: Set a custom color for all CalDAV-synced events (default: purple `#8b5cf6`)
- **Notification Control**: "Show sync notifications" toggle to display/hide sync status messages (enabled by default)
- **Use Cases**:
  - Sync work calendar from corporate CalDAV server to track alongside personal Obsidian tasks
  - Import external meeting schedules without manual ICS import/export
  - Keep Obsidian calendar in sync with family/shared calendars
  - Maintain single source of truth for events across multiple calendar applications
  - Automatically create notes for external events for journaling and note-taking

#### Fill Time from Adjacent Events
- **Context Menu Options**: Two new options in the event context menu for timed events:
  - **Fill end time from next event**: Sets the current event's end time to match the start time of the next chronological event
  - **Fill start time from previous event**: Sets the current event's start time to match the end time of the previous chronological event
- **Event Modal Buttons**: Fill buttons added next to "Now" buttons in the event modal:
  - **"Fill prev"** button for start time input
  - **"Fill next"** button for end time input
- **Undo/Redo Support**: Fill operations in the context menu are fully integrated with the undo/redo system (Ctrl+Z / Ctrl+Shift+Z)
- **Use Cases**:
  - Quickly schedule back-to-back meetings without gaps
  - Fill calendar gaps by connecting event times
  - Plan consecutive tasks efficiently
  - Ensure accurate time tracking by eliminating overlaps

---

## 1.9.0 - 12/5/2025

### New Features

#### Daily Statistics View
- **New Daily Stats Command**: "Show daily statistics" command displays event statistics for a single day
- **Smart Date Selection**: When opening daily stats, automatically shows today if it's within the current calendar view interval, otherwise shows the first day of that interval
- **Fast Navigation on All Stats Modals**: All statistics modals (daily, weekly, monthly) now include fast navigation buttons:
  - **Daily**: `«`/`»` jumps ±10 days, `‹`/`›` jumps ±1 day
  - **Weekly**: `«`/`»` jumps ±4 weeks, `‹`/`›` jumps ±1 week
  - **Monthly**: `«`/`»` jumps ±1 year, `‹`/`›` jumps ±1 month
- **Keyboard Shortcuts**: `Shift+←` and `Shift+→` for fast navigation in all stats modals
- **Full Feature Parity**: Daily stats supports all existing features - group by name/category, include skipped events toggle, break time subtraction, and decimal hours display

#### Mobile Responsiveness Improvements
- **Calendar View on Mobile**:
  - **Configurable Event Limit**: New setting "Mobile events per day" controls how many events show before "+more" link (default: 4, range: 0-10)
  - **Title-Only Events**: Monthly view shows only event title (no time) for cleaner display
  - **Compact Weekly View**: Weekly events show title, time, and compact frontmatter properties (7px font)
  - **Larger Daily View**: Daily view uses larger fonts (13px title, 11px time, 10px properties) since more space is available
  - **All-Day Events**: All-day events in daily view also use larger fonts for consistency
  - **No Event Gaps**: Monthly view events fit tightly with no unnecessary min-height gaps
  - **Title Word-Break**: Long event titles wrap properly instead of being cut off
  - **Responsive Toolbar**: Calendar toolbar buttons wrap intelligently on narrow screens with compact sizing
  - **Touch-Friendly Controls**: Filter inputs and preset selectors adapt to full-width on mobile

- **Calendar View Improvements (Desktop & Mobile)**:
  - **Configurable Color Dots**: New setting "Show color dots" to toggle color indicator dots in monthly view (default: enabled)
  - **Clean Recurring Titles**: Instance dates removed from recurring event titles to save space
  - **Color Indicator Dots**: Each day cell displays colored dots representing unique event colors at a glance
  - **Clean Event Dots**: Removed FullCalendar's default event dots for cleaner appearance
  - **"+more" Popover**: Shows event time alongside title for better context

- **Statistics Modals on Mobile**:
  - **Compact Modal Width**: Statistics modal fits properly on mobile screens
  - **Optimized Header Layout**: Header controls condensed into 2 rows instead of 6, using CSS Grid for efficient space usage
  - **Larger Pie Chart**: Chart takes full advantage of available width with legend positioned below
  - **Readable Table**: Larger font size (13px) with optimized column widths (40% name, 20% each for count/duration/percentage)
  - **Compact Controls**: Navigation buttons, toggles, and pagination all sized appropriately for touch

- **Notification Modal on Mobile**:
  - **Responsive Layout**: Modal width constrained for proper mobile display
  - **Inline Action Buttons**: "Open event", "Snooze", and "Dismiss" buttons displayed in a row for easier access
  - **Compact Spacing**: Reduced padding and font sizes while maintaining readability

- **Event Modal on Mobile**:
  - **Full-Width Inputs**: Form inputs and preset selectors expand to full width
  - **Wrapped Controls**: Header controls wrap gracefully on narrow screens

---

## 1.8.0 - 11/30/2025

### New Features

#### ICS Calendar Export & Import
- **Export to ICS**: New command "Export calendar as .ics" exports all calendar events to a standard `.ics` file
- **Import from ICS**: New command "Import .ics file" imports events from external calendar applications
- **Calendar Selection**: Choose which calendar to export from or import to
- **Timezone Selection**: Select target timezone for export - events stored in UTC are converted to your chosen timezone
- **Skip Filtering**: Option to exclude skipped events from exports (enabled by default)
- **Notification Export**: VALARM reminders included based on "Minutes Before" / "Days Before" settings
- **Universal Compatibility**: Generated ICS files work with Google Calendar, Apple Calendar, Outlook, Nextcloud, and any other iCalendar-compatible application
- **Event Preview**: Preview imported events before confirming the import
- **Full Event Support**: Both export and import handle timed events and all-day events correctly
- **Automatic Note Creation**: Imported events are created as new Obsidian notes with proper frontmatter
- **Description Handling**: Export includes note content as description; Import preserves event descriptions in note body
- **Categories Support**: Event categories are exported and imported correctly
- **Custom Metadata**: Exported ICS includes `X-PRISMA-FILE`, `X-PRISMA-VAULT`, and Obsidian URI for linking back
- **Use Cases**:
  - Share your Obsidian calendar with colleagues using different calendar apps
  - Import schedules from Google Calendar, Apple Calendar, or Outlook
  - Migrate events from other calendar applications to Prisma Calendar
  - Create backups of your calendar events in a universal format
  - Sync events between external calendar services and Obsidian

### Bug Fixes

#### Notification System
- **Skip Notifications for Skipped Events**: Notifications are no longer triggered for events marked as skipped, ensuring you only receive alerts for active events.

#### Time Tracker Auto-Save
- **Background Timer Tracking**: When the stopwatch is running and you close the event modal (via ESC, clicking outside, or Cancel button), the timer state is automatically saved and continues tracking in the background. This allows you to close the modal naturally without losing your tracked time or needing to explicitly click the minimize button.
- **Preserved State**: All form data, elapsed time, break time, and stopwatch state are preserved when auto-saved and can be restored later using the "Restore minimized event modal" command.

---

## 1.7.0 - 11/29/2025

### New Features

#### Event Presets with Title Support
- **Save Event Templates**: Create reusable presets that save all form values including title, dates, categories, recurring settings, and custom properties
- **Title Field in Presets**: Presets now store and apply the event title, perfect for recurring task types like "Go to Gym" or "Weekly Meeting"
- **Quick Apply**: Select a preset from the dropdown in the Create/Edit Event modal header to instantly populate all fields
- **Default Preset**: Configure a default preset that auto-applies when opening the Create Event modal
- **Override Existing**: Update existing presets with current form values or create new ones
- **Use Cases**:
  - Create a "Gym Session" preset with title, duration, and category pre-filled
  - Save a "Client Meeting" template with custom properties and recurring settings
  - Standardize event creation across your team with shared preset configurations

#### Clear Button in Event Modal
- **Quick Reset**: New "Clear" button in the event modal header that resets all form fields to empty state
- **Full Form Reset**: Clears title, dates, all-day checkbox, recurring settings, categories, and all custom properties
- **Preset Reset**: Also resets the preset selector back to "None"
- **Use Cases**:
  - Start fresh after applying a preset that doesn't match your needs
  - Quickly clear a complex form without manually emptying each field
  - Reset the modal when creating multiple different events

#### Break Time Property for Statistics
- **Break Time Tracking**: New `Break` property to subtract break time from event duration in statistics
- **Accurate Time Tracking**: Track actual productive time by excluding lunch breaks, coffee breaks, etc.
- **Decimal Support**: Enter break time in minutes with decimal precision (e.g., `30` for 30 minutes, `45.5` for 45.5 minutes)
- **Statistics Integration**: Break time is automatically subtracted from event duration when calculating weekly/monthly/all-time statistics
- **Per-Event Configuration**: Set break time for individual events directly in the Create/Edit Event modal
- **Property Name**: Configurable via settings (default: `Break`)
- **Example Usage**:
  ```yaml
  ---
  Title: Work Session
  Start Date: 2025-01-15T09:00
  End Date: 2025-01-15T17:00
  Break: 60  # 1 hour lunch break
  ---
  ```
  This 8-hour event will show as 7 hours in statistics (8h - 1h break)

#### Unified Recurring Events Modal
- **View All Recurring Events**: New "Show recurring events" command that displays all your recurring events in one place
- **Type Filter Dropdown**: Filter recurring events by recurrence type (Daily, Weekly, Bi-weekly, Monthly, Bi-monthly, Yearly) or show all types at once
- **Colored Type Badges**: Each recurring event displays a vibrant, color-coded badge indicating its recurrence type for quick visual identification:
  - 🔵 **Daily** - Blue badge
  - 🟢 **Weekly** - Green badge
  - 🟣 **Bi-weekly** - Purple badge
  - 🟠 **Monthly** - Orange badge
  - 🩷 **Bi-monthly** - Pink badge
  - 🩵 **Yearly** - Teal badge
- **Toggle Between Enabled/Disabled**: Checkbox to switch between viewing enabled recurring events (default) or disabled ones. Search filter is preserved when toggling.
- **Quick Enable/Disable**: Primary action button dynamically changes:
  - When viewing enabled events: "Disable" button to quickly disable recurring events
  - When viewing disabled events: "Enable" button to re-enable them
- **Navigate to Source**: "Navigate" button that jumps to the source recurring event in the calendar (week view), highlighting it for easy identification
- **Search and Filter**: Search through recurring events by title, just like other event list modals.
- **Smart Button Display**: Calendar toolbar button shows count of enabled recurring events and is only visible when enabled recurring events exist
- **Replaces Old Modal**: The "Show disabled recurring events" command has been removed in favor of this more comprehensive modal
- **Use Cases**:
  - Get an overview of all your recurring events
  - Filter by recurrence frequency to find specific event types
  - Quickly identify event patterns with color-coded type badges
  - Quickly enable or disable recurring events without opening files
  - Navigate to source recurring events for editing or context
  - Manage recurring events from a single interface

#### Navigate to Source Event Instead of Opening File
- **Go to Source Navigation**: The "Go to Source" button for physical and virtual recurring events now navigates to the source event in the calendar instead of opening the file
- **Week View Navigation**: Automatically switches to week view and centers the calendar on the source event's date
- **Event Highlighting**: The source event is highlighted for 5 seconds after navigation for easy identification
- **Improved Workflow**: Better for quickly jumping between recurring event instances and their source without leaving the calendar view

#### Category Autocomplete in Event Modal
- **Category Input Field**: New category input field in the Create/Edit Event modal, located right above the custom properties section
- **Multiple Categories Support**: Enter multiple categories separated by commas (e.g., "Work, Meeting, Important"). Single categories are stored as strings, multiple as arrays.
- **Searchable Category Dropdown**: Click "+ Add" to open a searchable dropdown with all existing categories. Type to filter through categories, press Enter to select the first match, or click any category to add it.
- **Smart Category Tracking**: Categories are automatically collected from all indexed events during startup, building a comprehensive set of existing categories
- **Mixed Input Support**: Type new categories directly or select from existing ones - perfect for maintaining consistent category naming across events
- **Use Cases**:
  - Quickly categorize events with consistent naming
  - Assign multiple categories to a single event for flexible filtering
  - Discover existing categories you've used before
  - Reduce typos by selecting from predefined options
  - Build a coherent category taxonomy over time

#### Multi-Category Statistics Support
- **Comma-Separated Categories**: Events with multiple comma-separated categories (e.g., `Category: Work, Learning`) are now counted under EACH category separately in statistics
- **Accurate Time Tracking**: If an event belongs to "Work" and "Learning", its full duration is counted toward both categories
- **Flexible Categorization**: Assign multiple categories to events and see accurate breakdowns for each category
- **Example**:
  ```yaml
  ---
  Title: Team Workshop
  Start Date: 2025-02-15T09:00
  End Date: 2025-02-15T12:00
  Category: Work, Learning, Team Building
  ---
  ```
  This 3-hour event contributes 3 hours to each of: Work, Learning, and Team Building categories in statistics

#### Clickable Duration Display in Statistics
- **Toggle Duration Format**: The duration display in all statistics modals (Weekly, Monthly, All-Time) is now clickable, allowing you to toggle between formatted duration (e.g., "3d 8h 45m") and decimal hours (e.g., "80.8h")
- **Visual Feedback**: Button has hover effects and smooth transitions to indicate it's interactive
- **Persistent Toggle**: The format preference persists while navigating between different time periods
- **Use Cases**:
  - Quick conversion for time tracking reports that require hours
  - Easier calculation of billable hours or project time
  - Compare durations more easily in decimal format
  - Switch back to human-readable format for quick understanding

#### Refresh Calendar Command
- **Manual Resync**: New "Refresh calendar" command available in the command palette to manually trigger a full resync of the indexer and refresh all calendar events
- **Use Cases**:
  - Force refresh when you suspect events are out of sync
  - Immediately update calendar after bulk file operations outside Obsidian
  - Refresh after modifying event files through external scripts or sync tools
- **How to Use**: Open command palette (Ctrl/Cmd+P) and search for "Refresh calendar" to trigger a full resync
- **Automatic Refresh**: Calendar automatically refreshes once indexing completes, showing a loading indicator during the resync process

#### "Now" Button in Event Modal
- **Quick Time Setting**: Added a "Now" button next to the Start Date and End Date inputs in the Create/Edit Event modal
- **Minute Precision**: Clicking "Now" sets the datetime field to the current moment with minute-level precision (not just rounded to the hour)
- **Location**: Button appears between the datetime input field and the right edge of the modal

#### Time Tracker / Stopwatch in Event Modal
- **Precise Time Tracking**: New stopwatch feature in the Create/Edit Event modal for tracking work sessions with precision
- **Start Button**: Click "start" to begin tracking - automatically fills the Start Date field with the current time
- **Break Tracking**: Click "break" to start tracking break time. The stopwatch continues running, but time is counted towards the break value instead of work time
- **Resume Button**: Click "resume" to end the break and continue tracking work time
- **Stop Button**: Click "stop" to finish tracking - automatically fills the End Date field with the current time and calculates total break time
- **Break Time Integration**: Break time is automatically calculated and saved to the Break property in minutes (with decimal precision)
- **Start New**: After stopping, click "start new" to reset and begin tracking a new session
- **Minimize Modal**: Click the "−" button in the modal header to save the modal state and close it. Works for any modal state, not just when stopwatch is active.
- **Restore Minimized Modal**: Use the command "Restore minimized event modal" (Ctrl/Cmd+P) to reopen the modal with all form data, stopwatch state, and file path preserved
- **Collapsible UI**: The time tracker can be collapsed/expanded by clicking the "Time tracker" header
- **Display**: Shows elapsed time (HH:MM:SS) and break time (MM:SS) in real-time
- **Timed Events Only**: Stopwatch is only shown for timed events (hidden for all-day events)
- **Configurable**: Toggle the time tracker on/off in Settings → General → Parsing → "Show time tracker in event modal" (enabled by default)
- **Use Cases**:
  - Track work sessions with precise start/end times
  - Account for lunch breaks, coffee breaks, or interruptions during work
  - Create events with accurate duration for time tracking
  - Pomodoro-style work sessions with break tracking
  - Minimize the modal to continue working in Obsidian while tracking time in the background

#### Preview Button in Context Menu
- **Quick Event Preview**: New "Preview" button in the event context menu (right-click) that triggers Obsidian's hover preview for the event note
- **Same as Ctrl+Hover**: Provides the same preview functionality as holding Ctrl while hovering over an event, but accessible via right-click menu
- **Use Cases**:
  - Preview event details without holding modifier keys
  - Quick access to note preview on touchscreen or trackpad devices
  - More accessible alternative to keyboard-based hover preview

#### Duplicate Recurring Instance
- **Duplicate Without Affecting Future Generation**: New "Duplicate recurring instance" option in the context menu for physical recurring events
- **Ignore Recurring Property**: Duplicated events get an `Ignore Recurring` property set to `true`, excluding them from future instance count calculations
- **Preserved Tracking**: Duplicated events retain their `RRuleID`, `Source`, and `Recurring Instance Date` properties, allowing them to be tracked as part of the recurring series
- **Property Name**: Configurable via settings (default: `Ignore Recurring`)
- **Use Cases**:
  - Create a one-off variation of a recurring event without disrupting the regular schedule
  - Archive past recurring events while keeping them linked to their source
- ⚠️ **Important**: The `Ignore Recurring` property is automatically managed by the system. Always use the "Duplicate recurring instance" context menu option.

#### Smart Recurring Event Renaming on Drop
- **Automatic Filename Update**: When you drag and drop a physical recurring event to a new date, the filename is automatically updated to reflect the new date
- **Smart Instance Date Handling**:
  - **Normal physical instances**: Only the filename is updated; `Recurring Instance Date` stays the same to preserve the original scheduled date
  - **Duplicated/ignored instances** (`Ignore Recurring: true`): Both the filename AND `Recurring Instance Date` are updated to the new date
- **Format Preserved**: Filename format remains consistent: `Title YYYY-MM-DD-ZettelID.md`
- **Configurable Property**: The instance date property name (`Recurring Instance Date` by default) can be customized in Settings → Properties

### Improvements
- **Calendar Integration**: Context menu actions now provide better integration with calendar navigation, allowing you to stay in calendar view when working with recurring events.

---

## 1.6.0 - 11/20/2025

### New Video

1- [The Most Advanced Calendar Plugin for Obsidian — Prisma Calendar Feature Showcase (Part 1)](https://www.youtube.com/watch?v=aULuB6petbU)
- [The Most Advanced Calendar Plugin for Obsidian — Prisma Calendar Feature Showcase (Part 2)](https://www.youtube.com/watch?v=JCYGWltxQQ0)

### Bug Fixes
- **Fixed scroll jumping during event edits**: Prevented race conditions in event refresh logic that caused the calendar to jump to highlighted events when editing/moving events in different parts of the view.
- **Fixed input field focus loss**: Search and expression filter input fields now maintain focus when clicked, allowing users to type in them without the focus being immediately stolen by the calendar container.

### New Features

#### Flexible Snooze Duration in Notifications
- **Customizable Snooze Time**: The notification modal now features an editable snooze duration input that's prefilled with your default snooze minutes setting but can be adjusted on-the-fly.
- **Quick Adjustments**: Change the snooze duration to any value (1-1440 minutes) directly in the notification modal without visiting settings.
- **Use Case**: Need 45 minutes instead of your default 15? Just change the number before hitting snooze—perfect for adapting to different situations without changing your default preference.

#### Selected Events Modal in Batch Mode
- **Interactive Selection Counter**: The batch selection counter button (showing "X selected") is now clickable and opens a modal displaying all currently selected events
- **Event Management**:
  - View all selected events with their titles and time information
  - Search and filter through selected events
  - **Unselect** individual events directly from the modal
  - **Open** event files in Obsidian with one click
- **Use Case**: Quickly review and manage your batch selection before performing bulk operations, or selectively remove events from the selection without manually clicking through the calendar

#### Per-Event Future Instances Count Override
- **Flexible Recurring Event Control**: Configure the number of future instances to generate on a per-event basis
  - **UI Configuration**: Edit the "Future instances count" field directly in the event edit modal when creating or editing recurring events
  - **Manual Configuration**: Add the `Future Instances Count` property to any recurring event's frontmatter
  - **Dynamic Updates**: Changing the count for existing events and reloading Obsidian automatically generates additional instances as needed
- **Overrides Global Setting**: If not specified, uses the global "Future instances count" setting. When specified, overrides the default for that specific recurring event.
- **Configurable Property Name**: Customize the property name in Settings → Properties → "Future instances count property" (defaults to "Future Instances Count").
- **Use Cases**:
  - Generate more instances for critical recurring events (e.g., 10 instances for weekly standup meetings)
  - Generate fewer instances for infrequent events (e.g., 1 instance for yearly reviews)
  - Minimize vault clutter by customizing instance generation per event type

#### Duration Field in Event Modal
- **Quick Duration Editing**: New optional duration in minutes field in the event creation/edit modal for rapid event timing adjustments. Enabled by default.
- **Bidirectional Sync**: Changes to duration automatically update the end date (keeping start date fixed). Changes to start or end dates automatically update the displayed duration.
- **Configurable**: Toggle the duration field on/off in Settings → General → Parsing → "Show duration field in event modal".
- **Use Case**: Instead of clicking through the date picker to change an event's end time, simply type the desired duration in minutes for instant adjustment.

#### Enhanced Statistics System
- **Category-Based Aggregation**: Toggle between two aggregation modes in all statistics views (weekly, monthly, and all-time):
  - **Event Name Mode** (default): Groups events by their cleaned title names (strips IDs and timestamps)
  - **Category Mode**: Groups events by their frontmatter category property value. Events without a category are grouped under "No Category"
  - Single toggle button displays current mode and cycles between modes on click
  - Configurable category property name in Settings → Properties
- **Monthly Statistics**: New statistics modal for analyzing entire calendar months. Navigate between months with previous/next arrows and "Today" button to return to the current month. Access via command palette (`Show monthly statistics`) or custom hotkey.
- **All-Time Statistics**: View lifetime statistics across all events in your vault. No navigation controls—shows cumulative totals for your entire event history. Perfect for annual reviews and long-term pattern identification. Access via command palette (`Show all-time statistics`) or custom hotkey.

#### Statistics UI/UX Improvements
- **Compact Header Layout**: Moved the aggregation mode toggle from a dedicated top section to inline with the navigation controls (next to the "Today" button), saving significant vertical space and creating better visual hierarchy
- **Skip Events Filtering**: Added "Include skipped events" checkbox in all stats modals (Weekly, Monthly, All-Time). Skipped events are now excluded by default, providing more accurate insights into actual time usage. Toggle on to include skipped events when needed for comprehensive reporting.
- **Enhanced Pagination System**:
  - **First/Last Navigation**: Added "⟪ First" and "Last ⟫" buttons for quick jumps to the beginning or end of large tables
  - **Direct Page Input**: The page indicator is now an editable input field—type any page number and press Enter to jump directly to that page
- **Visual Refinements**:
  - Replaced the "Breakdown" header with an elegant gradient divider line that fades at the edges
  - Fixed the "Distribution" chart header to be perfectly centered, unaffected by the "Hide Chart" button position
  - Minimized unnecessary gaps between sections for a more compact, efficient layout
- **Consistent Experience**: All three statistics modals (Weekly, Monthly, and All-Time) now share the same controls, pagination system, and visual styling

#### Command Additions
- **`Show monthly statistics`**: Open monthly statistics modal for the current month
- **`Show all-time statistics`**: Open all-time statistics modal showing lifetime totals

---

## 1.5.0 - 10/30/2025

### New Features

#### Weekly Statistics
- **Time Tracking Visualization**: New weekly statistics modal that shows how you spend your time across different event categories. View a pie chart and detailed breakdown table for any week.
- **Smart Event Grouping**:
  - Recurring events are automatically grouped together under "Recurring Events"
  - Non-recurring events are grouped by name (automatically strips Zettel IDs and timestamps)
  - Example: "Gym 20250203140530" and "Gym 20250205140530" are grouped as "Gym"
- **Timed Events Only**: Statistics focus on timed events only (all-day events are excluded as they don't have meaningful durations for time tracking)
- **Week Navigation**: Easy navigation between weeks with previous/next week arrows
- **Visual Insights**:
  - Pie chart showing duration distribution with color-coded categories
  - Sortable statistics table showing event count, total duration, and percentage for each category
  - Interactive tooltips with detailed information
- **Access via Command**: Open weekly statistics for the current week via command palette (`Show weekly statistics`)

#### Global Event Search
- **Search All Events**: New global search modal that searches across all events in the current calendar. Access via command palette or hotkey.
- **Quick Filtering**: Three cycle-filter buttons for recurring, all-day, and skipped events. Each button cycles through: show all → only this type → skip this type.
- **Event Details**: See event type (timed/all-day/recurring), date/time ranges, and recurring indicators at a glance.
- **Quick Actions**: Open event files or navigate the calendar to the event's week directly from search results.

---

## 1.4.0 - 10/28/2025

### New Features

#### Event Notifications System
- **Smart Notifications**: Comprehensive notification system that alerts you before events start. Notifications are enabled by default and work seamlessly with your vault indexing.
- **System Notifications**: Desktop notifications appear at the configured time with event details and quick actions.
- **Notification Modal**: Rich modal interface showing event details, properties, and action buttons when a notification triggers.
- **Flexible Configuration**:
  - **Timed Events**: Configure default notification time in minutes before event start (e.g., 15 minutes before). Override per event with custom frontmatter properties.
  - **All-Day Events**: Separate configuration for all-day events using days before notification (e.g., 1 day before). Override per event as needed.
  - **Per-Event Overrides**: Each event can specify its own notification timing via frontmatter properties, overriding calendar defaults.
- **Snooze Functionality**: Snooze button on timed event notifications (not available for all-day events). Configurable snooze duration (default: 15 minutes). Smart calculation ensures snoozed notifications appear exactly X minutes from now, even for events that have already started.
- **Notification Sound**: Optional system sound when notifications appear (configurable in settings).
- **Already Notified Tracking**: Automatic tracking prevents duplicate notifications. Reset manually by changing the frontmatter property.

#### Visual Enhancements
- **Highlight Upcoming Events**: New setting (enabled by default) that highlights current or upcoming events with higher contrast. Automatically highlights all currently active events, or if none are active, highlights the closest upcoming event for better visibility.

#### Filtering & Search System
- **Search Bar**: New search input in the calendar toolbar to filter events by title. Search updates in real-time as you type, with debouncing for smooth performance.
- **Expression Filter**: Advanced property-based filtering using JavaScript expressions (e.g., `Status === 'Done' || Priority === 'High'`). Supports all frontmatter properties and complex boolean logic.
- **Filter Presets**: Save frequently-used filter expressions as named presets in settings. Access them instantly via a dropdown selector in the calendar toolbar. Includes "Clear" option to reset filters.
- **Filtered Event List Modal**: New modal showing all events currently hidden by active search and filter expressions. Helps you understand what's being filtered out and provides quick access to filtered events.
- **Search in List Modals**: Search functionality added to Disabled Recurring Events and Skipped Events list modals. Find specific events by name quickly.
- **Filter Commands**: New hotkey-bindable commands:
  - `Focus search`: Jump to the search input
  - `Focus expression filter`: Jump to the expression filter input
  - `Open filter preset selector`: Open the filter presets dropdown

#### Navigation & Commands
- **Open Current Note in Calendar**: New command that opens the calendar view and navigates to the date of the currently active note. Automatically detects which calendar the note belongs to, opens the calendar in week view, and highlights the event for 5 seconds.

#### Recurring Events Improvements
- **Enhanced Generation Logic**: Improved recurring event instance generation with better edge case handling and duplicate prevention. Instances are now created more reliably and consistently.
- **Disable Recurring Events**: Temporarily pause recurring events to stop generating new instances while keeping existing ones. Right-click any recurring event (source, physical instance, or virtual preview) and select "Disable recurring event" to pause the series. Re-enable anytime with "Enable recurring event".
- **Disabled Recurring Events Counter**: New button in the calendar header shows how many recurring events are currently disabled. Click to open a modal listing all disabled events with quick "Enable" and "Open" actions.
- **Context Menu on Virtual Events**: Right-click on virtual (preview) recurring event instances to access the full context menu with disable, navigation, and other management options.

### Bug Fixes
- **Prevent Source Events from Auto-completion**: Source recurring events are no longer automatically marked as done, even when "mark past events as done" is enabled. Only actual event instances are affected.
- **Duplicate Instance Prevention**: Fixed edge cases where recurring event instances could be created multiple times for the same date.
- **RRule ID Synchronization**: Improved synchronization of recurring event IDs between source files and generated instances.

---

## 1.3.0 - 10/10/2025

### New Features
- **Move By Command**: New hotkey command to move selected events by a custom number of days. Allows precise event repositioning with positive or negative day offsets.
- **Auto-mark Past Events**: Automatically mark past events as done during startup. Configure the status property and done value in settings. Runs asynchronously without blocking the main thread.

---

## 1.2.0 - 10/6/2025

### Recurring Events Enhancements
- **Interlinked Recurring Events**: Recurring event instances are now properly interlinked, allowing seamless navigation between occurrences.
- **Source Navigation**: Right-click on any recurring event instance to quickly navigate to the source note that defines the recurrence rule.
- **View All Recurring Events**: New context menu option to view all instances of a recurring event series in a dedicated modal.

---

## 1.1.0 - 9/21/2025
- Initial release of Prisma Calendar
