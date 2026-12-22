# Integrations

:::info Pro Feature
CalDAV sync and ICS URL subscriptions require [Prisma Calendar Pro](../free-vs-pro.md). ICS manual import/export is free.
:::

import useBaseUrl from "@docusaurus/useBaseUrl";

Sync with external calendars or exchange events using standard calendar formats.

## Overview

Prisma Calendar offers three integration methods:

1. **CalDAV Sync** - Automatic read-only synchronization from CalDAV servers (Fastmail, Nextcloud, iCloud) to Obsidian
2. **ICS URL Subscriptions** - Automatic read-only synchronization from public ICS URLs (Outlook, Google public links) to Obsidian
3. **ICS Import/Export** - Manual exchange of event files with any calendar application

**ICS Format**: When exporting or importing ICS files, you select a timezone for conversion. Prisma Calendar converts between ICS timestamps and your local times during import/export to ensure events display correctly in any calendar application.

**All-day events**: ICS export, import, URL subscriptions and CalDAV preserve the `Start Day` and, for multi-day events, the exclusive `End Day`. Every exported all-day event carries an exclusive `DTEND` — the following day for a single-day event. Date-only events keep their calendar dates regardless of the selected timezone. The form and tooltips show the last covered day; see [All-day spans](../../configuration/properties.md#all-day-spans-exclusive-storage-inclusive-display).

**Compatible with**: Google Calendar, Apple Calendar (iCal), Microsoft Outlook, Nextcloud Calendar, Thunderbird, and any application supporting ICS/iCalendar format.

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/GoogleCalendarIntegration.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>
Example with Google Calendar

:::tip Connecting Google Calendar?
Follow the dedicated step-by-step [Connect Google Calendar](./integrations/google-calendar.md) guide — it's the most common setup. More provider guides will be added here over time.
:::

## Exporting Events

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/Export.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

### How to Export

1. Open command palette (`Ctrl/Cmd + P`)
2. Run **"Prisma Calendar: Export calendar as ICS"**
3. Select export options:
   - **Calendar**: Choose which calendar to export (the label updates live with the matching event count)
   - **Timezone**: Select timezone for exported events
   - **Exclude skipped events**: Toggle to include/exclude [skipped events](../events/event-skipping)
   - **Time range**: Limit exported events to **All events**, **Today**, **This week** (aligned to the calendar's first day of week), **This month**, **Next 7 days**, or **Next 30 days**
   - **Earliest / Latest / Days & range slider**: Displays the active date bounds and matching event count reactively as you change presets, skipped filtering, or frontmatter expressions. Drag either knob, pick an **Earliest** or **Latest** date, or edit **Days** (which adjusts **Latest** relative to **Earliest**) to narrow to a custom date window
   - **Filter preset** / **Filter expression**: Export only the events that match — see [Filtering imports, exports and syncs](#filtering-imports-exports-and-syncs)

Set **Default export time range** and **Default export filter preset** under **Settings → Integrations** when you repeat the same export (for example, **This week** or **This month**). Each export modal opens pre-filled with that calendar's defaults.

:::warning Exporting large calendars to Google Calendar
Google Calendar enforces import rate limits and rejects or fails large `.ics` imports. If your calendar has thousands of events, choose a narrow **Time range** (such as **This week** or **This month**) and optionally combine it with a **Filter expression** to keep each export small.
:::

![Export Modal](/img/integrations_export.png)

### Exported Data

Each event includes:

| Field | Description |
|-------|-------------|
| **UID** | Unique identifier for idempotent imports |
| **SUMMARY** | Event title without Zettel ID |
| **DTSTART/DTEND** | Event timing |
| **DESCRIPTION** | Full markdown content |
| **LOCATION** | Event location (if set) |
| **ATTENDEE** | Event participants (if set) with `mailto:` URIs and common name (CN) |
| **CATEGORIES** | Event categories |
| **VALARM** | Notification reminders |
| **URL** | Obsidian URI link back to note |

**Custom Properties**: Prisma-specific metadata (X-PRISMA-FILE, X-PRISMA-VAULT, X-PRISMA-EVENT-ID) enables linking back to original notes and maintaining idempotency on re-import.

**Location and Participants**: Location is exported as the standard ICS `LOCATION` field. Participants are exported as multiple `ATTENDEE` fields with proper RFC 5545 formatting (e.g., `ATTENDEE;CN=Alice;ROLE=REQ-PARTICIPANT:mailto:Alice`). This ensures full compatibility with Google Calendar, Outlook, Apple Calendar, and other standards-compliant calendar applications.

**Output Location**: Exported files saved to `Prisma-Exports/` folder in your vault.

## Importing Events

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/Import.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

### How to Import

1. Open command palette (`Ctrl/Cmd + P`)
2. Run **"Prisma Calendar: Import ICS file"**
3. Select the ICS file to import
4. Choose destination calendar
5. Select timezone for conversion
6. Optionally pick a **Filter preset** or type a **Filter expression** — the preview shows how many of the file's events match, and only those are imported (see [Filtering imports, exports and syncs](#filtering-imports-exports-and-syncs))
7. Click "Import" to create notes

![Import Modal](/img/integrations_import.png)

### Import Process

For each imported event, Prisma Calendar:

1. Creates a new markdown note in the calendar's folder
2. Generates a [Zettel ID](../management/zettelid-naming) timestamp for the filename
3. Populates frontmatter:
   - Start/End dates
   - All-day flag
   - Location (from `LOCATION` field)
   - Participants (from `ATTENDEE` fields, extracting common names or email addresses)
   - Categories (from `CATEGORIES` field)
   - Notification settings (from `VALARM` if present)
4. Adds event description as note content

### Malformed Events

If any event is malformed (e.g., a corrupted timestamp from a third-party calendar tool), Prisma will **skip just that event** and import the rest. The import preview surfaces the skipped count and the full error for each one is logged to the developer console.

### Recurring Event Support

Recurring events defined with ICS `RRULE` properties are automatically converted to Prisma's internal recurring event format. The following recurrence patterns are supported:

| ICS RRULE | Prisma Recurrence Type |
|-----------|----------------------|
| `FREQ=DAILY` | Daily |
| `FREQ=DAILY;INTERVAL=2` | Bi-daily (every 2 days) |
| `FREQ=WEEKLY` | Weekly |
| `FREQ=WEEKLY;INTERVAL=2` | Bi-weekly |
| `FREQ=MONTHLY` | Monthly |
| `FREQ=MONTHLY;INTERVAL=2` | Bi-monthly |
| `FREQ=MONTHLY;INTERVAL=3` | Quarterly |
| `FREQ=MONTHLY;INTERVAL=6` | Semi-annual |
| `FREQ=YEARLY` | Yearly |

For weekly and bi-weekly events, `BYDAY` values (e.g., `BYDAY=MO,WE,FR`) are mapped to weekday selections.

**Imported recurring events are disabled by default** (`Skip: true`). This is because integration sources like CalDAV and ICS subscriptions typically provide individual occurrences of recurring events — if Prisma also generated its own instances from the RRULE, you would get duplicates. The RRULE metadata is preserved in frontmatter so you can see the recurrence pattern, but instance generation does not happen automatically.

If you want Prisma to generate recurring instances from an imported event (e.g., for a manual ICS import where individual occurrences are not synced), set `Skip` to `false` in the event's frontmatter. The [recurring event system](../events/recurring-dsl) will then create instances normally.

Unsupported RRULE patterns (e.g., `INTERVAL=3` on weekly) are imported as single non-recurring events.

This applies to all import paths: manual ICS import, ICS URL subscriptions, and CalDAV sync.

**Compatibility**: Import automatically handles ICS files from Google Calendar, Outlook, Apple Calendar, Fastmail, Nextcloud, and any RFC 5545-compliant calendar application. Location and participant data is preserved during round-trip export/import.

## Timezone Handling

**Export**: Event times from your vault are converted to the selected timezone for the ICS file. The ICS file includes `X-WR-TIMEZONE` so external calendar apps display the correct local time.

**Import**: ICS event times are converted from the source timezone to your selected timezone and stored in frontmatter as local datetime strings.

**Available zones**: The timezone dropdown (used for ICS export/import and CalDAV account setup) covers a zone for every standard UTC offset from UTC−12 through UTC+14, including the half-hour and 45-minute offsets (e.g. UTC+3:30 Tehran, UTC+5:45 Kathmandu, UTC+12:45 Chatham). Each entry is a real IANA zone, so daylight-saving transitions are applied correctly — the `(UTC±N)` shown in each label is the zone's standard-time offset. `UTC` stays pinned at the top as the neutral default.

## Filtering Imports, Exports and Syncs

Every way events move in or out of your vault — **Export calendar as ICS**, **Import ICS file**, [CalDAV accounts](#caldav-integration) and [ICS URL subscriptions](#ics-url-subscriptions) — takes an optional **filter expression**. It uses exactly the same syntax and rules as the calendar's [expression filter](../organization/filtering#2-expression-filter-advanced-property-filter), so a rule you already use in a view works here unchanged:

```javascript
Category.includes('Work') && Status !== 'Cancelled'
```

Each of those modals has two fields:

- **Filter preset** — lists the target calendar's [filter presets](../organization/filtering#3-filter-presets-quick-access) with **Clear** first. Picking a preset copies its expression into the field below, and **Clear** empties it. Editing the preset later does not change what you saved here.
- **Filter expression** — the rule that decides what is kept. Leave it empty to keep everything.

What the expression is evaluated against:

| Where | Evaluated against |
|-------|-------------------|
| **Export** | Each note's frontmatter, the same as in the calendar view |
| **Import, CalDAV, ICS subscriptions** | The frontmatter the event is written with — the feed's title, times, `CATEGORIES`, `LOCATION`, participants and reminders mapped onto your calendar's property names |

For imports and syncs, categories that [auto-assignment](../organization/categories) would add are **not** visible to the filter — it sees only what the feed itself publishes, so every device reaches the same decision.

**On a sync**, the filter is saved with the account or subscription and applied every time:

- A remote event that does not match is never created.
- A note that was synced earlier and no longer matches — because the event changed, or because you narrowed the filter — is removed, exactly as if the event had been deleted on the server. Widening the filter brings the missing events in on the next sync.
- Changing a CalDAV account's filter makes its next sync re-read the whole calendar once instead of only the changes since the last sync, so events that did not change on the server are re-checked too.

**An invalid expression never filters everything out.** Export and import show the error and write nothing, and a sync fails with the error in its notification without creating, updating or removing any note. Fix the expression and sync again.

## Syncing and Vault Indexing

Both CalDAV accounts and ICS URL subscriptions decide what to create by comparing the remote calendar against the events they already track in your vault. That tracking list is rebuilt every time Prisma indexes the vault, so a sync **waits for indexing to finish** before it plans anything — otherwise it would create a duplicate note for every event it already had. Indexing counts a note only once Obsidian itself has cached it: on a slow startup, where Obsidian is still working through a large vault, Prisma waits until Obsidian has no note left to parse before scanning, and gives up only after a long stretch with no progress. Startup, auto-sync, and manual syncs therefore all see the complete tracking list, and nothing Prisma does on its own — syncing, generating recurring instances, marking past events done, cleaning up duplicate notes — writes to your vault before that point. A note Obsidian itself cannot parse is skipped with a console warning naming it.

### Several devices

Every device that has an account or subscription configured syncs it on its own — there is no coordination between devices, and the sync-token that tracks incremental changes is per device (see [Where the sync-token lives](#where-the-sync-token-lives)). Prisma derives each new note name from the remote event UID, so every device names the note the same way and sync never sees two copies. The default **Remote event UID** naming mode is under **Settings → Integrations**; choose **Creation time** there if filename timestamps are part of your workflow.

To sync each external calendar from only **one** device, choose **Reader** (Read-only mode under Settings → General) on the others. A Reader does not sync at all — it only shows the notes the Writer produces, and it never trashes anything. The role is device-local and never syncs with the vault. Everything else on the [Multiple devices and sync](./multi-device-sync.md) page applies to synced notes as well.

Manual ICS imports record each event's UID. Importing the same file again skips those events, and a later ICS URL subscription with the same UIDs adopts the existing notes. Notes created before UID-based naming keep their current names and remain tracked.

A synced note remembers which account or subscription created it. If that id no longer exists on the device you are syncing from — the plugin settings have not synced yet, or you removed and re-added the account — the current account adopts the note on its next sync and keeps updating and deleting it as usual. A note that belongs to *another* account still configured on the device is left to that account.

### Removing a synced event locally

Deleting a CalDAV or ICS subscription event from Prisma Calendar (via the calendar view, Gantt view, or batch selection) keeps it removed locally. Prisma saves the source event identity in the `prisma-deleted-events` section of `Prisma.md` inside your planning folder, so later syncs do not recreate that note. Undoing the deletion restores the note and allows its integration to sync it again. To bring back an older deletion, open `Prisma.md` and click **Restore** on its row in the deleted-events table; the next sync imports the event again. This only affects the local note; the remote event remains unchanged on the server or subscription feed.

Deletion history has no expiry. Undo keeps a newer restoration record so an older synced deletion does not suppress the restored event. Identical UIDs in another account, calendar or subscription remain independent. Batch deletion saves history together before removing the notes.

See [The Prisma.md Data File](./prisma-data-file.md) for storage details, shared planning folders, and vault synchronization guidance.

## CalDAV Integration

### Overview

CalDAV integration enables read-only synchronization from external CalDAV servers to Prisma Calendar. Connect your Fastmail, Nextcloud, iCloud, or any CalDAV-compatible calendar to automatically import events into Obsidian.

**Key Benefits**:
- Automatic one-way sync (server → Obsidian)
- Create Obsidian notes for external events
- Incremental sync using ETags for efficiency
- **Server-side deletions propagate to your vault** via RFC 6578 sync-tokens — removing an event on the server removes the note locally on the next sync
- Transparent fallback to full refetch when a stored sync-token is invalidated by the server
- No manual import/export required

**Important**: CalDAV sync is **read-only**. Events created or modified in Obsidian are not synced back to the CalDAV server.

### Setting Up CalDAV

:::info Secure Credential Storage
CalDAV passwords are stored in Obsidian's **SecretStorage**, not in `data.json`. Secrets are managed centrally by Obsidian and can be shared across plugins. Create secrets in **Settings → General → Manage secrets** before adding a CalDAV account.

**Recommended**: Use app-specific passwords instead of your main account password.
:::

#### Adding an Account

1. Create a secret in **Obsidian Settings → General → Manage secrets** containing your CalDAV password
2. Open **Prisma Calendar Settings → Integrations → CalDAV**
3. Click **"Add CalDAV account"**
4. Configure account details:
   - **Account name**: Display name (e.g., "Work Calendar")
   - **Server URL**: CalDAV server endpoint
   - **Auth method**: Basic or OAuth 2.0
   - **Username**: Your account username
   - **Password**: Select a secret from SecretStorage (use the dropdown picker)
   - **Timezone**: Timezone for event conversion
   - **Calendar icon** (optional): Icon/emoji to display on synced events (e.g., 📅, 🔄, ☁️)
5. Click **"Test connection"** to verify credentials
6. Click **"Save"**

![CalDAV Account Setup](/img/caldav_setup.png)

#### Selecting Calendars

After adding an account:
1. Click **"Select calendars"** for the account
2. Browse available calendars from the server
3. Check calendars you want to sync
4. Each account can sync multiple calendars to a single Prisma planning system

### Sync Configuration

Configure automatic synchronization behavior:

| Setting | Default | Description |
|---------|---------|-------------|
| **Allow auto-sync** | `true` | Enable periodic background syncing |
| **Sync on startup** | `true` | Sync when Obsidian starts |
| **Sync interval** | 15 minutes | How often to sync (1-1440 minutes) |
| **Show sync notifications** | `true` | Display sync status messages |
| **Integration event color** | Purple | Color applied to CalDAV-synced events. Clear to use [color rules](../organization/color-rules) instead |
| **Calendar icon** | None | Optional icon/emoji displayed on synced events to identify the source calendar |

**Manual Sync**: Use **"Sync now"** button in CalDAV settings to trigger immediate synchronization.

**Deleting an Account**: When deleting an account with synced events, you'll be prompted to choose whether to also delete the synced event notes. If you choose to delete events, a progress modal shows deletion progress with per-file status updates.

**Calendar Icons**: When you set an icon for a CalDAV account, it appears in the top-right corner of all events synced from that calendar. This makes it easy to visually identify which external calendar each event came from. Icons use the same marker system as recurring events and holidays.

### How CalDAV Sync Works

Every sync first waits for vault indexing to complete — see [Syncing and Vault Indexing](#syncing-and-vault-indexing).

#### Initial Sync

1. Fetches all events from selected calendars
2. For each event:
   - Creates markdown note in calendar's folder
   - Generates [Zettel ID](../management/zettelid-naming) for conflict-free filename
   - Populates frontmatter with event data
   - Adds CalDAV metadata for tracking
3. Stores a **sync-token** returned by the server — future syncs only fetch changes since this cursor

#### Incremental Updates

On subsequent syncs (RFC 6578 `sync-collection`):
1. Sends the stored sync-token to the server
2. Server returns only the delta: created, updated, and deleted events since the token
3. **ETag comparison** on updated events: skips frontmatter rewrites when nothing changed
4. **Server-reported deletions**: the local note for each tombstoned event is moved to trash and removed from the tracking index
5. Stores the new sync-token for the next run

Renames are handled transparently — a title change on the server renames the local file while preserving its Zettel ID.

#### Sync-Token Invalidation Recovery

If the server expires or rejects the stored sync-token (common on iCloud / Nextcloud after long offline periods, major server upgrades, or user-initiated cache resets), Prisma detects the error signal, clears the stored token, and falls back to a **full refetch**. The full refetch intentionally does **not** propagate deletions (absence from a refetch is not a reliable delete signal); the next successful sync will again store a fresh token and resume incremental delete tracking.

This recovery is automatic — no user action required — and surfaces a single console warning so you can audit recoveries in the dev tools if needed.

#### Where the Sync-Token Lives

The sync-token is a **per-device** cursor — each machine you open the vault on tracks its own view of the server. Tokens are stored in the browser's `localStorage` (keyed by account ID + calendar URL), **not** in `data.json`, so they do not replicate across devices via iCloud / Syncthing / OneDrive / git. If tokens roamed with the vault, device B would unknowingly present device A's cursor and silently miss every change that happened between the two syncs.

Losing localStorage (incognito mode, manual clear) triggers a single free full refetch on the next sync — never data loss.

#### Event Metadata

Synced events include CalDAV tracking in frontmatter:
- `accountId`: Which CalDAV account manages this event
- `calendarHref`: Source calendar URL
- `objectHref`: Specific event resource URL
- `etag`: Version tag for change detection
- `uid`: iCalendar unique identifier
- `lastModified`: When event was last changed on server

### Visual Integration

CalDAV-synced events display with a custom color:
1. Open **Settings → Integrations → CalDAV**
2. Set **"Integration event color"** (default: purple `#8b5cf6`)
3. Calendar immediately updates all CalDAV events

To disable the integration color and let synced events use your normal [color rules](../organization/color-rules), click **"Clear"** next to the color picker. You can re-enable it at any time by picking a new color.

**Color Priority**: When set, CalDAV integration color overrides other [color rules](../organization/color-rules). When cleared, synced events follow the same color resolution as all other events.

### Title Changes and File Renaming

When an event title changes on the CalDAV server:
- Prisma detects title change via ETag
- Renames file with preserved [Zettel ID](../management/zettelid-naming)
- Updates frontmatter automatically

**Example**: `Team Meeting - 20250115140000.md` → `Weekly Standup - 20250115140000.md`

## ICS URL Subscriptions

### Overview

ICS URL subscriptions enable read-only synchronization from public ICS URLs to Prisma Calendar. Subscribe to Outlook, Google Calendar, or any service that provides a public `.ics` URL to automatically import events into Obsidian.

**Key Benefits**:
- Automatic one-way sync (URL → Obsidian)
- Create Obsidian notes for external events
- Full sync with deletions — events removed from the source are deleted locally
- No authentication needed — works with public sharing links

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video
    controls
    autoPlay
    loop
    muted
    playsInline
    style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}
  >
    <source src={useBaseUrl("/video/GoogleCalendarIntegration.webm")} type="video/webm" />
    Your browser does not support the video tag.
  </video>
</div>

### Setting Up ICS Subscriptions

:::info Secure URL Storage
ICS subscription URLs (which often contain embedded auth tokens) are stored in Obsidian's **SecretStorage**, not in `data.json`. Create a secret containing the full ICS URL in **Settings → General → Manage secrets** before adding a subscription.
:::

#### Adding a Subscription

1. Create a secret in **Obsidian Settings → General → Manage secrets** containing the full ICS URL. Paste the link exactly as your calendar gives it — `https://` and `webcal://` links both work (Apple Calendar, iCloud and Outlook share `webcal://` links; Prisma fetches them over `https://`)
2. Open **Prisma Calendar Settings → Integrations → ICS URL Subscriptions**
3. Click **"Add subscription"**
4. Configure subscription details:
   - **Subscription name**: Display name (e.g., "Work Calendar")
   - **ICS URL**: Select a secret from SecretStorage containing the `.ics` URL (use the dropdown picker)
   - **Sync interval**: How often to sync (1-1440 minutes, default: 60)
   - **Timezone**: Timezone for event conversion
   - **Calendar icon** (optional): Icon/emoji to display on synced events (e.g., 📅, 🔄, ☁️)
5. Click **"Test URL"** to verify the URL and preview event count
6. Click **"Add subscription"** to save

### Sync Configuration

Configure automatic synchronization behavior:

| Setting | Default | Description |
|---------|---------|-------------|
| **Allow auto-sync** | `true` | Enable periodic background syncing |
| **Sync on startup** | `true` | Sync when Obsidian starts |
| **Sync interval** | 60 minutes | How often to sync (per subscription) |
| **Show sync notifications** | `true` | Display sync status messages |
| **Integration event color** | Purple | Color applied to ICS subscription-synced events. Clear to use [color rules](../organization/color-rules) instead |
| **Calendar icon** | None | Optional icon/emoji displayed on synced events to identify the source calendar |

**Manual Sync**: Use **"Sync now"** button in subscription settings or run the **"Prisma Calendar: Sync ICS subscriptions"** command.

**Calendar Icons**: When you set an icon for an ICS subscription, it appears in the top-right corner of all events synced from that subscription. This makes it easy to visually identify which external calendar each event came from. Icons use the same marker system as recurring events and holidays.

### How ICS URL Sync Works

Every sync first waits for vault indexing to complete — see [Syncing and Vault Indexing](#syncing-and-vault-indexing).

#### Sync Process

1. Fetches the ICS file from the URL
2. Parses events from the ICS content
3. For each event (identified by UID):
   - **New event**: Creates markdown note with event data and sync metadata
   - **Changed event** (lastModified differs): Updates frontmatter, renames file if title changed
   - **Unchanged event**: Skipped for efficiency
4. **Deleted events**: Events present locally but missing from the remote ICS are removed cleanly, even when background metadata updates are in-flight

#### Event Metadata

Synced events include ICS subscription tracking in frontmatter:
- `subscriptionId`: Which subscription manages this event
- `uid`: iCalendar unique identifier
- `lastModified`: When event was last changed on the source

Every value comes from the remote event or the account, never from the device or the clock, so two devices syncing the same event write identical metadata.

### Deleting a Subscription

When deleting a subscription that has synced events, you'll be prompted to choose:
- **Delete subscription and events**: Removes the subscription and all locally synced event notes. A progress modal shows deletion progress with per-file status updates.
- **Delete subscription only**: Removes the subscription but keeps the synced notes in your vault

## Related Features

- [Event Skipping](../events/event-skipping) - Hide events without deleting
- [Multiple Planning Systems](../calendar/multiple-calendars) - Manage separate planning systems
- [Notifications](../management/notifications) - Configure event reminders
