import {
	DateRangePicker,
	ModalSchemaForm,
	openReactModal,
	SchemaForm,
	useZodForm,
} from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWatch } from "react-hook-form";
import { z } from "zod";

import { EventFilterFormFields, TIMEZONE_LABELS } from "../../../components/settings/integration-shared";
import { cls, tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import {
	EXPORT_TIME_RANGES,
	getEventsDateAxisBounds,
	getPresetInclusiveDateSpan,
	selectEventsForExport,
	type ExportOptions,
	type ExportTimeRange,
} from "../../../core/integrations/ics-export";
import type { CalendarEvent } from "../../../types/calendar";
import type { FilterPreset } from "../../../types/settings";
import { resolveFilterPresetExpression } from "../../../utils/filters/logic";
import { filterPresetFieldOverride } from "../filter-preset-field";

const CUSTOM_TIME_RANGE = "custom" as const;

const CalendarSelectSchema = z.object({
	calendar: z.string().min(1).default("").meta({ title: "Calendar" }),
	timezone: z.string().min(1).default("UTC").meta({ title: "Timezone" }),
	excludeSkipped: z.boolean().default(true).meta({ title: "Exclude skipped events" }),
	timeRange: z
		.enum([...EXPORT_TIME_RANGES.keys, CUSTOM_TIME_RANGE])
		.default("all")
		.meta({ title: "Time range" })
		.describe("Only export events whose dates overlap this period"),
	...EventFilterFormFields,
});

type CalendarSelectValues = z.infer<typeof CalendarSelectSchema>;

export interface CalendarSelectSubmitValues extends Omit<CalendarSelectValues, "timeRange"> {
	timeRange: ExportTimeRange;
	startDate?: string | undefined;
	endDate?: string | undefined;
}

interface CustomDateRange {
	startDate: string;
	endDate: string;
}

// Stable identity so the preset dropdown's options memo doesn't churn.
const NO_PRESETS: FilterPreset[] = [];
const EMPTY_AXIS = { startDate: "", endDate: "" };

const TOP_SECTIONS = [{ fields: ["calendar", "timezone", "excludeSkipped", "timeRange"] }];
const FILTER_SECTIONS = [{ fields: ["filterPreset", "filterExpression"] }];

export interface CalendarSelectFormProps {
	calendars: CalendarBundle[];
	onSubmit: (values: CalendarSelectSubmitValues) => void;
	onCancel: () => void;
}

function resolveCalendarExportDefaults(bundle: CalendarBundle | undefined): {
	timeRange: ExportTimeRange;
	filterPreset: string;
	filterExpression: string;
} {
	const settings = bundle?.settingsStore.currentSettings;
	const timeRange = settings?.defaultExportTimeRange ?? "all";
	const presetName = settings?.defaultExportFilterPreset ?? "";
	const filterExpression = resolveFilterPresetExpression(settings?.filterPresets ?? NO_PRESETS, presetName);
	return {
		timeRange,
		filterPreset: filterExpression ? presetName : "",
		filterExpression,
	};
}

function filterNonDateEvents(
	bundle: CalendarBundle,
	excludeSkipped: boolean,
	filterExpression: string
): CalendarEvent[] | Error {
	try {
		return selectEventsForExport(bundle.eventStore.getAllEvents(), {
			excludeSkipped,
			timeRange: "all",
			filterExpression,
		});
	} catch (error) {
		return error instanceof Error ? error : new Error(String(error));
	}
}

function countExportable(
	bundle: CalendarBundle,
	excludeSkipped: boolean,
	timeRange: CalendarSelectValues["timeRange"],
	customRange: CustomDateRange | null,
	filterExpression: string
): number | Error {
	try {
		const isCustom = timeRange === CUSTOM_TIME_RANGE && customRange !== null;
		return selectEventsForExport(bundle.eventStore.getAllEvents(), {
			excludeSkipped,
			firstDayOfWeek: bundle.settingsStore.currentSettings.firstDayOfWeek,
			filterExpression,
			...(isCustom
				? { startDate: customRange.startDate, endDate: customRange.endDate }
				: { timeRange: timeRange === CUSTOM_TIME_RANGE ? "all" : timeRange }),
		}).length;
	} catch (error) {
		return error instanceof Error ? error : new Error(String(error));
	}
}

function formatRangeSummary(selectedCount: number | Error | undefined, totalMatching: number | null): string {
	if (selectedCount instanceof Error || totalMatching === null) return "Invalid filter";
	const count = selectedCount ?? 0;
	if (count === totalMatching) return `${count} ${count === 1 ? "event" : "events"}`;
	return `${count} of ${totalMatching} events`;
}

function resolveActiveDateRange(
	timeRange: CalendarSelectValues["timeRange"],
	customRange: CustomDateRange | null,
	firstDayOfWeek: number,
	axisBounds: { minDate: string; maxDate: string } | null
): CustomDateRange {
	if (timeRange === CUSTOM_TIME_RANGE && customRange) return customRange;
	if (timeRange !== CUSTOM_TIME_RANGE && timeRange !== "all") {
		return getPresetInclusiveDateSpan(timeRange, new Date(), firstDayOfWeek) ?? EMPTY_AXIS;
	}
	return axisBounds ? { startDate: axisBounds.minDate, endDate: axisBounds.maxDate } : EMPTY_AXIS;
}

export function CalendarSelectForm({ calendars, onSubmit, onCancel }: CalendarSelectFormProps) {
	const initialBundle = calendars.at(0);
	const initialDefaults = resolveCalendarExportDefaults(initialBundle);
	const form = useZodForm({
		schema: CalendarSelectSchema,
		defaultValues: {
			...CalendarSelectSchema.parse({}),
			calendar: initialBundle?.calendarId ?? "",
			...initialDefaults,
		},
	});

	const [customRange, setCustomRange] = useState<CustomDateRange | null>(null);

	const [calendarId, excludeSkipped, timeRange, filterExpression] = useWatch({
		control: form.control,
		name: ["calendar", "excludeSkipped", "timeRange", "filterExpression"],
	});
	const effectiveCustomRange = timeRange === CUSTOM_TIME_RANGE ? customRange : null;

	const prevCalendarIdRef = useRef(calendarId);
	useEffect(() => {
		if (prevCalendarIdRef.current === calendarId) return;
		prevCalendarIdRef.current = calendarId;

		const nextDefaults = resolveCalendarExportDefaults(calendars.find((b) => b.calendarId === calendarId));
		const { dirtyFields } = form.formState;
		if (!dirtyFields.timeRange) {
			form.resetField("timeRange", { defaultValue: nextDefaults.timeRange });
		}
		if (!dirtyFields.filterExpression && !dirtyFields.filterPreset) {
			form.resetField("filterPreset", { defaultValue: nextDefaults.filterPreset });
			form.resetField("filterExpression", { defaultValue: nextDefaults.filterExpression });
		}
	}, [calendarId, calendars, form]);

	const selectedBundle = calendars.find((b) => b.calendarId === calendarId);
	const filterPresets = selectedBundle?.settingsStore.currentSettings.filterPresets ?? NO_PRESETS;
	const firstDayOfWeek = selectedBundle?.settingsStore.currentSettings.firstDayOfWeek ?? 1;

	const { totalMatching, axisBounds } = useMemo(() => {
		const bundle = calendars.find((b) => b.calendarId === calendarId);
		const filtered = bundle ? filterNonDateEvents(bundle, excludeSkipped, filterExpression) : [];
		return filtered instanceof Error
			? { totalMatching: null, axisBounds: null }
			: { totalMatching: filtered.length, axisBounds: getEventsDateAxisBounds(filtered) };
	}, [calendars, calendarId, excludeSkipped, filterExpression]);

	const activeDateRange = resolveActiveDateRange(timeRange, effectiveCustomRange, firstDayOfWeek, axisBounds);

	const handleDateRangeChange = useCallback(
		(startDate: string, endDate: string) => {
			setCustomRange({ startDate, endDate });
			if (timeRange !== CUSTOM_TIME_RANGE) {
				form.setValue("timeRange", CUSTOM_TIME_RANGE, { shouldDirty: true });
			}
		},
		[form, timeRange]
	);

	const counts = useMemo(
		() =>
			new Map(
				calendars.map((b) => [
					b.calendarId,
					countExportable(b, excludeSkipped, timeRange, effectiveCustomRange, filterExpression),
				])
			),
		[calendars, excludeSkipped, timeRange, effectiveCustomRange, filterExpression]
	);

	const calendarOptions = useMemo(
		() =>
			Object.fromEntries(
				calendars.map((b) => {
					const count = counts.get(b.calendarId);
					const suffix = count instanceof Error ? "invalid filter" : `${count} events`;
					return [b.calendarId, `${b.settingsStore.currentSettings.name} (${suffix})`];
				})
			),
		[calendars, counts]
	);

	const timeRangeOptions = useMemo<Record<string, string>>(
		() =>
			timeRange === CUSTOM_TIME_RANGE
				? { ...EXPORT_TIME_RANGES.labels, [CUSTOM_TIME_RANGE]: "Custom range" }
				: EXPORT_TIME_RANGES.labels,
		[timeRange]
	);

	const selectedCount = counts.get(calendarId);
	const filterError = selectedCount instanceof Error ? selectedCount.message : null;
	const dateSummary = formatRangeSummary(selectedCount, totalMatching);
	const datePickerDisabled = filterError !== null || (timeRange === "all" && axisBounds === null);

	const handleFormSubmit = useCallback(
		(values: CalendarSelectValues) => {
			const isCustom = values.timeRange === CUSTOM_TIME_RANGE && effectiveCustomRange !== null;
			onSubmit({
				calendar: values.calendar,
				timezone: values.timezone,
				excludeSkipped: values.excludeSkipped,
				filterPreset: values.filterPreset,
				filterExpression: values.filterExpression,
				timeRange: values.timeRange === CUSTOM_TIME_RANGE ? "all" : values.timeRange,
				...(isCustom ? { startDate: effectiveCustomRange.startDate, endDate: effectiveCustomRange.endDate } : {}),
			});
		},
		[effectiveCustomRange, onSubmit]
	);

	return (
		<ModalSchemaForm
			form={form}
			onSubmit={handleFormSubmit}
			onCancel={onCancel}
			submitLabel="Export"
			submitDisabled={filterError !== null}
			submitTestId={tid("ics-export-submit")}
			cancelTestId={tid("ics-export-cancel")}
		>
			<div className={cls("ics-export-form")}>
				<SchemaForm
					form={form}
					schema={CalendarSelectSchema}
					sections={TOP_SECTIONS}
					fieldOverrides={{
						calendar: { options: calendarOptions },
						timezone: { options: TIMEZONE_LABELS },
						timeRange: { options: timeRangeOptions },
					}}
					testIdPrefix={tid("ics-export-")}
				/>
				<div className={cls("ics-export-date-range")} data-testid={tid("ics-export-date-range")}>
					<DateRangePicker
						startDate={activeDateRange.startDate}
						endDate={activeDateRange.endDate}
						axisBounds={axisBounds}
						disabled={datePickerDisabled}
						summary={dateSummary}
						testIdPrefix={tid("ics-export-date-")}
						onChange={handleDateRangeChange}
					/>
				</div>
				<SchemaForm
					form={form}
					schema={CalendarSelectSchema}
					sections={FILTER_SECTIONS}
					fieldOverrides={{
						filterPreset: filterPresetFieldOverride(filterPresets, tid("ics-export-control-filterPreset")),
					}}
					testIdPrefix={tid("ics-export-")}
				/>
			</div>
			{filterError && (
				<p className={cls("ics-import-error")} data-testid={tid("ics-export-filter-error")}>
					{filterError}
				</p>
			)}
		</ModalSchemaForm>
	);
}

export function openCalendarSelectModal(app: App, calendars: CalendarBundle[]): Promise<ExportOptions | null> {
	return openReactModal<ExportOptions>({
		app,
		title: "Export calendar",
		testId: tid("modal-calendar-select"),
		render: (submit, cancel) => (
			<CalendarSelectForm
				calendars={calendars}
				onSubmit={(values) => {
					const bundle = calendars.find((b) => b.calendarId === values.calendar);
					if (!bundle) return;
					submit({
						bundle,
						timezone: values.timezone,
						excludeSkipped: values.excludeSkipped,
						timeRange: values.timeRange,
						...(values.startDate !== undefined ? { startDate: values.startDate } : {}),
						...(values.endDate !== undefined ? { endDate: values.endDate } : {}),
						filterExpression: values.filterExpression,
					});
				}}
				onCancel={cancel}
			/>
		),
	});
}
