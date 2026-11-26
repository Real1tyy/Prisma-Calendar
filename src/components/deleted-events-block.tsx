import type { ReactCodeBlockOptions } from "@real1ty/obsidian-plugins-react";
import { Notice } from "obsidian";
import { z } from "zod";

import { CSS_PREFIX, DELETED_EVENTS_CODE_FENCE } from "../constants";
import type { CalendarBundle } from "../core/calendar-bundle";
import {
	IntegrationDeletionRecordSchema,
	type IntegrationDeletionRecord,
} from "../core/integrations/deleted-event-tombstones";
import { buildDeletedEventRows } from "../core/integrations/deleted-events-view-model";
import type CustomCalendarPlugin from "../main";
import { DeletedEventsBlock } from "../react/views/deleted-events-block";
import type { IntegrationDeletionTombstone } from "../types/integrations";

export function deletedEventsCodeBlock(
	plugin: CustomCalendarPlugin
): ReactCodeBlockOptions<IntegrationDeletionRecord[]> {
	const restore = async (sourcePath: string, tombstone: IntegrationDeletionTombstone): Promise<void> => {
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

	return {
		fence: DELETED_EVENTS_CODE_FENCE,
		schema: z.array(IntegrationDeletionRecordSchema),
		emptyValue: [],
		cssPrefix: CSS_PREFIX,
		render: (records, { sourcePath }) => {
			const { caldav, icsSubscriptions } = plugin.settingsStore.currentSettings;
			const rows = buildDeletedEventRows(records, {
				caldavAccounts: caldav.accounts,
				icsSubscriptions: icsSubscriptions.subscriptions,
			});
			return <DeletedEventsBlock rows={rows} onRestore={(t) => void restore(sourcePath, t)} />;
		},
	};
}

// Several calendars sharing a planning folder bind the same Prisma.md; any of them can remove the record.
function findBundle(plugin: CustomCalendarPlugin, sourcePath: string): CalendarBundle | null {
	const bundles = plugin.calendarBundles;
	return bundles.find((b) => b.integrationDeletionStore.getFilePath() === sourcePath) ?? bundles.at(0) ?? null;
}
