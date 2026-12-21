import { parseIntoList } from "@real1ty/obsidian-plugins";
import { z } from "zod";

import {
	EventEditableFormFieldsSchema,
	NonNegativeInt,
	PositiveFloat,
	PositiveInt,
} from "../../../types/event-boundaries";
import { DEFAULT_RECURRENCE_TYPE } from "../../../types/recurring";
import type { EventPreset } from "../../../types/settings";
import { lastDayOfSpan } from "../../../utils/dates/all-day";
import { formatDateOnly, formatDateTimeForInput } from "../../../utils/format";

export const RecurringFormStateSchema = z.object({
	enabled: z.boolean().default(false),
	rruleType: z.string().default(DEFAULT_RECURRENCE_TYPE),
	weekdays: z.array(z.string()).default([]),
	customFreq: z.string().default("DAILY"),
	customInterval: z.string().default("1"),
	untilDate: z.string().default(""),
	futureInstancesCount: z.string().default(""),
	generatePastEvents: z.boolean().default(false),
});
export type RecurringFormState = z.infer<typeof RecurringFormStateSchema>;

export const DEFAULT_RECURRING_FORM_STATE: RecurringFormState = RecurringFormStateSchema.parse({});

export const CustomPropertyEntrySchema = z.object({
	key: z.string().default(""),
	value: z.string().default(""),
});
export type CustomPropertyEntry = z.infer<typeof CustomPropertyEntrySchema>;

export const EventFormMetadataSchema = EventEditableFormFieldsSchema.omit({ notifyBefore: true });
export type EventFormMetadata = z.infer<typeof EventFormMetadataSchema>;

export const EventFormStateSchema = z
	.object({
		title: z.string().default(""),
		allDay: z.boolean().default(false),
		virtual: z.boolean().default(false),
		startDate: z.string().default(""),
		endDate: z.string().default(""),
		startDay: z.string().default(""),
		endDay: z.string().default(""),
		categories: z.array(z.string()).default([]),
		participants: z.array(z.string()).default([]),
		prerequisites: z.array(z.string()).default([]),
		notifyBefore: z.string().default(""),
		recurring: RecurringFormStateSchema.default(DEFAULT_RECURRING_FORM_STATE),
		customPropertiesDisplay: z.array(CustomPropertyEntrySchema).default([]),
		customPropertiesOther: z.array(CustomPropertyEntrySchema).default([]),
		content: z.string().default(""),
	})
	.extend(EventFormMetadataSchema.shape);

export type EventFormState = z.infer<typeof EventFormStateSchema>;

export function createDefaultState(): EventFormState {
	return EventFormStateSchema.parse({});
}

export function applyPresetToState(state: EventFormState, preset: EventPreset): EventFormState {
	const patch: Record<string, unknown> = {};

	const directKeys = ["title", "allDay", "location", "icon", "skip", "markAsDone"] as const;
	for (const key of directKeys) {
		if (preset[key] !== undefined) patch[key] = preset[key];
	}

	if (preset["categories"] !== undefined) patch["categories"] = parseIntoList(preset["categories"]);
	if (preset["participants"] !== undefined) patch["participants"] = parseIntoList(preset["participants"]);
	if (preset["breakMinutes"] !== undefined) patch["breakMinutes"] = preset["breakMinutes"].toString();
	if (preset["notifyBefore"] !== undefined) patch["notifyBefore"] = preset["notifyBefore"].toString();

	if (preset["rruleType"]) {
		patch["recurring"] = {
			...state.recurring,
			enabled: true,
			rruleType: preset["rruleType"],
			...(preset["rruleSpec"] && { weekdays: preset["rruleSpec"].split(",").map((d) => d.trim().toLowerCase()) }),
			...(preset["futureInstancesCount"] !== undefined && {
				futureInstancesCount: preset["futureInstancesCount"].toString(),
			}),
		};
	}

	return EventFormStateSchema.parse({ ...state, ...patch });
}

export function extractPresetFromState(state: EventFormState): Partial<EventPreset> {
	const preset: Partial<EventPreset> = {};

	if (state.title) preset.title = state.title;
	preset.allDay = state.allDay;
	if (state.categories.length > 0) preset.categories = state.categories.join(", ");

	const textFields = { location: "location", icon: "icon" } as const;
	for (const [stateKey, presetKey] of Object.entries(textFields)) {
		const val = (state[stateKey as keyof EventFormState] as string).trim();
		if (val) (preset as Record<string, unknown>)[presetKey] = val;
	}

	if (state.participants.length > 0) preset.participants = state.participants.join(", ");

	const breakValue = PositiveFloat.parse(state.breakMinutes);
	if (breakValue !== undefined) preset.breakMinutes = breakValue;

	preset.skip = state.skip;
	preset.markAsDone = state.markAsDone;

	const notifyValue = NonNegativeInt.parse(state.notifyBefore);
	if (notifyValue !== undefined) preset.notifyBefore = notifyValue;

	if (state.recurring.enabled) {
		preset.rruleType = state.recurring.rruleType;
		if (state.recurring.weekdays.length > 0) preset.rruleSpec = state.recurring.weekdays.join(", ");
		const futureCount = PositiveInt.parse(state.recurring.futureInstancesCount);
		if (futureCount !== undefined) preset.futureInstancesCount = futureCount;
	}

	return preset;
}

type TemporalFormFields = Pick<EventFormState, "startDate" | "endDate" | "startDay" | "endDay">;

/**
 * The form's timing fields for an event being opened. All-day events show the
 * inclusive last day; the stored end is exclusive ([[decision-all-day-spans-use-exclusive-end-dates]]).
 */
export function toTemporalFormFields(event: {
	start: string | Date | null;
	end?: string | Date | null | undefined;
	allDay?: boolean | undefined;
}): TemporalFormFields {
	const { start, end, allDay } = event;
	return {
		startDate: start ? formatDateTimeForInput(start) : "",
		endDate: end ? formatDateTimeForInput(end) : "",
		startDay: allDay && start ? formatDateOnly(start) : "",
		endDay: allDay && end ? lastDayOfSpan(formatDateOnly(end)) : "",
	};
}
