import { CollectionBoundary } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";

import { cls, tid } from "../../constants";
import type { SyncedSession } from "../../core/time-tracker-session/session-record";

export interface ActiveSessionRow {
	key: string;
	eventLabel: string;
	stateLabel: string;
	sinceLabel: string;
	/** The device where the session was last started, paused, continued or renamed. */
	deviceLabel: string;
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
		deviceLabel: session.ownerDeviceId === deviceId ? "This device" : "Another device",
	}));
}

export const ActiveSessionBlock = memo(function ActiveSessionBlock({ rows }: { rows: readonly ActiveSessionRow[] }) {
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
							<th>Last changed on</th>
						</tr>
					</thead>
					<tbody>
						{items.map((row) => (
							<tr key={row.key} data-testid={tid("active-session-block-row")}>
								<td>{row.eventLabel}</td>
								<td>{row.stateLabel}</td>
								<td>{row.sinceLabel}</td>
								<td>{row.deviceLabel}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</CollectionBoundary>
	);
});
