# Import & Export

:::info Pro Feature
The Programmatic API requires [Prisma Calendar Pro](../../free-vs-pro.md).
:::

These actions do what the **Export calendar as .ics** and **Import .ics file** commands do, without opening a window. Use them from a script that runs on its own (a scheduled job, a Python script driving the Obsidian CLI, a Templater or QuickAdd macro): each one waits until the work is finished and tells you what happened.

## `exportCalendarICS(input?)`

Writes a calendar's events to an `.ics` file in the calendar's export folder (**Export folder** in Settings → Integrations, `Prisma-Exports` by default), exactly like the export window does.

**Input:**

| Property           | Type    | Required | Description                                                                                                        |
| ------------------ | ------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `calendarId`       | string  | no       | Target calendar ID                                                                                                 |
| `timezone`         | string  | no       | IANA timezone for the exported times, e.g. `Europe/Athens`. Default: `UTC`                                         |
| `excludeSkipped`   | boolean | no       | Leave out skipped events. Default: `true`                                                                          |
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
  filterExpression: "Category.includes('Work')",
});
if (result.success) console.log(`Exported ${result.eventCount} events to ${result.filePath}`);
else console.warn(result.error);
```

**URL:**

```
obsidian://prisma-calendar?call=exportCalendarICS&calendarId=default&timezone=Europe/Athens
```

### From a script outside Obsidian

A Python (or any other) script starts the export by opening the URL; Obsidian must be running. The URL route returns nothing to the script, so look for the new file in the export folder:

```python
import webbrowser
from urllib.parse import urlencode

params = urlencode({"call": "exportCalendarICS", "calendarId": "default", "timezone": "Europe/Athens"})
webbrowser.open(f"obsidian://prisma-calendar?{params}")
```

When the script needs the result (`filePath`, `eventCount`, `error`), call `window.PrismaCalendar.exportCalendarICS` from inside Obsidian instead — a Templater or QuickAdd script, or a plugin.
