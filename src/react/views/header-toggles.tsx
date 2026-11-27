import { useMobileCollapse } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";

import { cls, CSS_PREFIX, tid } from "../../constants";

/** Whether the view's tab row is folded away on a phone, shared by every tab. */
export const TAB_BAR_COLLAPSE_STORAGE_KEY = `${CSS_PREFIX}tab-bar-collapsed`;

/** Whether the Heatmap, Timeline and Gantt filter bars are folded away on a phone. */
export const VIEW_FILTERS_COLLAPSE_STORAGE_KEY = `${CSS_PREFIX}view-filters-collapsed`;

/**
 * The phone view header's Tabs toggle, on every tab. The tab bar reads the same flag, so
 * both always agree. Renders nothing above the mobile breakpoint.
 * See [[knowledge-collapsible-mobile-chrome-tab-bar-and-calendar-header]].
 */
export const HeaderTabsToggle = memo(function HeaderTabsToggle() {
	const { isMobile, collapsed, toggle } = useMobileCollapse({ storageKey: TAB_BAR_COLLAPSE_STORAGE_KEY });
	if (!isMobile) return null;

	return (
		<button
			type="button"
			className={`${cls("header-toggle")} ${cls("header-tabs-toggle")}`}
			aria-expanded={!collapsed}
			aria-label={collapsed ? "Show tabs" : "Hide tabs"}
			data-testid={tid("header-tabs-toggle")}
			onClick={toggle}
		>
			Tabs
		</button>
	);
});

/**
 * The phone view header's ▾/▴ for the tabs whose toolbar carries a filter bar (Heatmap,
 * Timeline, Gantt): the same fold as the calendar's header chevron. CSS shows it only
 * while such a tab is visible; `FilterBar` hides itself from the same flag.
 */
export const HeaderFiltersToggle = memo(function HeaderFiltersToggle() {
	const { isMobile, collapsed, toggle } = useMobileCollapse({ storageKey: VIEW_FILTERS_COLLAPSE_STORAGE_KEY });
	if (!isMobile) return null;

	return (
		<button
			type="button"
			className={`${cls("header-toggle")} ${cls("header-filters-toggle")}`}
			aria-expanded={!collapsed}
			aria-label={collapsed ? "Show filters" : "Hide filters"}
			data-testid={tid("header-filters-toggle")}
			onClick={toggle}
		>
			{collapsed ? "▾" : "▴"}
		</button>
	);
});
