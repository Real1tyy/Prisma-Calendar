import type { App, TFile, View, WorkspaceLeaf } from "obsidian";
import type { Observable } from "rxjs";

export type SidebarSide = "left" | "right";

/** Where an existing tab leaf currently lives; `main` = the user dragged it out of a sidebar. */
export type LeafLocation = SidebarSide | "main";

/**
 * What the user is looking at in the **main area** — never a sidebar leaf, so
 * focusing a managed tab doesn't change the context that put it there.
 */
export interface SidebarTabContext {
	app: App;
	leaf: WorkspaceLeaf | null;
	view: View | null;
	/** `leaf.view.getViewType()`, or `null` with no main-area leaf. */
	viewType: string | null;
	/** The file the main-area view shows, when it shows one. */
	file: TFile | null;
}

export type SidebarTabMatcher = (context: SidebarTabContext) => boolean;

export type Reactive<T> = T | Observable<T>;

export interface SidebarTabRenderContext {
	app: App;
	/** The sidebar leaf hosting this tab. */
	leaf: WorkspaceLeaf;
	/** The current main-area context. Emits on subscribe and on every change while the tab stays matched. */
	context$: Observable<SidebarTabContext>;
	/** Snapshot of `context$`. */
	readonly context: SidebarTabContext;
	/**
	 * Emits when the user explicitly navigated to this tab (its "Show" command or
	 * `handle.focus()`) — the cue to move keyboard focus inside the tab. A request
	 * made before the content subscribed is delivered on subscribe. Never emits
	 * for an automatic appearance.
	 */
	focus$: Observable<void>;
}

export type SidebarTabRender = (el: HTMLElement, ctx: SidebarTabRenderContext) => (() => void) | undefined;

export interface SidebarTabDefinition {
	/**
	 * Unique within the plugin. The leaf's view type is `<plugin id>-<id>` and
	 * the auto-registered command id is `show-<id>` — keep it stable, users bind
	 * hotkeys to it.
	 */
	id: string;
	/** Tab tooltip and the source of the `Show <title>` command name; both follow it live. */
	title: Reactive<string>;
	icon: string;
	side: Reactive<SidebarSide>;
	/** When the tab applies. Build it from `./matchers`. */
	when: SidebarTabMatcher;
	/** Off removes the tab regardless of `when`. Defaults to `true`. */
	enabled?: Reactive<boolean>;
	/** Re-evaluate `when` on every emission — for rules that read settings through getters. */
	refresh$?: Observable<unknown>;
	/** Space-separated classes for the tab's content element. */
	cls?: string;
	render: SidebarTabRender;
}

export interface SidebarTabFocusOptions {
	/** Emit `focus$` so the content takes focus. Default: true. */
	takeFocus?: boolean;
}

export interface SidebarTabHandle {
	readonly viewType: string;
	/** The auto-registered command's id, un-prefixed (`show-<id>`). */
	readonly commandId: string;
	/** Re-evaluate this tab now (e.g. after a rule input changed outside any observable). */
	refresh(): void;
	/**
	 * Navigate to the tab, as its `Show` command does: undo a manual close,
	 * expand a collapsed sidebar, select the tab, and emit `focus$`. A no-op when
	 * the tab is already on screen or its rule doesn't match. `takeFocus: false`
	 * reveals without emitting `focus$` — for opening the tab mid-gesture, where a
	 * focused input would pop a phone keyboard over the drop target.
	 */
	focus(options?: SidebarTabFocusOptions): Promise<void>;
	/** Collapse the sidebar holding the tab. A no-op when the tab isn't on screen in a sidebar. */
	collapse(): void;
	/** Remove the tab and its command and stop managing it. Idempotent. */
	unregister(): void;
}
