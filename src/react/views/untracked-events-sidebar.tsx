import { registerComponentView, type ViewComponentConfig } from "@real1ty/obsidian-plugins";
import { renderReactInline } from "@real1ty/obsidian-plugins-react";
import { createElement, memo, useState } from "react";

import { cls, CSS_PREFIX, getUntrackedSidebarViewType, tid } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import type CustomCalendarPlugin from "../../main";
import { UntrackedEventsPanel } from "./untracked-events-panel";

interface UntrackedEventsSidebarProps {
	bundle: CalendarBundle;
}

/**
 * The persistent counterpart to the `⋮` dropdown: the same list, parked in a
 * workspace leaf beside the calendar instead of floating over it.
 *
 * The root carries `data-calendar-id` because the calendar's drop hit-test
 * (`handleGlobalPointerUpForUntrackedDrop`) has to tell *this* bundle's panel
 * from another calendar's — two calendars can have their sidebars open at once.
 */
export const UntrackedEventsSidebar = memo(function UntrackedEventsSidebar({ bundle }: UntrackedEventsSidebarProps) {
	const [searchQuery, setSearchQuery] = useState("");

	return (
		<div
			className={cls("untracked-sidebar")}
			data-testid={tid("untracked-sidebar")}
			data-calendar-id={bundle.calendarId}
		>
			<UntrackedEventsPanel
				bundle={bundle}
				variant="sidebar"
				searchQuery={searchQuery}
				onSearchQueryChange={setSearchQuery}
			/>
		</div>
	);
});

export function registerUntrackedSidebarView(
	plugin: CustomCalendarPlugin,
	bundle: CalendarBundle
): ViewComponentConfig {
	let unmount: (() => void) | null = null;

	const viewConfig: ViewComponentConfig = {
		viewType: getUntrackedSidebarViewType(bundle.calendarId),
		displayText: bundle.settingsStore.currentSettings.name,
		icon: "inbox",
		cls: cls("untracked-sidebar-root"),
		render: (el, ctx) => {
			if (ctx.type !== "view") return;
			unmount?.();
			unmount = renderReactInline(el, createElement(UntrackedEventsSidebar, { bundle }), ctx.app, {
				cssPrefix: CSS_PREFIX,
				testIdPrefix: CSS_PREFIX,
			});
		},
		cleanup: () => {
			unmount?.();
			unmount = null;
		},
	};

	registerComponentView(plugin, viewConfig);
	return viewConfig;
}
