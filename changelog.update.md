### Added

- **Deleted-events table in `Prisma.md`**: The `prisma-deleted-events` section now renders as a table of the CalDAV and ICS events you deleted locally — title, source, account or subscription name, calendar and event UID — instead of raw JSON, with a **Restore** button that lets the next sync import an event again. Deletions now remember the event's title (older records show —). The table shares the virtual-events table's layout, whose **Make real** / **Show** buttons now sit inside the table's borders, and a `Prisma.md` section with malformed JSON now shows the parse error instead of an empty table.

### Improved

- **Open Prisma data file**: The "Open virtual events file" command is now **Open Prisma data file (<calendar name>)**, since `Prisma.md` also holds your deleted CalDAV and ICS events. A new **Open Prisma Data File** page-header action (shown by default) and matching command open the file of the planning system you're viewing. Existing hotkeys on the old command keep working.
