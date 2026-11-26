import { memo } from "react";

import { cls, tid } from "../../constants";
import type { DeletedEventRow } from "../../core/integrations/deleted-events-view-model";
import type { IntegrationDeletionTombstone } from "../../types/integrations";

interface DeletedEventsBlockProps {
	rows: readonly DeletedEventRow[];
	onRestore: (tombstone: IntegrationDeletionTombstone) => void;
}

export const DeletedEventsBlock = memo(function DeletedEventsBlock({ rows, onRestore }: DeletedEventsBlockProps) {
	if (rows.length === 0) {
		return (
			<div className={cls("deleted-events-block")} data-testid={tid("deleted-events-block")}>
				<p className={cls("virtual-events-empty")}>No deleted events</p>
			</div>
		);
	}

	return (
		<div className={cls("deleted-events-block")} data-testid={tid("deleted-events-block")}>
			<table className={cls("virtual-events-table")}>
				<thead>
					<tr>
						<th>Source</th>
						<th>Account</th>
						<th>Calendar</th>
						<th>Event UID</th>
						<th />
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row.key} data-testid={tid("deleted-events-row")}>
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
		</div>
	);
});
