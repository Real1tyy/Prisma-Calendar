import { sidebarTabRules, type SidebarTabHandle, type SidebarTabRegistry } from "@real1ty/obsidian-plugins";
import { reactSidebarTab } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";
import { distinctUntilChanged, map } from "rxjs";

import { cls, CSS_PREFIX, tid } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { UntrackedEventsPanel } from "./untracked-events-panel";

interface UntrackedEventsSidebarProps {
	bundle: CalendarBundle;
}

/**
 * The calendar's untracked inbox, in a sidebar beside it.
 *
 * The root carries `data-calendar-id` because the calendar's drop hit-test and
 * edge-paging guard have to tell *this* bundle's panel from another calendar's.
 */
export const UntrackedEventsSidebar = memo(function UntrackedEventsSidebar({ bundle }: UntrackedEventsSidebarProps) {
	return (
		<div
			className={cls("untracked-sidebar")}
			data-testid={tid("untracked-sidebar")}
			data-calendar-id={bundle.calendarId}
		>
			<UntrackedEventsPanel bundle={bundle} />
		</div>
	);
});

/**
 * Shown while this calendar is the main-area view, on the side and with the
 * visibility its settings name — both live. See [[knowledge-contextual-sidebar-tabs]].
 */
export function registerUntrackedSidebarTab(registry: SidebarTabRegistry, bundle: CalendarBundle): SidebarTabHandle {
	const settings$ = bundle.settingsStore.settings$;
	return registry.register({
		id: `untracked-${bundle.calendarId}`,
		title: settings$.pipe(
			map((s) => s.name),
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
		when: sidebarTabRules.viewType(bundle.viewType),
		cls: cls("untracked-sidebar-root"),
		render: reactSidebarTab(() => <UntrackedEventsSidebar bundle={bundle} />, {
			cssPrefix: CSS_PREFIX,
			testIdPrefix: CSS_PREFIX,
		}),
	});
}
