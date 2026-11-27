import type { SidebarTabContext, SidebarTabRender } from "@real1ty/obsidian-plugins";
import type { WorkspaceLeaf } from "obsidian";
import { createElement, type ComponentType } from "react";
import type { Observable } from "rxjs";

import { useObservable } from "./hooks/reactive/use-observable";
import { renderReactInline, type RenderReactInlineOptions } from "./react-inline";

export interface SidebarTabProps {
	/** The main-area context the tab is showing for; re-renders as it changes. */
	context: SidebarTabContext;
	/** The sidebar leaf hosting the tab. */
	leaf: WorkspaceLeaf;
	/**
	 * Emits when the user navigated to the tab on purpose (its `Show` command) —
	 * subscribe with `useSubscription` to move focus to the tab's primary input.
	 */
	focus$: Observable<void>;
}

/**
 * Adapt a React component into a `SidebarTabDefinition.render`: mounted with
 * the plugin's provider stack when the tab opens, re-rendered on every context
 * change, unmounted when the registry removes the tab.
 * See [[knowledge-contextual-sidebar-tabs]].
 */
export function reactSidebarTab(
	Component: ComponentType<SidebarTabProps>,
	options?: RenderReactInlineOptions
): SidebarTabRender {
	return (el, ctx) => {
		function SidebarTabHost() {
			const context = useObservable(ctx.context$, ctx.context);
			return createElement(Component, { context, leaf: ctx.leaf, focus$: ctx.focus$ });
		}
		return renderReactInline(el, createElement(SidebarTabHost), ctx.app, options);
	};
}
