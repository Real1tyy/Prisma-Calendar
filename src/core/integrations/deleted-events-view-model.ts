import type { IntegrationDeletionTombstone } from "../../types/integrations";
import { recordToTombstone, type IntegrationDeletionRecord } from "./deleted-event-tombstones";

interface NamedSource {
	id: string;
	name: string;
}

export interface DeletedEventSources {
	caldavAccounts: readonly NamedSource[];
	icsSubscriptions: readonly NamedSource[];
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

export function buildDeletedEventRows(
	records: readonly IntegrationDeletionRecord[],
	sources: DeletedEventSources
): DeletedEventRow[] {
	return records.map((record, index) => {
		const tombstone = recordToTombstone(record);
		const isCalDAV = tombstone.kind === "caldav";
		const sourceId = isCalDAV ? tombstone.accountId : tombstone.subscriptionId;
		const named = (isCalDAV ? sources.caldavAccounts : sources.icsSubscriptions).find((s) => s.id === sourceId);
		return {
			key: `${index}:${tombstone.uid}`,
			titleLabel: record.title || "—",
			titleMissing: !record.title,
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
