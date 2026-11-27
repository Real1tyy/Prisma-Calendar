import { Notice } from "obsidian";

import type { CalendarBundle } from "../core/calendar-bundle";
import { buildVirtualEventRows, parseVirtualEventsSource } from "../core/virtual-events-view-model";
import type CustomCalendarPlugin from "../main";
import { VirtualEventsBlock } from "../react/views/virtual-events-block";
import { ReactCodeBlockChild } from "./react-code-block";

export function createVirtualEventsBlock(
	el: HTMLElement,
	source: string,
	sourcePath: string,
	plugin: CustomCalendarPlugin
): ReactCodeBlockChild {
	const bundle = findBundle(plugin, sourcePath);
	const rows = buildVirtualEventRows(parseVirtualEventsSource(source), bundle?.settingsStore.currentSettings);

	const withBundle = (action: (b: CalendarBundle) => Promise<unknown>): void => {
		if (bundle) void action(bundle);
		else new Notice("No calendar found for this file");
	};

	return new ReactCodeBlockChild(
		el,
		plugin.app,
		<VirtualEventsBlock
			rows={rows}
			onMakeReal={(row) => withBundle((b) => b.convertToReal(row.id))}
			onShow={(row) => withBundle((b) => b.navigateToEvent(row.start, row.id))}
		/>
	);
}

function findBundle(plugin: CustomCalendarPlugin, sourcePath: string): CalendarBundle | null {
	const bundles = plugin.calendarBundles;
	return bundles.find((b) => b.virtualEventStore.getFilePath() === sourcePath) ?? bundles.at(0) ?? null;
}
