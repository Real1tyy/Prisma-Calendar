### Improved

- **All-day duration in days**: The event modal's all-day mode has a **Duration (days)** field with − / + buttons, so you can lengthen or shorten a multi-day event without opening the date picker. It follows the existing **Show duration field in event modal** setting.

### Fixed

- Changing an all-day event's start day in the event modal now always moves its end day too, keeping the event's length. Before, an existing event's end day stayed put, so a single-day event moved later could end before it started.
- Saving an all-day event whose end day is before its start day is refused with a notice, and the end day field is outlined in red, instead of the end day being silently dropped and the event saved as a single day.
