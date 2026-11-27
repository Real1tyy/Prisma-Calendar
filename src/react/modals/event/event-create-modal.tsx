import { showReactModal } from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";

import {
	applyPresetToState,
	createDefaultState,
	toTemporalFormFields,
	type EventFormState,
} from "../../../components/modals/event/event-form-state";
import { CSS_PREFIX } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import { MinimizedModalManager, type MinimizedModalState } from "../../../core/minimized-modal-manager";
import { openFileInNewTab } from "../../../utils/obsidian";
import { buildEventSaveData } from "../../event-form/build-event-save-data";
import { EventForm, type EventFormValues } from "../../event-form/event-form";
import {
	openSavePresetFlow,
	saveMinimizedModalState,
	serializeProps,
	setExtendedPropSafe,
} from "./shared-modal-helpers";

export interface EventModalData {
	title: string;
	start: string | Date | null;
	end?: string | Date | null;
	allDay?: boolean;
	setExtendedProp?: (name: string, value: unknown) => void;
	extendedProps?: {
		filePath?: string | null | undefined;
		[key: string]: unknown;
	};
}

export interface OpenCreateModalOptions {
	autoStartStopwatch?: boolean;
	openCreatedInNewTab?: boolean;
	restoreState?: MinimizedModalState;
	/** Opened from the Active Session modal: saving binds the running session to the created note. */
	forActiveSession?: boolean;
}

export function openEventCreateModal(
	app: App,
	bundle: CalendarBundle,
	eventData: EventModalData,
	options: OpenCreateModalOptions = {}
): void {
	const settings = bundle.settingsStore.currentSettings;

	let initialState: EventFormState = options.restoreState?.formState ?? {
		...createDefaultState(),
		title: eventData.title || "",
		allDay: eventData.allDay ?? false,
		...toTemporalFormFields(eventData),
	};

	if (!options.restoreState && settings.defaultPresetId) {
		const presets = settings.eventPresets;
		const defaultPreset = presets.find((p) => p.id === settings.defaultPresetId);
		if (defaultPreset) {
			initialState = applyPresetToState(initialState, defaultPreset);
		}
	}

	const restoreState = options.restoreState;

	showReactModal({
		app,
		cls: "prisma-event-modal",
		enlargeable: true,
		cssPrefix: CSS_PREFIX,
		render: (close) => (
			<EventForm
				mode="create"
				bundle={bundle}
				initialState={initialState}
				initialCustomProperties={
					restoreState?.customProperties ? serializeProps(restoreState.customProperties) : undefined
				}
				autoStartStopwatch={options.autoStartStopwatch === true}
				currentFilePath={eventData.extendedProps?.filePath ?? null}
				isVirtualEvent={initialState.virtual}
				initialContentDirty={restoreState?.contentDirty}
				initialContentChangedOnDisk={restoreState?.contentChangedOnDisk}
				onSubmit={(values) => {
					submitCreatedEvent(app, bundle, eventData, values, options);
					close();
				}}
				onCancel={close}
				onMinimize={(values) => {
					saveMinimizedModalState(values, "create", null, {}, bundle);
					close();
				}}
				onSavePreset={(state, customProps) => openSavePresetFlow(app, bundle, state, customProps)}
			/>
		),
	});
}

export function submitCreatedEvent(
	app: App,
	bundle: CalendarBundle,
	eventData: EventModalData,
	values: EventFormValues,
	options: OpenCreateModalOptions
): void {
	const settings = bundle.settingsStore.currentSettings;
	const saveData = buildEventSaveData(values, settings, {}, new Set(), bundle.plugin.deviceRoleStore.data.readOnly);

	if (saveData.virtual) {
		void bundle.createVirtualEvent(saveData);
		return;
	}

	bundle
		.createEvent(saveData)
		.then(async (filePath) => {
			if (!filePath) return;
			// A pending "Create new event with stopwatch" session is still a
			// {create, filePath: null} state; rebind it to the new file so Stop,
			// Edit Event and the ring target it instead of creating a duplicate.
			// Only for the session's own Edit Event: any other create would hijack it.
			if (options.forActiveSession) {
				MinimizedModalManager.upgradeCreateToEdit(filePath, {
					frontmatter: saveData.preservedFrontmatter,
					formState: values.formState,
				});
			}
			setExtendedPropSafe(eventData, "filePath", filePath);
			if (options.openCreatedInNewTab) {
				await openFileInNewTab(app, filePath);
			}
		})
		.catch((error: unknown) => console.error("[EventCreate] Error creating event:", error));
}
