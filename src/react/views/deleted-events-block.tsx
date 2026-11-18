import { CollectionBoundary } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";

import { cls, tid } from "../../constants";
import type { DeletedEventRow } from "../../core/integrations/deleted-events-view-model";
import type { IntegrationDeletionTombstone } from "../../types/integrations";

interface DeletedEventsBlockProps {
	rows: readonly DeletedEventRow[];
	onRestore: (tombstone: IntegrationDeletionTombstone) => void;
}

export const DeletedEventsBlock = memo(function DeletedEventsBlock({ rows, onRestore }: DeletedEventsBlockProps) {
	return (
		<CollectionBoundary
			items={rows}
			className={cls("deleted-events-block")}
			testId={tid("deleted-events-block")}
			emptyText="No deleted events"
		>
			{(items) => (
				<table className={cls("virtual-events-table")}>
					<thead>
						<tr>
							<th>Title</th>
							<th>Source</th>
							<th>Account</th>
							<th>Calendar</th>
							<th>Event UID</th>
							<th />
						</tr>
					</thead>
					<tbody>
						{items.map((row) => (
							<tr key={row.key} data-testid={tid("deleted-events-row")}>
								<td className={row.titleMissing ? cls("deleted-events-missing") : undefined}>{row.titleLabel}</td>
								<td>{row.sourceLabel}</td>
								<td className={row.accountMissing ? cls("deleted-events-missing") : undefined}>{row.accountLabel}</td>
								<td title={row.calendarTitle || undefined}>{row.calendarLabel}</td>
								<td className={cls("deleted-events-uid")} title={row.uid}>
									{row.uid}
								</td>
								<td className={cls("virtual-events-actions")}>
									<button
										className={cls("virtual-events-action-btn")}
										title="Remove this deletion record so the next sync imports the event again"
										onClick={() => onRestore(row.tombstone)}
									>
										Restore
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</CollectionBoundary>
	);
});
