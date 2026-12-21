import { showReactModal } from "@real1ty/obsidian-plugins-react";
import { Notice } from "obsidian";

import { CSS_PREFIX } from "../../../constants";
import { resolveActiveHistoryBundle } from "../../../core/api/read-operations";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import type CustomCalendarPlugin from "../../../main";
import { OperationHistoryContent } from "./operation-history-content";

export interface OpenOperationHistoryOptions {
	/** Whose log to show. Defaults to the calendar the user last acted in. */
	bundle?: CalendarBundle;
	/** Scroll this entry into view and mark it — the "View in history" notice action. */
	focusEntryId?: string;
}

export function openOperationHistoryModal(
	plugin: CustomCalendarPlugin,
	options: OpenOperationHistoryOptions = {}
): void {
	const bundle = options.bundle ?? resolveActiveHistoryBundle(plugin);
	if (!bundle) {
		new Notice("Prisma Calendar: no calendar is open");
		return;
	}

	showReactModal({
		app: plugin.app,
		cssPrefix: CSS_PREFIX,
		testIdPrefix: CSS_PREFIX,
		cls: "prisma-history-modal-shell",
		title: "Operation history",
		render: () => (
			<OperationHistoryContent
				manager={bundle.commandManager}
				calendarName={bundle.settingsStore.currentSettings.name}
				focusEntryId={options.focusEntryId}
			/>
		),
	});
}
