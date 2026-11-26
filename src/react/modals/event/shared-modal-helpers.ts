import { serializeFrontmatterValue } from "@real1ty/obsidian-plugins";
import { Notice, type App } from "obsidian";

import { extractPresetFromState, type EventFormState } from "../../../components/modals/event/event-form-state";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import { FREE_MAX_EVENT_PRESETS } from "../../../core/license";
import { MinimizedModalManager, type MinimizedModalState } from "../../../core/minimized-modal-manager";
import type { Frontmatter } from "../../../types";
import { type CalendarEvent } from "../../../types/calendar";
import type { EventPreset } from "../../../types/settings";
import type { EventFormValues } from "../../event-form/event-form";
import type { EventModalData } from "./event-create-modal";
import { openSavePresetModal } from "./save-preset-modal";

const IDLE_STOPWATCH = {
	state: "idle" as const,
	startTime: null,
	breakStartTime: null,
	sessionStartTime: null,
	totalBreakMs: 0,
};

export interface MinimizedStateOptions {
	modalType: "create" | "edit";
	filePath: string | null;
	originalFrontmatter: Frontmatter;
	bundle: CalendarBundle;
}

/**
 * Project an `EventFormValues` into a `MinimizedModalState` for the Minimize
 * button. A form minimized over the event the session is tracking keeps the
 * session's live clock — the form never owns a stopwatch, so anything else
 * would silently end the session.
 */
export function buildMinimizedState(
	values: EventFormValues,
	{ modalType, filePath, originalFrontmatter, bundle }: MinimizedStateOptions
): MinimizedModalState {
	const live = MinimizedModalManager.getState();
	const continuesSession = live !== null && MinimizedModalManager.isSessionActive() && live.filePath === filePath;
	return {
		formState: values.formState,
		contentDirty: values.contentDirty,
		contentChangedOnDisk: values.contentChangedOnDisk,
		...(Object.keys(values.customProperties).length > 0 && {
			customProperties: values.customProperties,
		}),
		stopwatch: continuesSession ? live.stopwatch : IDLE_STOPWATCH,
		modalType,
		filePath,
		originalFrontmatter,
		calendarId: bundle.calendarId,
	};
}

export function saveMinimizedModalState(
	values: EventFormValues,
	modalType: "create" | "edit",
	filePath: string | null,
	originalFrontmatter: Frontmatter,
	bundle: CalendarBundle
): void {
	const state = buildMinimizedState(values, { modalType, filePath, originalFrontmatter, bundle });
	MinimizedModalManager.saveState(state, bundle);
	new Notice("Modal minimized. Run command: restore minimized event modal");
}

export function openSavePresetFlow(
	app: App,
	bundle: CalendarBundle,
	state: EventFormState,
	customProps: Record<string, unknown>
): void {
	const settings = bundle.settingsStore.currentSettings;
	const existingPresets = settings.eventPresets;
	const atFreeLimit = !bundle.plugin.isProEnabled && existingPresets.length >= FREE_MAX_EVENT_PRESETS;

	void openSavePresetModal(app, existingPresets, atFreeLimit).then((result) => {
		if (!result) return;
		const { name: presetName, overridePresetId } = result;
		const now = Date.now();

		const preset: EventPreset = {
			...extractPresetFromState(state),
			...(Object.keys(customProps).length > 0 && { customProperties: customProps }),
			id: overridePresetId || `preset-${now}`,
			name: presetName,
			createdAt: now,
		};

		if (overridePresetId) {
			const existing = existingPresets.find((p) => p.id === overridePresetId);
			if (existing) {
				preset.createdAt = existing.createdAt;
				preset.updatedAt = now;
			}
		}

		const updatedPresets = overridePresetId
			? existingPresets.map((p) => (p.id === overridePresetId ? preset : p))
			: [...existingPresets, preset];

		void bundle.settingsStore.updateSettings((s) => ({ ...s, eventPresets: updatedPresets }));
		new Notice(overridePresetId ? `Preset "${presetName}" updated!` : `Preset "${presetName}" saved!`);
	});
}

/**
 * Project an indexed event-store record into the `EventModalData` shape the
 * edit modal and stopwatch session expect. The handlers were originally written
 * against FullCalendar's event objects, so anything reaching them from the
 * event store (source-event editing, the native file menu) goes through here
 * rather than re-deriving the mapping at each call site.
 */
export function toEventModalData(event: CalendarEvent): EventModalData {
	return {
		title: event.title,
		start: event.start,
		...(event.end ? { end: event.end } : {}),
		allDay: event.allDay,
		extendedProps: {
			filePath: event.ref.filePath,
			frontmatterDisplayData: event.meta,
		},
	};
}

export function setExtendedPropSafe(eventData: EventModalData, name: string, value: unknown): void {
	if (typeof eventData.setExtendedProp === "function") {
		eventData.setExtendedProp(name, value);
	} else if (eventData.extendedProps && typeof eventData.extendedProps === "object") {
		eventData.extendedProps[name] = value;
	}
}

export function serializeProps(props: Record<string, unknown>): Record<string, string> {
	const result: Record<string, string> = {};
	for (const [k, v] of Object.entries(props)) {
		result[k] = serializeFrontmatterValue(v);
	}
	return result;
}
