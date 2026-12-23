import {
	frontmatterFormChanges,
	parseIntoList,
	requireEdits,
	serializeFrontmatterValue,
} from "@real1ty/obsidian-plugins";
import { openConfirmation, showReactModal } from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";

import {
	createDefaultState,
	DEFAULT_RECURRING_FORM_STATE,
	toTemporalFormFields,
	type EventFormState,
} from "../../../components/modals/event/event-form-state";
import { loadSimpleFieldValues } from "../../../components/modals/event/event-frontmatter-mapper";
import { CSS_PREFIX } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import { MinimizedModalManager, type MinimizedModalState } from "../../../core/minimized-modal-manager";
import type { Frontmatter } from "../../../types";
import type { UpdateEventData } from "../../../types/event-boundaries";
import type { SingleCalendarConfig } from "../../../types/settings";
import { lastDayOfSpan } from "../../../utils/dates/all-day";
import { isWeekdaySupported, parseRecurrenceType } from "../../../utils/dates/recurring";
import { getEventName } from "../../../utils/events/naming";
import { extractInstanceDate, extractZettelId, removeZettelId } from "../../../utils/events/zettel-id";
import { categorizeProperties, formatDateOnly, formatDateTimeForInput } from "../../../utils/format";
import { getVirtualKind } from "../../../utils/frontmatter/extended-props";
import { allDaySpanOf, temporalKindOf } from "../../../utils/frontmatter/predicates";
import { getInternalProperties } from "../../../utils/frontmatter/props";
import { getFileAndFrontmatter } from "../../../utils/obsidian";
import { buildEventSaveData } from "../../event-form/build-event-save-data";
import { EventForm, type EventFormValues } from "../../event-form/event-form";
import { decideNoteContentSave } from "../../event-form/note-content-save-decision";
import type { EventModalData } from "./event-create-modal";
import {
	openSavePresetFlow,
	saveMinimizedModalState,
	serializeProps,
	setExtendedPropSafe,
} from "./shared-modal-helpers";

interface OpenEditModalOptions {
	restoreState?: MinimizedModalState;
	onBeforeOpen?: () => void;
	/**
	 * Whether to ensure a ZettelID is appended to the event on save. Defaults to
	 * true. Mirrors the imperative `EventEditModal.setEnsureZettelIdOnSave(...)`
	 * setter so callers that need to bypass ZettelID generation (e.g. importing
	 * external events with their own IDs) can opt out.
	 */
	ensureZettelIdOnSave?: boolean;
}

export interface EditFormDerivedState {
	initialState: EventFormState;
	baselineFrontmatter: Frontmatter;
	baselineTitle: string;
	originalFrontmatter: Frontmatter;
	originalCustomPropertyKeys: Set<string>;
	customPropsInit: Record<string, string>;
	originalZettelId: string | null;
	instanceDateStr: string | null;
	titleHadInstanceDate: boolean;
}

function toDateInput(value: unknown): string | Date | null {
	return typeof value === "string" || value instanceof Date ? value : null;
}

function getIndexedFrontmatter(
	bundle: Readonly<{ fileRepository?: { getByPath?: (filePath: string) => Frontmatter | undefined } }>,
	filePath: string
): Frontmatter | undefined {
	return bundle.fileRepository?.getByPath?.(filePath);
}

