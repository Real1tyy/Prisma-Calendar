### Fixed

- **Settings filters**: Saving, changing, or clearing an expression in **Settings → Rules & Filters → Event Filtering** (for example `Status !== 'Inbox'`) updates the calendar immediately, without a manual refresh. These are the permanent per-calendar filters that apply every time the calendar loads, not the search bar or expression filter in the toolbar. They now also hide virtual events and upcoming recurring occurrences that don't match, which previously stayed visible. See [Settings-Based Filtering](./features/organization/filtering.md#settings-based-filtering).
