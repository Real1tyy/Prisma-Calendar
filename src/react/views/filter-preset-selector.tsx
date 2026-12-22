import { useSchemaField } from "@real1ty/obsidian-plugins-react";
import { memo, useCallback } from "react";

import { cls, tid } from "../../constants";
import type { FilterPreset } from "../../types/settings";
import { useBundle } from "../contexts/bundle-context";
import { FilterPresetSelect } from "../filter-preset-select";

interface FilterPresetSelectorProps {
	onPresetSelected: (expression: string) => void;
}

export const FilterPresetSelector = memo(function FilterPresetSelector({
	onPresetSelected,
}: FilterPresetSelectorProps) {
	const bundle = useBundle();
	const [presets] = useSchemaField(bundle.settingsStore, "filterPresets");
	const handleSelect = useCallback(
		(preset: FilterPreset | null) => onPresetSelected(preset?.expression ?? ""),
		[onPresetSelected]
	);

	return (
		<FilterPresetSelect
			presets={presets}
			triggerLabel="▼"
			className={`${cls("fc-filter-preset-select")} fc-button fc-button-primary`}
			testId={tid("filter-preset")}
			onSelect={handleSelect}
		/>
	);
});