export function deriveEditFormState(
	app: App,
	bundle: CalendarBundle,
	eventData: EventModalData,
	restoreState?: MinimizedModalState
): EditFormDerivedState {
	const settings = bundle.settingsStore.currentSettings;
	const filePath = eventData.extendedProps?.filePath ?? null;

	// A restored draft must compare against what it originally read, not a newer note.
	let originalFrontmatter: Frontmatter = { ...restoreState?.originalFrontmatter };
	if (!restoreState && filePath && getVirtualKind(eventData) === "none") {
		const indexedFrontmatter = getIndexedFrontmatter(bundle, filePath);
		if (indexedFrontmatter) {
			originalFrontmatter = { ...indexedFrontmatter };
		} else {
			try {
				const { frontmatter } = getFileAndFrontmatter(app, filePath);
				originalFrontmatter = { ...frontmatter };
			} catch (error) {
				console.error("[EventEdit] Error loading existing frontmatter:", error);
			}
		}
	}

	const { originalZettelId, instanceDateStr, titleHadInstanceDate, displayTitle } = extractTitleMetadata(
		eventData.title || "",
		filePath
	);

	const simpleFieldValues = loadSimpleFieldValues(originalFrontmatter, settings);
	const categories = parseIntoList(originalFrontmatter[settings.categoryProp]);
	const participants = settings.participantsProp ? parseIntoList(originalFrontmatter[settings.participantsProp]) : [];
	const prerequisites = settings.prerequisiteProp
		? parseIntoList(originalFrontmatter[settings.prerequisiteProp], { splitCommas: false }).filter((p) => p.trim())
		: [];

	const useNoteFields = Boolean(restoreState || (filePath && Object.keys(originalFrontmatter).length));
	const noteTitle = settings.titleProp ? originalFrontmatter[settings.titleProp] : undefined;
	const baselineTitle =
		typeof noteTitle === "string"
			? removeZettelId(noteTitle)
			: restoreState
				? (getEventName(settings.titleProp, originalFrontmatter, filePath, settings.calendarTitleProp) ?? displayTitle)
				: displayTitle;
	const noteTemporalKind = useNoteFields ? temporalKindOf(originalFrontmatter, settings) : "untracked";
	const allDay = noteTemporalKind === "untracked" ? (eventData.allDay ?? false) : noteTemporalKind === "allDay";
	const allDaySpan = useNoteFields ? allDaySpanOf(originalFrontmatter, settings) : null;
	const startDate = toDateInput(originalFrontmatter[settings.startDateProp]);
	const endDate = toDateInput(originalFrontmatter[settings.endDateProp]);
	const startDay = toDateInput(allDaySpan?.start ?? originalFrontmatter[settings.startDayProp]);
	const endDay = toDateInput(allDaySpan ? allDaySpan.end : originalFrontmatter[settings.endDayProp]);
	const noteTemporalFields = {
		startDate: startDate ? formatDateTimeForInput(startDate) : "",
		endDate: endDate ? formatDateTimeForInput(endDate) : "",
		startDay: startDay ? formatDateOnly(startDay) : "",
		endDay: endDay ? lastDayOfSpan(formatDateOnly(endDay)) : "",
	};
	const eventTemporalFields = toTemporalFormFields(eventData);
	// Live calendar gestures (drag/resize) update eventData before metadataCache catches up.
	const temporalFields = useNoteFields
		? restoreState
			? noteTemporalFields
			: {
					startDate: eventTemporalFields.startDate || noteTemporalFields.startDate,
					endDate: eventData.end != null ? eventTemporalFields.endDate : noteTemporalFields.endDate,
					startDay: eventTemporalFields.startDay || noteTemporalFields.startDay,
					endDay: eventData.end != null ? eventTemporalFields.endDay : noteTemporalFields.endDay,
				}
		: eventTemporalFields;
	const baselineState: EventFormState = {
		...createDefaultState(),
		title: baselineTitle,
		allDay,
		virtual: eventData.extendedProps?.["virtualKind"] === "manual",
		...temporalFields,
		categories,
		participants,
		prerequisites,
		location: simpleFieldValues.location ?? "",
		icon: simpleFieldValues.icon ?? "",
		breakMinutes: simpleFieldValues.breakMinutes ?? "",
		markAsDone: simpleFieldValues.markAsDone ?? false,
		skip: simpleFieldValues.skip ?? false,
		notifyBefore: loadNotifyBefore(originalFrontmatter, settings, allDay),
		recurring: loadRecurringState(originalFrontmatter, settings),
	};

	const { displayProperties: tileProperties, otherProperties } = categorizeProperties(
		originalFrontmatter,
		settings,
		allDay
	);
	// Tile display settings must not create a second editor for dedicated fields.
	const internalProperties = getInternalProperties(settings);
	const displayProperties = tileProperties.filter(([key]) => !internalProperties.has(key));
	const originalCustomPropertyKeys = new Set([
		...displayProperties.map(([k]) => k),
		...otherProperties.map(([k]) => k),
	]);

	const customPropsInit: Record<string, string> = {};
	for (const [k, v] of [...displayProperties, ...otherProperties]) {
		customPropsInit[k] = serializeFrontmatterValue(v);
	}

	return {
		initialState: restoreState?.formState ?? baselineState,
		// Normalize both sides through the same writer: absent/empty properties and
		// scalar/list serialization must not masquerade as edits to untouched fields.
		baselineFrontmatter: buildEventSaveData(
			{ formState: baselineState, customProperties: customPropsInit, initialMarkAsDoneState: baselineState.markAsDone },
			settings,
			originalFrontmatter,
			originalCustomPropertyKeys,
			true
		).preservedFrontmatter,
		baselineTitle: baselineState.title,
		originalFrontmatter,
		originalCustomPropertyKeys,
		customPropsInit,
		originalZettelId,
		instanceDateStr,
		titleHadInstanceDate,
	};
}

