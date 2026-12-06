import type { ReactCodeBlockOptions } from "@real1ty/obsidian-plugins-react";
import { Notice } from "obsidian";
import { z } from "zod";

import { ACTIVE_SESSION_CODE_FENCE, CSS_PREFIX } from "../constants";
import { MinimizedModalManager } from "../core/minimized-modal-manager";
import { SyncedSessionSchema, type SyncedSession } from "../core/time-tracker-session/session-record";
import { ActiveSessionBlock, buildActiveSessionRows } from "../react/views/active-session-block";

function takeOver(calendarId: string): void {
	if (!MinimizedModalManager.takeOwnership(calendarId)) {
		new Notice("This device has no running session to take over");
	}
}

/** Renders the running time-tracking session that Prisma.md carries between devices. */
export function activeSessionCodeBlock(deviceId: string): ReactCodeBlockOptions<SyncedSession[]> {
	return {
		fence: ACTIVE_SESSION_CODE_FENCE,
		schema: z.array(SyncedSessionSchema),
		emptyValue: [],
		cssPrefix: CSS_PREFIX,
		render: (sessions) => (
			<ActiveSessionBlock rows={buildActiveSessionRows(sessions, deviceId)} onTakeOver={takeOver} />
		),
	};
}
