import { CollectionBoundary } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";

import { cls, tid } from "../../constants";
import type { SyncedSession } from "../../core/time-tracker-session/session-record";

export interface ActiveSessionRow {
	key: string;
	eventLabel: string;
	stateLabel: string;
	sinceLabel: string;
	/** Whether this device advances the event's End Date. */
	ownedHere: boolean;
}

function formatSince(startTime: number | null): string {
	if (startTime === null) return "—";
	const at = new Date(startTime);
	const date = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
	const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
	return `${date} ${time}`;
}

export function buildActiveSessionRows(sessions: readonly SyncedSession[], deviceId: string): ActiveSessionRow[] {
	return sessions.map((session) => ({
		key: session.calendarId,
		eventLabel: session.filePath.split("/").pop()?.replace(/\.md$/, "") ?? session.filePath,
		stateLabel: session.stopwatch.state === "paused" ? "On a break" : "Running",
		sinceLabel: formatSince(session.stopwatch.startTime),
		ownedHere: session.ownerDeviceId === deviceId,
	}));
}

interface ActiveSessionBlockProps {
	rows: readonly ActiveSessionRow[];
	/** Make this device the owner of the row's session. */
	onTakeOver: (calendarId: string) => void;
}

export const ActiveSessionBlock = memo(function ActiveSessionBlock({ rows, onTakeOver }: ActiveSessionBlockProps) {
	return (
		<CollectionBoundary
			items={rows}
			className={cls("active-session-block")}
			testId={tid("active-session-block")}
			emptyText="No time-tracking session running"
		>
			{(items) => (
				<table className={cls("data-table")}>
					<thead>
						<tr>
							<th>Event</th>
							<th>State</th>
							<th>Since</th>
							<th>End Date updated by</th>
						</tr>
					</thead>
					<tbody>
						{items.map((row) => (
							<tr key={row.key} data-testid={tid("active-session-block-row")}>
								<td>{row.eventLabel}</td>
								<td>{row.stateLabel}</td>
								<td>{row.sinceLabel}</td>
								<td>
									{row.ownedHere ? (
										"This device"
									) : (
										<span className={cls("active-session-block-owner")}>
											Another device
											<button
												type="button"
												onClick={() => onTakeOver(row.key)}
												data-testid={tid("active-session-block-take-over")}
											>
												Take over
											</button>
										</span>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</CollectionBoundary>
	);
});