export function openEventEditModal(
	app: App,
	bundle: CalendarBundle,
	eventData: EventModalData,
	options: OpenEditModalOptions = {}
): void {
	const {
		initialState,
		baselineFrontmatter,
		baselineTitle,
		originalFrontmatter,
		originalCustomPropertyKeys,
		customPropsInit,
		originalZettelId,
		instanceDateStr,
		titleHadInstanceDate,
	} = deriveEditFormState(app, bundle, eventData, options.restoreState);

	const restoreState = options.restoreState;

	options.onBeforeOpen?.();
	const ensureZettelIdOnSave = options.ensureZettelIdOnSave ?? true;

	showReactModal({
		app,
		cls: "prisma-event-modal",
		enlargeable: true,
		cssPrefix: CSS_PREFIX,
		render: (close) => (
			<EventForm
				mode="edit"
				bundle={bundle}
				initialState={initialState}
				initialCustomProperties={
					restoreState?.customProperties ? serializeProps(restoreState.customProperties) : customPropsInit
				}
				originalFrontmatter={originalFrontmatter}
				originalCustomPropertyKeys={originalCustomPropertyKeys}
				currentFilePath={eventData.extendedProps?.filePath ?? null}
				isVirtualEvent={getVirtualKind(eventData) !== "none"}
				initialContentDirty={restoreState?.contentDirty}
				initialContentChangedOnDisk={restoreState?.contentChangedOnDisk}
				onSubmit={async (values) => {
					const saved = await handleEditSubmit(
						app,
						bundle,
						eventData,
						values,
						originalFrontmatter,
						baselineFrontmatter,
						baselineTitle,
						originalCustomPropertyKeys,
						originalZettelId,
						instanceDateStr,
						titleHadInstanceDate,
						ensureZettelIdOnSave
					);
					if (saved) close();
				}}
				onCancel={close}
				onMinimize={(values) => {
					saveMinimizedModalState(
						values,
						"edit",
						eventData.extendedProps?.filePath ?? null,
						originalFrontmatter,
						bundle
					);
					close();
				}}
				onSavePreset={(state, customProps) => openSavePresetFlow(app, bundle, state, customProps)}
			/>
		),
	});
}

interface TitleMetadata {
	originalZettelId: string | null;
	instanceDateStr: string | null;
	titleHadInstanceDate: boolean;
	displayTitle: string;
}

function extractTitleMetadata(rawTitle: string, filePath: string | null): TitleMetadata {
	let originalZettelId: string | null = null;
	let displayTitle = rawTitle;

	if (rawTitle) {
		const zettelId = extractZettelId(rawTitle);
		if (zettelId) {
			originalZettelId = `-${zettelId}`;
			displayTitle = removeZettelId(rawTitle);
		}
	}

	const basename = filePath?.split("/").pop()?.replace(/\.md$/, "") || "";
	let instanceDateStr: string | null = null;
	let titleHadInstanceDate = false;

	if (basename) {
		if (!originalZettelId) {
			const zettelIdFromPath = extractZettelId(basename);
			if (zettelIdFromPath) originalZettelId = `-${zettelIdFromPath}`;
		}
		const instanceDate = extractInstanceDate(basename);
		if (instanceDate) {
			instanceDateStr = instanceDate;
			titleHadInstanceDate = displayTitle.includes(instanceDate);
		}
	}

	return { originalZettelId, instanceDateStr, titleHadInstanceDate, displayTitle };
}

