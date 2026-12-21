### Fixed

- **Recurring instances disappearing after switching the series to all-day**: switching a recurring source from timed to all-day used to leave its future instances with their times stripped but still marked as timed, a zero-length event the calendar drew nowhere and could mark done on its own day. Future instances now become proper all-day events on their own dates, and switching back to timed gives them the source's start and end time again. See [Recurring Events — Time Propagation](./features/events/recurring-dsl.md#time-propagation).
