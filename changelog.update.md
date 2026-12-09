### Added

- **Time-tracking sessions follow you across devices**: the running session is kept in a `prisma-active-session` block of your planning folder's `Prisma.md`, so you can start tracking on the desktop and continue, take a break or stop the same session on your phone once your vault has synced, whichever of `Prisma.md` and the event's note arrives first — and a running session survives restarting Obsidian. Only the device where you last started, paused, continued or renamed the session advances the event's End Date — and when that is a device you have closed, **Take over** in the Active Session modal or in `Prisma.md` hands the job to the one you are using. Stopping on one device ends it everywhere. On by default; turn it off with **Sync running time tracker across devices** (Settings → General → Time tracker sessions). The new **Stop time-tracking session** command stops and saves the running session from anywhere. See [Time Tracker → Sessions Across Devices](./features/management/time-tracker.md#sessions-across-devices).

### Fixed

- **Event tile styling**: Virtual events and holidays keep their faded, italic appearance and read-only cursor through hover, resizing and zooming. Navigating to an event keeps its highlight visible for the full flash. See [Virtual Events](./features/events/virtual-events.md).
