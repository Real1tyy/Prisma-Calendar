import { Notice } from "obsidian";

import type { NoticeAction, ShowLinkNotice } from "../../utils/notice";
import type { HistoryEntry } from "./history-entry";

/**
 * Long enough to read the message and reach for an action — Obsidian's own
 * default (~5s) is tuned for notices nobody is meant to act on.
 */
export const OPERATION_NOTICE_MS = 8000;

export interface OperationNoticeConfig {
	/** Feature flag, read per notice so a settings toggle applies immediately. */
	enabled: () => boolean;
	show: ShowLinkNotice;
	/** Absent ⇒ no **Open** action. */
	openFile?: (filePath: string) => void;
	/** Absent ⇒ no **Undo** action. */
	undo?: () => void;
	/** Absent ⇒ no **Redo** action. */
	redo?: () => void;
	/** Absent ⇒ no **View in history** action. */
	openHistory?: (entryId: string) => void;
	labels?: { open?: string; undo?: string; redo?: string; history?: string };
	durationMs?: number;
}

export interface OperationNoticeRequest {
	message: string;
	/** The note the operation left behind — `null` for a delete. */
	filePath?: string | null;
	/** The history entry the operation was recorded as. */
	entry?: HistoryEntry | null;
}

export type OperationNotifier = (request: OperationNoticeRequest) => void;

/**
 * A success notice that links back to what just happened: the note the
 * operation touched, and its row in the operation history. Shared so every
 * plugin with a `CommandManager` — and every history-enabled `VaultTable` —
 * offers the same two follow-ups instead of an inert toast.
 */
export function createOperationNotifier(config: OperationNoticeConfig): OperationNotifier {
	return ({ message, filePath, entry }) => {
		if (!config.enabled()) {
			new Notice(message);
			return;
		}

		const actions: NoticeAction[] = [];
		const { openFile, undo, redo, openHistory } = config;
		if (filePath && openFile) {
			actions.push({ label: config.labels?.open ?? "Open", icon: "external-link", run: () => openFile(filePath) });
		}
		if (undo) {
			actions.push({ label: config.labels?.undo ?? "Undo", icon: "undo-2", run: () => undo() });
		}
		if (redo) {
			actions.push({ label: config.labels?.redo ?? "Redo", icon: "redo-2", run: () => redo() });
		}
		if (entry && openHistory) {
			actions.push({
				label: config.labels?.history ?? "View in history",
				icon: "history",
				run: () => openHistory(entry.id),
			});
		}

		if (actions.length === 0) {
			new Notice(message);
			return;
		}
		config.show({ message, actions, durationMs: config.durationMs ?? OPERATION_NOTICE_MS });
	};
}
