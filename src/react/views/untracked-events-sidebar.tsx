import {
	sidebarTabRules,
	type SidebarTabHandle,
	type SidebarTabMatcher,
	type SidebarTabRegistry,
} from "@real1ty/obsidian-plugins";
import { reactSidebarTab, type SidebarTabProps } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";
import { distinctUntilChanged, map } from "rxjs";

import { cls, CSS_PREFIX, tid } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { UntrackedEventsPanel } from "./untracked-events-panel";

/** Set on a Bases calendar's container so the untracked tab can tell which calendar it shows. */
export const BASES_CALENDAR_ID_ATTR = "data-bases-calendar-id";
/** Set on every FullCalendar grid container in `PrismaViewApp` (`Calendar`, `Dual Daily`, `Daily + Stats`, `Monthly + Stats`). */
export const UNTRACKED_CALENDAR_ID_ATTR = "data-untracked-calendar-id";

interface UntrackedEventsSidebarProps extends Pick<SidebarTabProps, "focus$"> {
	bundle: CalendarBundle;
}

/**
 * The calendar's untracked inbox, in a sidebar beside it.
 *
 * The root carries `data-calendar-id` because the calendar's drop hit-test and
 * edge-paging guard have to tell *this* bundle's panel from another calendar's.
 */
export const UntrackedEventsSidebar = memo(function UntrackedEventsSidebar({
	bundle,
	focus$,
}: UntrackedEventsSidebarProps) {
	return (
		<div
			className={cls("untracked-sidebar")}
			data-testid={tid("untracked-sidebar")}
			data-calendar-id={bundle.calendarId}
		>
			<UntrackedEventsPanel bundle={bundle} focus$={focus$} />
		</div>
	);
});

/**
 * Visible only while the active main-area leaf renders a FullCalendar grid for
 * this calendar — the Calendar, Dual Daily, Daily + Stats, or Monthly + Stats
 * tabs inside `PrismaViewApp`, or a Bases calendar (`.base` file or embedded
 * in a note) set to it. Inactive `TabbedContainer` tabs carry
 * `.prisma-tab-panel-hidden` and are excluded.
 */
export function untrackedSidebarRule(
	bundle: Pick<CalendarBundle, "calendarId"> & Partial<Pick<CalendarBundle, "viewType">>
): SidebarTabMatcher {
	const selector = `[${UNTRACKED_CALENDAR_ID_ATTR}], [${BASES_CALENDAR_ID_ATTR}]`;
	const hiddenTabSelector = `.${cls("tab-panel-hidden")}`;
	return sidebarTabRules.renders(selector, (el) => {
		const calendarId = el.getAttribute(UNTRACKED_CALENDAR_ID_ATTR) ?? el.getAttribute(BASES_CALENDAR_ID_ATTR);
		if (calendarId !== bundle.calendarId) return false;
		return el.closest(hiddenTabSelector) === null;
	});
}

/**
 * Shown while this calendar is in the main area — its own view, or a Bases
 * calendar (a `.base` file or one embedded in a note) set to it — on the side
 * and with the visibility its settings name, both live. The registry adds the
 * "Show untracked events (<calendar>)" command. See [[knowledge-contextual-sidebar-tabs]].
 */
export function registerUntrackedSidebarTab(registry: SidebarTabRegistry, bundle: CalendarBundle): SidebarTabHandle {
	const settings$ = bundle.settingsStore.settings$;
	return registry.register({
		id: `untracked-${bundle.calendarId}`,
		title: settings$.pipe(
			map((s) => `Untracked events (${s.name})`),
			distinctUntilChanged()
		),
		icon: "inbox",
		side: settings$.pipe(
			map((s) => s.untrackedSidebarPlacement),
			distinctUntilChanged()
		),
		enabled: settings$.pipe(
			map((s) => s.showUntrackedSidebar),
			distinctUntilChanged()
		),
		when: untrackedSidebarRule(bundle),
		cls: cls("untracked-sidebar-root"),
		render: reactSidebarTab(({ focus$ }) => <UntrackedEventsSidebar bundle={bundle} focus$={focus$} />, {
			cssPrefix: CSS_PREFIX,
			testIdPrefix: CSS_PREFIX,
		}),
	});
}
