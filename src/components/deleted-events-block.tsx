import { Notice } from "obsidian";

import type { CalendarBundle } from "../core/calendar-bundle";
import { buildDeletedEventRows, parseDeletedEventsSource } from "../core/integrations/deleted-events-view-model";
import type CustomCalendarPlugin from "../main";
import { DeletedEventsBlock } from "../react/views/deleted-events-block";
import type { IntegrationDeletionTombstone } from "../types/integrations";
import { ReactCodeBlockChild } from "./react-code-block";

export function createDeletedEventsBlock(
	el: HTMLElement,
	source: string,
	sourcePath: string,
	plugin: CustomCalendarPlugin
): ReactCodeBlockChild {
	const { caldav, icsSubscriptions } = plugin.settingsStore.currentSettings;
	const rows = buildDeletedEventRows(parseDeletedEventsSource(source), {
		caldavAccounts: caldav.accounts,
		icsSubscriptions: icsSubscriptions.subscriptions,
	});

	const restore = async (tombstone: IntegrationDeletionTombstone): Promise<void> => {
		const bundle = findBundle(plugin, sourcePath);
		if (!bundle) {
			new Notice("No calendar found for this file");
			return;
		}
		try {
			await bundle.integrationDeletionStore.remove(tombstone);
			new Notice("Deletion record removed — the event returns on the next sync");
		} catch (error) {
			new Notice(`Could not restore: ${error instanceof Error ? error.message : String(error)}`);
		}
	};

	return new ReactCodeBlockChild(el, plugin.app, <DeletedEventsBlock rows={rows} onRestore={(t) => void restore(t)} />);
}

// Several calendars sharing a planning folder bind the same Prisma.md; any of them can remove the record.
function findBundle(plugin: CustomCalendarPlugin, sourcePath: string): CalendarBundle | null {
	const bundles = plugin.calendarBundles;
	return bundles.find((b) => b.integrationDeletionStore.getFilePath() === sourcePath) ?? bundles.at(0) ?? null;
}
