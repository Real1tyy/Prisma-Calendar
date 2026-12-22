# Import & Export

:::info Pro Feature
The Programmatic API requires [Prisma Calendar Pro](../../free-vs-pro.md).
:::

These actions do what the **Export calendar as .ics** and **Import .ics file** commands do, without opening a window. Use them from a script that runs on its own (a scheduled job, a Python script driving the Obsidian CLI, a Templater or QuickAdd macro): each one waits until the work is finished and tells you what happened. When a run fails, Obsidian also shows a notice with the reason, so a run started from a URL never fails silently; a successful run shows nothing.

## `exportCalendarICS(input?)`

Writes a calendar's events to an `.ics` file in the calendar's export folder (**Export folder** in Settings → Integrations, `Prisma-Exports` by default), exactly like the export window does.

**Input:**

| Property           | Type    | Required | Description                                                                                                        |
| ------------------ | ------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `calendarId`       | string  | no       | Target calendar ID                                                                                                 |
| `timezone`         | string  | no       | IANA timezone for the exported times, e.g. `Europe/Athens`. Default: `UTC`                                         |
| `excludeSkipped`   | boolean | no       | Leave out skipped events. Default: `true`                                                                          |
| `timeRange`        | string  | no       | Narrow exported events to `"all"`, `"today"`, `"this-week"`, `"this-month"`, `"next-7-days"`, or `"next-30-days"`. Default: `"all"` |
| `startDate`        | string  | no       | Inclusive start date (`YYYY-MM-DD`) for custom date-range filtering; overrides `timeRange` when set                |
| `endDate`          | string  | no       | Inclusive end date (`YYYY-MM-DD`) for custom date-range filtering; overrides `timeRange` when set                  |
| `filterExpression` | string  | no       | Export only events whose frontmatter matches, using the same [expression syntax](../../organization/filtering.md) as the calendar's filter |

**Returns:**

| Property     | Type           | Description                                                        |
| ------------ | -------------- | ------------------------------------------------------------------ |
| `success`    | boolean        | `true` when the file was written                                   |
| `filePath`   | string \| null | Vault path of the written `.ics`, or `null` when nothing was written |
| `eventCount` | number         | How many events were exported                                      |
| `error`      | string \| null | Why nothing was written: no matching events, an invalid filter, an unknown calendar |

**Example:**

```javascript
const result = await window.PrismaCalendar.exportCalendarICS({
  calendarId: "default",
  timezone: "Europe/Athens",
  timeRange: "this-week",
  filterExpression: "Category.includes('Work')",
});
if (result.success) console.log(`Exported ${result.eventCount} events to ${result.filePath}`);
else console.warn(result.error);
```

**URL:**

```
obsidian://prisma-calendar?call=exportCalendarICS&calendarId=default&timezone=Europe/Athens&timeRange=this-week
```

### From a script outside Obsidian

A Python (or any other) script starts the export by opening the URL; Obsidian must be running. The URL route returns nothing to the script: look for the new file in the export folder, and if the export fails, Obsidian shows a notice saying why:

```python
import webbrowser
from urllib.parse import urlencode

params = urlencode({"call": "exportCalendarICS", "calendarId": "default", "timezone": "Europe/Athens"})
webbrowser.open(f"obsidian://prisma-calendar?{params}")
```

When the script needs the result (`filePath`, `eventCount`, `error`), call `window.PrismaCalendar.exportCalendarICS` from inside Obsidian instead — a Templater or QuickAdd script, or a plugin.

## `importCalendarICS(input)`

Creates an event note for each event in an `.ics` file, exactly like the import window does. Events already in the calendar — from an earlier import, a CalDAV account or an ICS subscription, matched by their UID — are skipped, so running the same import twice never duplicates anything.

**Input:** pass exactly one of `filePath` or `content`.

| Property           | Type   | Required | Description                                                                                                        |
| ------------------ | ------ | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `calendarId`       | string | no       | Target calendar ID                                                                                                 |
| `filePath`         | string | one of   | Vault path of the `.ics` file, e.g. `Inbox/work.ics`                                                               |
| `content`          | string | one of   | The `.ics` text itself                                                                                             |
| `timezone`         | string | no       | IANA timezone the event times are converted to, e.g. `Europe/Athens`. Default: `UTC`                               |
| `filterExpression` | string | no       | Import only events whose resulting frontmatter matches, using the same [expression syntax](../../organization/filtering.md) as the calendar's filter |

**Returns:**

| Property   | Type           | Description                                                                          |
| ---------- | -------------- | ------------------------------------------------------------------------------------ |
| `success`  | boolean        | `true` when every matching event was imported or already present                     |
| `imported` | number         | Event notes created                                                                  |
| `failed`   | number         | Events that could not be written (details in the console)                            |
| `skipped`  | number         | Events already in the calendar                                                       |
| `error`    | string \| null | Why the import did not run, or how many events failed                                |

**Example:**

```javascript
const result = await window.PrismaCalendar.importCalendarICS({ filePath: "Inbox/work.ics", timezone: "Europe/Athens" });
console.log(`${result.imported} imported, ${result.skipped} already there`);
```

**URL:**

```
obsidian://prisma-calendar?call=importCalendarICS&filePath=Inbox/work.ics
```

Use `filePath` from a URL: a whole `.ics` file in `content` makes a very long URL.
