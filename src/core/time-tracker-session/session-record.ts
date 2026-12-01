import { z } from "zod";

import type { StopwatchSnapshot } from "../minimized-modal-manager";

/**
 * One running time-tracker session, as stored in the `prisma-active-session`
 * block of a planning system's Prisma.md and shared between devices by
 * whatever tool syncs the vault. See
 * [[spec-sync-the-running-time-tracker-across-devices-with-session-notes-and-a-stop-time-reflection]].
 */
const SESSION_RECORD_VERSION = 1;

const StopwatchSnapshotSchema = z.object({
	state: z.enum(["idle", "running", "paused", "stopped"]),
	startTime: z.number().nullable(),
	breakStartTime: z.number().nullable(),
	sessionStartTime: z.number().nullable(),
	totalBreakMs: z.number().nonnegative(),
});

export const SyncedSessionSchema = z.object({
	version: z.literal(SESSION_RECORD_VERSION),
	calendarId: z.string().min(1),
	filePath: z.string().min(1),
	stopwatch: StopwatchSnapshotSchema,
	ownerDeviceId: z.string().min(1),
});

export type SyncedSession = z.infer<typeof SyncedSessionSchema>;

export function buildSyncedSession(
	calendarId: string,
	filePath: string,
	stopwatch: StopwatchSnapshot,
	ownerDeviceId: string
): SyncedSession {
	return { version: SESSION_RECORD_VERSION, calendarId, filePath, stopwatch: { ...stopwatch }, ownerDeviceId };
}

export function isActiveSnapshot(snapshot: Pick<StopwatchSnapshot, "state">): boolean {
	return snapshot.state === "running" || snapshot.state === "paused";
}
