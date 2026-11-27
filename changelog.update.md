### Fixed

- **Auto-assign ZettelID keeps your existing frontmatter ID**: When auto-assigning ZettelIDs (or running **Add ZettelID to current note**) on a note whose filename lacks a ZettelID suffix, Prisma now reuses a valid 14-digit ID already present in your configured **ZettelID property** and leaves the property untouched instead of minting a new timestamp and overwriting it. Synced devices indexing the same note now agree on the same filename. See [Event Naming](./features/management/zettelid-naming.md).
