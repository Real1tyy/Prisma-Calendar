### Added

- **Deleted-events table in `Prisma.md`**: The `prisma-deleted-events` section now renders as a table of the CalDAV and ICS events you deleted locally — title, source, account or subscription name, calendar and event UID — instead of raw JSON, with a **Restore** button that lets the next sync import an event again. Deletions now remember the event's title (older records show —). The table shares the virtual-events table's layout, whose **Make real** / **Show** buttons now sit inside the table's borders.
