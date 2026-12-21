# Calendar

:::info Pro Feature
The Programmatic API requires [Prisma Calendar Pro](../../free-vs-pro.md).
:::

## `getCalendarInfo(input?)`

Returns metadata about a specific calendar.

**Input:**

| Property     | Type   | Required | Description        |
| ------------ | ------ | -------- | ------------------ |
| `calendarId` | string | no       | Target calendar ID |

**Returns:** `PrismaCalendarInfo | null`

**Example:**

```javascript
const info = window.PrismaCalendar.getCalendarInfo();
console.log(`${info.name}: ${info.eventCount} events`);
```

## `listCalendars()`

Returns metadata for all configured calendars.

**Returns:** `PrismaCalendarInfo[]`

**Example:**

```javascript
const calendars = window.PrismaCalendar.listCalendars();
calendars.forEach(c => console.log(`${c.name} (${c.calendarId}): ${c.eventCount} events`));
```

## Calendar info shape

| Property             | Type    | Description                    |
| -------------------- | ------- | ------------------------------ |
| `calendarId`         | string  | Calendar identifier            |
| `name`               | string  | Display name                   |
| `directory`          | string  | Vault directory for events     |
| `enabled`            | boolean | Whether the calendar is active |
| `eventCount`         | number  | Number of tracked events       |
| `untrackedEventCount`| number  | Number of untracked events     |

## `refreshCalendar(input?)`

Forces a full re-index of the calendar. Clears all caches and rebuilds from disk.

**Input:**

| Property     | Type   | Required | Description        |
| ------------ | ------ | -------- | ------------------ |
| `calendarId` | string | no       | Target calendar ID |

**Example:**

```javascript
window.PrismaCalendar.refreshCalendar();
```

## `normalizePropertyOrder(input?)`

Does what the **Normalize property order** command does, without its confirmation window: every event file, in every calendar, whose Prisma properties are out of the configured order is rewritten into that order. Only Prisma's own properties move — your other keys keep their values and their order relative to each other. Run it on one device and let sync carry the result to the others. If any file cannot be rewritten, Obsidian shows a notice with the count.

**Input:**

| Property | Type    | Required | Description                                                    |
| -------- | ------- | -------- | -------------------------------------------------------------- |
| `dryRun` | boolean | no       | List the files that would change without writing. Default: `false` |

**Returns:**

| Property    | Type     | Description                                         |
| ----------- | -------- | --------------------------------------------------- |
| `filePaths` | string[] | Files whose property order differs from the setting |
| `updated`   | number   | Files rewritten (always `0` on a dry run)           |
| `failed`    | number   | Files that could not be rewritten (details in the console) |

**Example:**

```javascript
const preview = await window.PrismaCalendar.normalizePropertyOrder({ dryRun: true });
console.log(`${preview.filePaths.length} file(s) out of order`);
if (preview.filePaths.length > 0) await window.PrismaCalendar.normalizePropertyOrder();
```
