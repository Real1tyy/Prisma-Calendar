# Header Actions

import useBaseUrl from "@docusaurus/useBaseUrl";

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video controls autoPlay loop muted playsInline style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}>
    <source src={useBaseUrl("/video/PageHeaderActions.webm")} type="video/webm" />
    <source src={useBaseUrl("/video/PageHeaderActions.mp4")} type="video/mp4" />
    Your browser does not support the video tag.
  </video>
</div>

Header actions are customizable shortcut buttons in the view header of your Prisma Calendar tab. They give you one-click access to any calendar command without memorizing hotkeys or navigating menus.

## Managing Header Actions

<div className="video-container" style={{"textAlign": "center", "marginBottom": "2em"}}>
  <video controls autoPlay loop muted playsInline style={{"width": "100%", "maxWidth": "800px", "borderRadius": "8px"}}>
    <source src={useBaseUrl("/video/PageHeaderActionsManagement.webm")} type="video/webm" />
    <source src={useBaseUrl("/video/PageHeaderActionsManagement.mp4")} type="video/mp4" />
    Your browser does not support the video tag.
  </video>
</div>

Every aspect of header actions is fully customizable and all changes are persisted per calendar. You can rename actions, change their icons and colors, reorder them via drag-and-drop or arrow buttons, show or hide individual actions, and search through the full list to find exactly what you need.

## How It Works

When you open a Prisma Calendar view, the header bar displays a row of icon buttons. Each button triggers the same command as its corresponding [hotkey](../advanced/hotkeys.md) — every command registered by Prisma Calendar is available as a header action.

By default, a set of commonly used actions is shown — including event creation, navigation, search, statistics, category highlighting, undo/redo, refresh, opening the Prisma data file, and AI chat. The remaining actions are hidden but can be enabled at any time.

The row is responsive at every pane size — on desktop and mobile alike it shows only as many icons as fit the available width and keeps the **Manage** gear anchored at the top-right so it's always reachable. It re-packs live as you resize the pane or reorder, add, or remove actions, so an action you move into range appears immediately.

When more actions are enabled than fit the current width, the ones that don't fit collapse into a **More actions** (⋯) menu that appears just before the **Manage** gear. Click it to see the trimmed actions and run any of them — so an action is never stranded off-screen, no matter how narrow the pane. Widen the pane (or reorder a buried action toward the front) and it returns to the bar.

Header action state is persisted **per planning system** — each planning system remembers its own header configuration independently.

## Managing Actions

Click the **gear icon** (⚙) at the right end of the header bar to open the **Manage Header Actions** modal. From here you can:

### Search

A search bar at the top of the modal lets you quickly find any action by typing part of its name. Matching actions show their full edit controls (rename, icon, color, visibility toggle). Ordering controls are hidden while searching — clear the search to reorder.

### Show and Hide

Each action has an **eye toggle**. Click it to show or hide the action in the header. Hidden actions appear dimmed in the manager but remain available to re-enable at any time.

### Reorder

Drag actions using the **grip handle** (⠿) on the left, or use the **up/down arrow buttons** to nudge actions one position at a time. The order in the manager matches the left-to-right order in the header.

### Rename

Click the **pencil icon** on any action to change its display label. The custom label appears as the button tooltip on hover. Renaming only affects the display — the underlying command is unchanged.

### Change Icon

In the edit form (opened via the pencil icon), click the icon picker to choose from Obsidian's full icon set. The new icon replaces the default on that header button.

### Change Color

Use the color picker in the edit form to assign a custom color to any button. Useful for visually grouping related actions (e.g., statistics in one color, batch operations in another).

### Toggle Settings Button

The "Show settings button" toggle at the top controls whether the gear icon itself is visible. If hidden, you can still access the manager via the command palette: **Prisma Calendar: Toggle page header settings**.

### Reset to Defaults

Next to the "Show settings button" toggle there's a **Reset to defaults** button. Click it and confirm in the dialog to restore the default header actions — order, visibility, renames, icon overrides, and color overrides are all cleared in one shot. The confirmation prompt protects you from accidentally wiping out your customizations.

## Persistence

All customizations — visible actions, order, renames, icon and color overrides — save automatically to your calendar's settings. Use the **Reset to defaults** button at the top of the manager to roll everything back to the shipped defaults.
