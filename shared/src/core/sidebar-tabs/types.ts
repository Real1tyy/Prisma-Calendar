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
}

export type SidebarTabRender = (el: HTMLElement, ctx: SidebarTabRenderContext) => (() => void) | undefined;

export interface SidebarTabDefinition {
	/** Unique within the plugin; the leaf's view type is `<plugin id>-<id>`. */
	id: string;
	title: Reactive<string>;
	icon: string;
	side: Reactive<SidebarSide>;
	/** When the tab applies. Build it from `./matchers`. */
	when: SidebarTabMatcher;
	/** Off removes the tab regardless of `when`. Defaults to `true`. */
	enabled?: Reactive<boolean>;
	/** Re-evaluate `when` on every emission — for rules that read settings through getters. */
	refresh$?: Observable<unknown>;
	/**
	 * Select the tab in its sidebar when it appears. Defaults to `true`. Never
	 * expands a collapsed sidebar or opens a mobile drawer.
	 */
	reveal?: boolean;
	/** Space-separated classes for the tab's content element. */
	cls?: string;
	render: SidebarTabRender;
}

export interface SidebarTabHandle {
	readonly viewType: string;
	/** Re-evaluate this tab now (e.g. after a rule input changed outside any observable). */
	refresh(): void;
	/**
	 * Bring the tab to the front once pending passes settle, expanding its
	 * sidebar if collapsed. For explicit user actions (a "show panel" command) —
	 * automatic appearance never expands a sidebar. No-op while the tab isn't shown.
	 */
	reveal(): Promise<void>;
	/** Remove the tab and stop managing it. Idempotent. */
	unregister(): void;
}
