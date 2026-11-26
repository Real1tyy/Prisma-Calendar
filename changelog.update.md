### Improved

- **Time Tracker & Active Session Control**: Decoupled the stopwatch from the general Create/Edit Event modal into a dedicated **Active Session Control** workflow:
  - a live ticking session button in the calendar header, and a crisp ring around the tracked event, kept while you hover or select it, that switches to your break color while you are on a break, both in a **Tracking color** and **Break color** you choose in settings;
  - **Continue stopwatch** in the event context menu, which resumes tracking from the event's own start time instead of resetting it;
  - an **Active Session** modal with one-click break/continue/stop, a roomy note field that has the cursor when it opens, and inline event renaming (written to your title property when one is configured, otherwise the note is renamed);
  - quick actions (**Categories** on `Ctrl/Cmd+Shift+C`, **Edit Event**, **Delete**) and a separate **Open time-tracking session** command.

  See [Time Tracker](/docs/features/management/time-tracker).