async function handleEditSubmit(
	app: App,
	bundle: CalendarBundle,
	eventData: EventModalData,
	values: EventFormValues,
	originalFrontmatter: Frontmatter,
	baselineFrontmatter: Frontmatter,
	baselineTitle: string,
	originalCustomPropertyKeys: Set<string>,
	originalZettelId: string | null,
	instanceDateStr: string | null,
	titleHadInstanceDate: boolean,
	ensureZettelIdOnSave: boolean
): Promise<boolean> {
	const settings = bundle.settingsStore.currentSettings;
	const saveData = buildEventSaveData(
		values,
		settings,
		originalFrontmatter,
		originalCustomPropertyKeys,
		bundle.plugin.deviceRoleStore.data.readOnly
	);

	saveData.title = composeTitleWithZettel(
		values.formState.title,
		originalZettelId,
		instanceDateStr,
		titleHadInstanceDate
	);
	saveData.filePath = eventData.extendedProps?.filePath ?? null;
	const contentDecision = decideNoteContentSave(values.contentDirty ?? false, values.contentChangedOnDisk ?? false);
	if (contentDecision === "confirm-then-write") {
		const confirmed = await openConfirmation(app, {
			title: "Overwrite changed note content?",
			message: "This note changed on disk while you were editing its content. Saving will overwrite that change.",
			confirmLabel: "Overwrite content",
			cancelLabel: "Keep editing",
			destructive: true,
		});
		if (confirmed === null) return false;
	}
	if (contentDecision === "skip") {
		Reflect.deleteProperty(saveData, "content");
	} else {
		saveData.content = values.formState.content;
	}

	const wasManualVirtual = eventData.extendedProps?.["virtualKind"] === "manual";
	const virtualEventId = eventData.extendedProps?.["virtualEventId"] as string | undefined;

	if (saveData.virtual && wasManualVirtual && virtualEventId) {
		void bundle.virtualEventStore.updateFromEventData(virtualEventId, saveData);
		return true;
	}

	if (saveData.virtual && !wasManualVirtual && saveData.filePath) {
		void bundle.convertToVirtual(saveData.filePath);
		return true;
	}

	if (!saveData.virtual && wasManualVirtual && virtualEventId) {
		void bundle.convertToReal(virtualEventId);
		return true;
	}

	if (!saveData.filePath) {
		console.error("[EventEdit] Broken invariant: updateEvent reached without filePath.");
		return false;
	}

	// Normalised exactly like the baseline (read-only: no automatic "already notified"
	// stamp), so only what the user changed counts — the stamp alone is not an edit.
	const userFrontmatter = buildEventSaveData(
		values,
		settings,
		originalFrontmatter,
		originalCustomPropertyKeys,
		true
	).preservedFrontmatter;
	if (
		saveData.content === undefined &&
		!requireEdits(
			{ frontmatter: baselineFrontmatter, title: baselineTitle },
			{ frontmatter: userFrontmatter, title: values.formState.title }
		)
	) {
		return true;
	}

	const patch = frontmatterFormChanges(baselineFrontmatter, saveData.preservedFrontmatter);
	const titleChanged = values.formState.title !== baselineTitle;
	const updateData: UpdateEventData = {
		...saveData,
		filePath: saveData.filePath,
		title: titleChanged ? saveData.title : baselineTitle,
	};

	try {
		const newFilePath = await bundle.updateEvent(updateData, {
			ensureZettelId: ensureZettelIdOnSave,
			patch,
			renameTitle: titleChanged,
		});
		if (newFilePath && newFilePath !== saveData.filePath) {
			setExtendedPropSafe(eventData, "filePath", newFilePath);
			// The save renamed the file; a session (or draft) bound to the old path
			// must follow it, or its next write or Edit Event hits a missing file.
			const minState = MinimizedModalManager.getState();
			if (minState && minState.modalType === "edit" && minState.filePath === saveData.filePath) {
				// Title too: the indexer's rename echo can land before this patch and
				// is then ignored as "not our file", leaving the pill on the old name.
				MinimizedModalManager.updateSessionDetails({ filePath: newFilePath, title: values.formState.title });
			}
		}
		return newFilePath !== null;
	} catch (error) {
		console.error("[EventEdit] Error updating event:", error);
		return false;
	}
}

export function composeTitleWithZettel(
	userTitle: string,
	originalZettelId: string | null,
	instanceDateStr: string | null,
	titleHadInstanceDate: boolean
): string {
	if (!originalZettelId) return userTitle;
	if (instanceDateStr && !titleHadInstanceDate) {
		return `${userTitle} ${instanceDateStr}${originalZettelId}`;
	}
	return `${userTitle}${originalZettelId}`;
}

function loadRecurringState(fm: Frontmatter, settings: SingleCalendarConfig) {
	const rruleType = fm[settings.rruleProp] as string | undefined;
	if (!rruleType) {
		return { ...DEFAULT_RECURRING_FORM_STATE };
	}

	const weekdays: string[] = [];
	if (isWeekdaySupported(rruleType)) {
		const rruleSpec = fm[settings.rruleSpecProp] as string | undefined;
		if (rruleSpec) {
			weekdays.push(...rruleSpec.split(",").map((d) => d.trim().toLowerCase()));
		}
	}

	const parsed = parseRecurrenceType(rruleType);
	const untilDate = fm[settings.rruleUntilProp];
	const futureCount = fm[settings.futureInstancesCountProp];
	const generatePast = fm[settings.generatePastEventsProp];

	return {
		enabled: true,
		rruleType,
		weekdays,
		customFreq: parsed?.freq ?? "DAILY",
		customInterval: parsed?.interval.toString() ?? "1",
		untilDate: typeof untilDate === "string" ? formatDateOnly(untilDate) : "",
		futureInstancesCount: typeof futureCount === "number" && futureCount > 0 ? String(futureCount) : "",
		generatePastEvents: generatePast === true,
	};
}

function loadNotifyBefore(fm: Frontmatter, settings: SingleCalendarConfig, isAllDay: boolean): string {
	if (!settings.enableNotifications) return "";
	const propName = isAllDay ? settings.daysBeforeProp : settings.minutesBeforeProp;
	const value = fm[propName];
	return typeof value === "number" && value >= 0 ? value.toString() : "";
}
