import { memo } from "react";

import { cls, tid } from "../../constants";
import type { VirtualEventRow } from "../../core/virtual-events-view-model";

interface VirtualEventsBlockProps {
	rows: readonly VirtualEventRow[];
	onMakeReal: (row: VirtualEventRow) => void;
	onShow: (row: VirtualEventRow) => void;
}

export const VirtualEventsBlock = memo(function VirtualEventsBlock({
	rows,
	onMakeReal,
	onShow,
}: VirtualEventsBlockProps) {
	if (rows.length === 0) {
		return (
			<div className={cls("virtual-events-block")} data-testid={tid("virtual-events-block")}>
				<p className={cls("virtual-events-empty")}>No virtual events</p>
			</div>
		);
	}

	return (
		<div className={cls("virtual-events-block")} data-testid={tid("virtual-events-block")}>
			<table className={cls("virtual-events-table")}>
				<thead>
					<tr>
						<th>Title</th>
						<th>Start</th>
						<th>End</th>
						<th>Category</th>
						<th>Location</th>
						<th>Participants</th>
						<th />
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row.id} data-testid={tid("virtual-events-row")}>
							<td>{row.title}</td>
							<td>{row.startLabel}</td>
							<td>{row.endLabel}</td>
							<td>{row.category}</td>
							<td>{row.location}</td>
							<td>{row.participants}</td>
							<td className={cls("virtual-events-actions")}>
								<button className={cls("virtual-events-action-btn")} onClick={() => onMakeReal(row)}>
									Make real
								</button>
								<button className={cls("virtual-events-action-btn")} onClick={() => onShow(row)}>
									Show
								</button>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
});
