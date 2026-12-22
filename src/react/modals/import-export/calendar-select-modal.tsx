import { ModalSchemaForm, openReactModal, SchemaForm, useZodForm } from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";
import { useEffect, useMemo, useRef } from "react";
import { useWatch } from "react-hook-form";
import { z } from "zod";

import { EventFilterFormFields, TIMEZONE_LABELS } from "../../../components/settings/integration-shared";
import { cls, tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import {
	EXPORT_TIME_RANGE_LABELS,
	ExportTimeRangeSchema,
	selectEventsForExport,
	type ExportOptions,
	type ExportTimeRange,
} from "../../../core/integrations/ics-export";
import type { FilterPreset } from "../../../types/settings";
import { resolveFilterPresetExpression } from "../../../utils/filters/logic";
import { filterPresetFieldOverride } from "../filter-preset-field";

const CalendarSelectSchema = z.object({
	calendar: z.string().min(1).default("").meta({ title: "Calendar" }),
	timezone: z.string().min(1).default("UTC").meta({ title: "Timezone" }),
	excludeSkipped: z.boolean().default(true).meta({ title: "Exclude skipped events" }),
	timeRange: ExportTimeRangeSchema.default("all")
		.meta({ title: "Time range", enumLabels: EXPORT_TIME_RANGE_LABELS })
		.describe("Only export events whose dates overlap this period"),
	...EventFilterFormFields,
});

type CalendarSelectValues = z.infer<typeof CalendarSelectSchema>;

// Stable identity so the preset dropdown's options memo doesn't churn.
const NO_PRESETS: FilterPreset[] = [];

export interface CalendarSelectFormProps {
	calendars: CalendarBundle[];
	onSubmit: (values: CalendarSelectValues) => void;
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

function countExportable(
	bundle: CalendarBundle,
	excludeSkipped: boolean,
	timeRange: ExportTimeRange,
	filterExpression: string
): number | Error {
	try {
		return selectEventsForExport(bundle.eventStore.getAllEvents(), {
			excludeSkipped,
			timeRange,
			firstDayOfWeek: bundle.settingsStore.currentSettings.firstDayOfWeek,
			filterExpression,
		}).length;
	} catch (error) {
		return error instanceof Error ? error : new Error(String(error));
	}
}

export function CalendarSelectForm({ calendars, onSubmit, onCancel }: CalendarSelectFormProps) {
	const initialBundle = calendars[0];
	const initialDefaults = resolveCalendarExportDefaults(initialBundle);
	const form = useZodForm({
		schema: CalendarSelectSchema,
		defaultValues: {
			...CalendarSelectSchema.parse({}),
			calendar: initialBundle?.calendarId ?? "",
			...initialDefaults,
		},
	});

	const [calendarId, excludeSkipped, timeRange, filterExpression] = useWatch({
		control: form.control,
		name: ["calendar", "excludeSkipped", "timeRange", "filterExpression"],
	});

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

	const counts = useMemo(
		() =>
			new Map(calendars.map((b) => [b.calendarId, countExportable(b, excludeSkipped, timeRange, filterExpression)])),
		[calendars, excludeSkipped, timeRange, filterExpression]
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

	const selectedCount = counts.get(calendarId);
	const filterError = selectedCount instanceof Error ? selectedCount.message : null;

	return (
		<ModalSchemaForm
			form={form}
			onSubmit={onSubmit}
			onCancel={onCancel}
			submitLabel="Export"
			submitDisabled={filterError !== null}
			submitTestId={tid("ics-export-submit")}
			cancelTestId={tid("ics-export-cancel")}
		>
			<SchemaForm
				form={form}
				schema={CalendarSelectSchema}
				fieldOverrides={{
					calendar: { options: calendarOptions },
					timezone: { options: TIMEZONE_LABELS },
					filterPreset: filterPresetFieldOverride(filterPresets, tid("ics-export-control-filterPreset")),
				}}
				testIdPrefix={tid("ics-export-")}
			/>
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
						filterExpression: values.filterExpression,
					});
				}}
				onCancel={cancel}
			/>
		),
	});
}
