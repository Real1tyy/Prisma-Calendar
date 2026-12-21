### Fixed

- **Stopwatch tracking and event rename reliability**: Fixed the time-tracking session losing track of a renamed untracked note, eliminated the race where saving a renamed event could fail before the updated file was indexed, and waited for Obsidian's metadata cache when a rename fires before the cache populates (particularly on mobile).
