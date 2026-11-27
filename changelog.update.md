### Fixed

- **Auto-assign ZettelID keeps your existing frontmatter ID**: When auto-assigning ZettelIDs (or running **Add ZettelID to current note**) on a note whose filename lacks a ZettelID suffix, Prisma now reuses a valid 14-digit ID already present in your configured **ZettelID property** and leaves the property untouched instead of minting a new timestamp and overwriting it. Synced devices indexing the same note now agree on the same filename. See [Event Naming](./features/management/zettelid-naming.md).

- **Recurring marker requires a source wikilink**: Notes carrying a plain text value in the **Source property** (such as `Source: plaud_api` from an external tool) no longer display the physical recurring instance marker or offer "Go to source" / "Edit source event" actions — only Obsidian wikilinks count as recurring sources. See [Properties → Recurring](./configuration/properties.md#recurring-node-based).
