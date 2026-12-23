import { findUntrackedSidebarPanel } from "./untracked-sidebar";

/**
 * Obsidian 1.16's native phone interface renders each sidebar drawer in a second
 * web view with its own document, underneath the main one, and slides the *main*
 * web view aside to reveal it. No element in the main document moves or covers
 * the calendar, so hit-tests there see straight through the open sidebar.
 *
 * With both views at rest their viewports coincide. While a drawer is open the
 * main view sits one drawer width to the side, so the same finger reads
 * differently in each document. See [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
const SIDEBAR_VIEW_CLASS = "is-sidebar-web-view";

export function isInPhoneSidebarView(el: Element): boolean {
	return el.ownerDocument.body.classList.contains(SIDEBAR_VIEW_CLASS);
}

/** What to add to a main-document x to get the panel's own: zero unless the panel is in an open phone sidebar view. */
export function phoneSidebarShift(panel: Element): number {
	if (!isInPhoneSidebarView(panel)) return 0;
	const drawer = panel.closest(".workspace-drawer");
	const width = drawer?.getBoundingClientRect().width ?? 0;
	return drawer?.classList.contains("mod-right") ? -width : width;
}

export interface LocatedUntrackedPanel {
	panel: Element;
	/** Added to an x read in the calendar's document, gives the x in the panel's. */
	shift: number;
}

/**
 * `calendarId`'s panel as seen from the calendar's document: in that document,
 * or `mountedPanel` when it is in a phone sidebar view. A panel in any other
 * document (a desktop popout) stays unreachable, as a drag cannot cross to it.
 */
export function locateUntrackedPanel(
	root: ParentNode,
	calendarId: string,
	mountedPanel: Element | null
): LocatedUntrackedPanel | null {
	const local = findUntrackedSidebarPanel(root, calendarId);
	if (local) return { panel: local, shift: 0 };
	if (!mountedPanel?.isConnected || !isInPhoneSidebarView(mountedPanel)) return null;
	return { panel: mountedPanel, shift: phoneSidebarShift(mountedPanel) };
}
