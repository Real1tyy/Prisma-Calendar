import { z } from "zod";

import type { IntegrationDeletionTombstone } from "../../types/integrations";
import { IntegrationDeletionRecordSchema, recordToTombstone } from "./deleted-event-tombstones";

interface NamedSource {
	id: string;
	name: string;
}

export interface DeletedEventSources {
	caldavAccounts: readonly NamedSource[];
	icsSubscriptions: readonly NamedSource[];
}

export interface DeletedEventEntry {
	tombstone: IntegrationDeletionTombstone;
	title: string | undefined;
}

export interface DeletedEventRow {
	key: string;
	titleLabel: string;
	titleMissing: boolean;
	sourceLabel: string;
	accountLabel: string;
	accountMissing: boolean;
	calendarLabel: string;
	calendarTitle: string;
	uid: string;
	tombstone: IntegrationDeletionTombstone;
}

const RecordsSchema = z.array(IntegrationDeletionRecordSchema);

/** Malformed JSON or an invalid record renders as an empty block; the store pauses writes on it anyway. */
export function parseDeletedEventsSource(source: string): DeletedEventEntry[] {
	try {
		const result = RecordsSchema.safeParse(JSON.parse(source));
		return result.success
			? result.data.map((record) => ({ tombstone: recordToTombstone(record), title: record.title }))
			: [];
	} catch {
		return [];
	}
}

export function buildDeletedEventRows(
	entries: readonly DeletedEventEntry[],
	sources: DeletedEventSources
): DeletedEventRow[] {
	return entries.map(({ tombstone, title }, index) => {
		const isCalDAV = tombstone.kind === "caldav";
		const sourceId = isCalDAV ? tombstone.accountId : tombstone.subscriptionId;
		const named = (isCalDAV ? sources.caldavAccounts : sources.icsSubscriptions).find((s) => s.id === sourceId);
		return {
			key: `${index}:${tombstone.uid}`,
			titleLabel: title || "—",
			titleMissing: !title,
			sourceLabel: isCalDAV ? "CalDAV" : "ICS subscription",
			accountLabel: named ? named.name : `${sourceId || "unknown"} (removed)`,
			accountMissing: !named,
			calendarLabel: isCalDAV ? calendarNameFromHref(tombstone.calendarHref) : "—",
			calendarTitle: isCalDAV ? tombstone.calendarHref : "",
			uid: tombstone.uid,
			tombstone,
		};
	});
}

export function calendarNameFromHref(href: string): string {
	const segment = href.split("/").filter(Boolean).pop();
	if (!segment) return href || "—";
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}
