import { useMobileCollapse } from "@real1ty/obsidian-plugins-react";
import { memo, useEffect, useRef, type RefObject } from "react";

import { cls, CSS_PREFIX, tid } from "../../constants";

/** Whether the view's tab row is folded away on a phone, shared by every tab. */
export const TAB_BAR_COLLAPSE_STORAGE_KEY = `${CSS_PREFIX}tab-bar-collapsed`;

/** Whether the Heatmap, Timeline and Gantt toolbars (filters, modes, Create) are folded on a phone. */
export const VIEW_TOOLBAR_COLLAPSE_STORAGE_KEY = `${CSS_PREFIX}view-toolbar-collapsed`;

/** Whether the Heatmap, Timeline and Gantt navigation rows are hidden on a phone (the Nav toggle). */
export const VIEW_NAV_COLLAPSE_STORAGE_KEY = `${CSS_PREFIX}view-nav-collapsed`;

/** Leaf attributes the phone CSS folds the view toolbars from. See `_base-3.scss`. */
export const VIEW_TOOLBAR_ATTR = "data-prisma-view-toolbar";
export const VIEW_NAV_ATTR = "data-prisma-view-nav";

/**
 * The imperative views own their toolbars, so the fold is CSS keyed off an attribute on the
 * leaf the toggle sits in, not React state inside each view.
 */
function useLeafAttribute(ref: RefObject<HTMLElement | null>, name: string, value: string | null): void {
	useEffect(() => {
		if (value === null) return;
		const leaf = ref.current?.closest(".workspace-leaf-content");
		if (!leaf) return;
		leaf.setAttribute(name, value);
		return () => leaf.removeAttribute(name);
	}, [ref, name, value]);
}

interface HeaderToggleProps {
	label: string;
	expanded: boolean;
	ariaLabel: string;
	testId: string;
	variant: string;
	onToggle: () => void;
	buttonRef?: RefObject<HTMLButtonElement | null>;
}

function HeaderToggle({ label, expanded, ariaLabel, testId, variant, onToggle, buttonRef }: HeaderToggleProps) {
	return (
		<button
			ref={buttonRef}
			type="button"
			className={`${cls("header-toggle")} ${cls(variant)}`}
			aria-expanded={expanded}
			aria-label={ariaLabel}
			data-testid={testId}
			onClick={onToggle}
		>
			{label}
		</button>
	);
}

/**
 * The phone view header's Tabs toggle, on every tab. The tab bar reads the same flag, so
 * both always agree. Renders nothing above the mobile breakpoint.
 * See [[knowledge-collapsible-mobile-chrome-tab-bar-and-calendar-header]].
 */
export const HeaderTabsToggle = memo(function HeaderTabsToggle() {
	const { isMobile, collapsed, toggle } = useMobileCollapse({ storageKey: TAB_BAR_COLLAPSE_STORAGE_KEY });
	if (!isMobile) return null;
	return (
		<HeaderToggle
			label="Tabs"
			expanded={!collapsed}
			ariaLabel={collapsed ? "Show tabs" : "Hide tabs"}
			testId={tid("header-tabs-toggle")}
			variant="header-tabs-toggle"
			onToggle={toggle}
		/>
	);
});

/**
 * The ▾/▴ that folds the Heatmap, Timeline and Gantt toolbar (filters, modes, Create), like
 * the calendar's header chevron. CSS shows it only while one of those tabs is visible.
 */
export const HeaderToolbarToggle = memo(function HeaderToolbarToggle() {
	const { isMobile, collapsed, toggle } = useMobileCollapse({ storageKey: VIEW_TOOLBAR_COLLAPSE_STORAGE_KEY });
	const ref = useRef<HTMLButtonElement>(null);
	const toolbarState = collapsed ? "collapsed" : "expanded";
	useLeafAttribute(ref, VIEW_TOOLBAR_ATTR, isMobile ? toolbarState : null);
	if (!isMobile) return null;
	return (
		<HeaderToggle
			label={collapsed ? "▾" : "▴"}
			expanded={!collapsed}
			ariaLabel={collapsed ? "Show toolbar" : "Hide toolbar"}
			testId={tid("header-toolbar-toggle")}
			variant="header-toolbar-toggle"
			onToggle={toggle}
			buttonRef={ref}
		/>
	);
});

/**
 * The Nav toggle for the Heatmap, Timeline and Gantt navigation (arrows, date, Today/Now),
 * which stays hidden until asked for, as the calendar's Nav row does.
 */
export const HeaderNavToggle = memo(function HeaderNavToggle() {
	const { isMobile, collapsed, toggle } = useMobileCollapse({ storageKey: VIEW_NAV_COLLAPSE_STORAGE_KEY });
	const ref = useRef<HTMLButtonElement>(null);
	const navState = collapsed ? "hidden" : "shown";
	useLeafAttribute(ref, VIEW_NAV_ATTR, isMobile ? navState : null);
	if (!isMobile) return null;
	return (
		<HeaderToggle
			label="Nav"
			expanded={!collapsed}
			ariaLabel={collapsed ? "Show navigation" : "Hide navigation"}
			testId={tid("header-nav-toggle")}
			variant="header-nav-toggle"
			onToggle={toggle}
			buttonRef={ref}
		/>
	);
});
