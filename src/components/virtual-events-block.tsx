import type { ReactCodeBlockOptions } from "@real1ty/obsidian-plugins-react";
import { Notice } from "obsidian";

import { CSS_PREFIX, VIRTUAL_EVENTS_CODE_FENCE } from "../constants";
import type { CalendarBundle } from "../core/calendar-bundle";
import { buildVirtualEventRows } from "../core/virtual-events-view-model";
import type CustomCalendarPlugin from "../main";
import { VirtualEventsBlock } from "../react/views/virtual-events-block";
import { VirtualEventsFileSchema, type VirtualEventData } from "../types/calendar";

export function virtualEventsCodeBlock(plugin: CustomCalendarPlugin): ReactCodeBlockOptions<VirtualEventData[]> {
	return {
		fence: VIRTUAL_EVENTS_CODE_FENCE,
		schema: VirtualEventsFileSchema,
		emptyValue: [],
		cssPrefix: CSS_PREFIX,
		render: (events, { sourcePath }) => {
			const bundle = findBundle(plugin, sourcePath);
			const withBundle = (action: (b: CalendarBundle) => Promise<unknown>): void => {
				if (bundle) void action(bundle);
				else new Notice("No calendar found for this file");
			};
			return (
				<VirtualEventsBlock
					rows={buildVirtualEventRows(events, bundle?.settingsStore.currentSettings)}
					onMakeReal={(row) => withBundle((b) => b.convertToReal(row.id))}
					onShow={(row) => withBundle((b) => b.navigateToEvent(row.start, row.id))}
				/>
			);
		},
	};
}

function findBundle(plugin: CustomCalendarPlugin, sourcePath: string): CalendarBundle | null {
	const bundles = plugin.calendarBundles;
	return bundles.find((b) => b.virtualEventStore.getFilePath() === sourcePath) ?? bundles.at(0) ?? null;
}
