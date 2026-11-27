---
sidebar_label: Reflection
---

# Reflection

The **Reflection** tab shows your events one at a time — the whole note, not just a tile — so you can read back what you did, what you ran into and what you learned. It's for the end of a day you've recorded in your calendar: whether you keep personal notes in each event's body or just give your events clear titles, you step through them in order and read them one by one, without the rest of the calendar in the way.

## What each event shows

- **Title**, with its icon. The pencil next to it turns the title into a text field: **Enter** or clicking away saves, **Escape** cancels. The new name goes to your title property when one is configured; otherwise the note itself is renamed, keeping its ID. The arrow icon opens the note.
- **Time**, large and right under the title: start and end for a timed event, with the duration beside it; the date or date range for an all-day event. On a phone the title and time are centred.
- **Categories**, each marked with its category color.
- **Properties**: exactly the properties the calendar tile shows for this event — your display properties for timed or all-day events (Settings → Properties), in the same order, including ones like **Location** or **Participants**. They sit side by side when there is room.
- **Other properties**: every remaining non-empty property that isn't one Prisma manages itself, laid out the same way.
- **The note**, below a divider: its body in Obsidian's own editor, so you can read and write it right here — headings, lists, callouts and links render as you type, just like in the note, with your Vim key bindings if you use them. What you write is saved to the note automatically a moment after you stop typing; the frontmatter is never touched. A small **Markdown / Raw** switch above the body shows the plain text when you want it; it always opens on **Markdown**.

Both property sections fold open and closed from their headings, each showing how many properties it holds. **Properties** starts open and **Other properties** starts closed; change either in **Settings → Calendar → Views → Reflection tab: collapse properties / collapse other properties**. Opening or closing a section in the tab lasts while the view is open, so it stays the way you left it as you step from event to event.

Only events with their own note appear. Recurring occurrences that haven't been turned into a note, holidays and virtual events are left out, as are skipped events.

## Navigating

- **Previous / Next** buttons at the bottom move to the previous or next event; the counter between them shows where you are, like `2 / 6`.
- **← / →** do the same on desktop once you've clicked anywhere inside the tab — except while you're typing in the title or the notes, where they move the cursor.
- **Swipe** left for the next event and right for the previous one on a phone or tablet, anywhere on the event except inside the note itself — there a swipe is left to the editor, so selecting text never jumps to another event. A swipe that starts at the very edge of the screen still opens Obsidian's sidebars.
- Moving past the last event of a day continues with the next day's first event, and moving back from the first goes to the previous day's last event — so you can skim a whole week without leaving the tab. A day with nothing to show says so, and the buttons keep moving past it.
- The day controls at the top jump a whole day back or forward, **Today** returns to today, and the date picker next to the day's name jumps straight to any day.

The tab opens where your calendar is. When the day, week or month the calendar shows includes today, it opens on today; otherwise it opens on the first event of that range (among the events the **Timed / All-day / Both** switch includes), or on the range's first day when it has none. Move the calendar to another day, week or month and Reflection follows the next time you open it; switch tabs without moving the calendar and it stays on the event you were reading. Until the calendar has been shown, it opens on today.

## Choosing which events to include

The **Timed / All-day / Both** switch narrows the events you step through:

| Choice | Steps through |
|---|---|
| **Both** | every event of the day, all-day events first |
| **Timed** | only events with a start and end time |
| **All-day** | only all-day events |

If the event you're reading is still included after switching, it stays on screen.

The switch only lasts while the calendar view is open — close and reopen it and the tab starts from your default again. Set that default per calendar in **Settings → Calendar → Views → Reflection tab: default events** (Both unless you change it). If you mostly reflect on timed events, set it to **Timed** once and the tab always opens that way.

## On mobile

All controls are buttons sized for touch. At phone width the top of the tab is one row: **‹‹**, the day, **››**, **Today** and a filter button. The **Timed / All-day / Both** switch is folded away to leave room for the note; tap the filter button to show it across the full width below, and tap it again to fold it. While the switch is set to **Timed** or **All-day**, the filter button is highlighted, so a folded filter never hides events without you noticing. The day shows in short form (like `Tue, Nov 24`); tap it to pick any day with your phone's date picker. The note scrolls on its own, and the **Previous / Next** bar stays at the bottom of the screen.

On the phone and tablet apps, every Prisma text field — the note's **Raw** view, the title while you rename it, event titles in the event and session modals — shows a round keyboard button above the on-screen keyboard while you type; tap it to hide the keyboard. In the **Markdown** view, Obsidian's own editor toolbar has the same button.

## Showing the tab

The tab is visible by default and sits right after **Dual Daily**. If you've already reordered or hidden tabs, your layout is kept and **Reflection** is added at the end of your tab bar — move or hide it like any other tab from the tab manager (see [Tabbed Views](./tabbed-views.md#new-tabs-in-a-customized-tab-bar)). On a narrow pane it may sit in the **⋯** overflow menu at the end of the bar.
