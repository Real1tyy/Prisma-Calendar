import { Dropdown, SettingItem, useSchemaField } from "@real1ty/obsidian-plugins-react";
import { memo, useMemo } from "react";

import type { CalendarSettingsStore } from "../../core/settings-store";
import type { SingleCalendarConfig } from "../../types/settings";

type PresetKey = {
	[K in keyof SingleCalendarConfig]: SingleCalendarConfig[K] extends string ? K : never;
}[keyof SingleCalendarConfig];

interface DefaultFilterPresetSettingProps {
	settingsStore: CalendarSettingsStore;
	fieldKey: Extract<PresetKey, "defaultFilterPreset" | "defaultExportFilterPreset">;
	name: string;
	description: string;
	testId: string;
}

export const DefaultFilterPresetSetting = memo(function DefaultFilterPresetSetting({
	settingsStore,
	fieldKey,
	name,
	description,
	testId,
}: DefaultFilterPresetSettingProps) {
	const [presets] = useSchemaField(settingsStore, "filterPresets");
	const [selectedName, setSelectedName] = useSchemaField(settingsStore, fieldKey);

	const namedPresets = useMemo(() => presets.filter((p) => p.name.trim().length > 0), [presets]);
	const options = useMemo(
		() => ({ "": "None", ...Object.fromEntries(namedPresets.map((p) => [p.name, p.name])) }),
		[namedPresets]
	);
	const effectiveValue = namedPresets.some((p) => p.name === selectedName) ? selectedName : "";

	return (
		<SettingItem name={name} description={description}>
			<Dropdown value={effectiveValue} options={options} onChange={setSelectedName} testId={testId} />
		</SettingItem>
	);
});
