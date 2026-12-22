import type { SchemaFormFieldOverride } from "@real1ty/obsidian-plugins-react";
import { useCallback, useMemo } from "react";
import { useController, type UseFormReturn } from "react-hook-form";

import type { EventFilterFormFields } from "../../components/settings/integration-shared";
import type { FilterPreset, PrismaCalendarSettingsStore } from "../../types/settings";
import { getCalendarById } from "../../utils/calendar/settings";
import { filterPresetOptions, FilterPresetSelect } from "../filter-preset-select";

const FILTER_EXPRESSION_FIELD: keyof typeof EventFilterFormFields = "filterExpression";

export { filterPresetOptions };

interface FilterPresetDropdownProps {
	form: UseFormReturn;
	name: string;
	presets: FilterPreset[];
	testId: string;
}

/**
 * Picking a preset copies its expression into the expression field on the change
 * event, and picking `Clear` empties it — the same behavior as the calendar view's
 * preset selector, so editing a preset later never silently alters a saved filter.
 */
function FilterPresetDropdown({ form, name, presets, testId }: FilterPresetDropdownProps) {
	const { field } = useController({ control: form.control, name });

	const handleSelect = useCallback(
		(preset: FilterPreset | null) => {
			field.onChange(preset?.name ?? "");
			form.setValue(FILTER_EXPRESSION_FIELD, preset?.expression ?? "", { shouldDirty: true });
		},
		[field, form]
	);

	return (
		<FilterPresetSelect presets={presets} value={String(field.value ?? "")} testId={testId} onSelect={handleSelect} />
	);
}

export function filterPresetFieldOverride(presets: FilterPreset[], testId: string): SchemaFormFieldOverride {
	return {
		render: ({ form, name }) => <FilterPresetDropdown form={form} name={name} presets={presets} testId={testId} />,
	};
}

export function useCalendarFilterPresets(
	settingsStore: PrismaCalendarSettingsStore,
	calendarId: string
): FilterPreset[] {
	return useMemo(
		() => getCalendarById(settingsStore.currentSettings, calendarId)?.filterPresets ?? [],
		[settingsStore, calendarId]
	);
}
