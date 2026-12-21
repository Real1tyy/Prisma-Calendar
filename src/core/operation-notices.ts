import { createOperationNotifier, type OperationNotifier } from "@real1ty/obsidian-plugins";
import { createLinkNoticeRenderer } from "@real1ty/obsidian-plugins-react";

import { CSS_PREFIX } from "../constants";
import type CustomCalendarPlugin from "../main";
import { openOperationHistoryModal } from "../react/modals/history/open-operation-history-modal";
import { openFileInNewTab } from "../utils/obsidian";
import type { CalendarBundle } from "./calendar-bundle";

/**
 * Event-operation notices for one planning system: **Open** the event's note,
 * **Undo** / **Redo**, and **View in history** on this bundle's own log — the
 * operation was recorded there, not necessarily in whichever calendar was last
 * active.
 */
export function createEventOperationNotifier(plugin: CustomCalendarPlugin, bundle: CalendarBundle): OperationNotifier {
	return createOperationNotifier({
		enabled: () => bundle.settingsStore.currentSettings.showOperationNoticeActions,
		show: createLinkNoticeRenderer(CSS_PREFIX),
		openFile: (filePath) => void openFileInNewTab(plugin.app, filePath),
		undo: () => void bundle.undo(),
		redo: () => void bundle.redo(),
		openHistory: (entryId) => openOperationHistoryModal(plugin, { bundle, focusEntryId: entryId }),
	});
}
