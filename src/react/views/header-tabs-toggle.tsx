import { useMobileTabBarCollapse } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";

import { cls, CSS_PREFIX, tid } from "../../constants";

/** The one flag behind every Tabs toggle in the view: this one, and the calendar toolbar's. */
export const TAB_BAR_COLLAPSE_STORAGE_KEY = `${CSS_PREFIX}tab-bar-collapsed`;

/**
 * The phone header's Tabs toggle for the tabs other than the calendar, which have no
 * toolbar of their own to carry one. CSS shows it only while such a tab is visible, in
 * place of the capacity readout. Renders nothing above the mobile breakpoint.
 */
export const HeaderTabsToggle = memo(function HeaderTabsToggle() {
	const { isMobile, collapsed, toggle } = useMobileTabBarCollapse({ storageKey: TAB_BAR_COLLAPSE_STORAGE_KEY });
	if (!isMobile) return null;

	return (
		<button
			type="button"
			className={cls("header-tabs-toggle")}
			aria-expanded={!collapsed}
			aria-label={collapsed ? "Show tabs" : "Hide tabs"}
			data-testid={tid("header-tabs-toggle")}
			onClick={toggle}
		>
			Tabs
		</button>
	);
});
