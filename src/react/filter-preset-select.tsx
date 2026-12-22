import { Dropdown } from "@real1ty/obsidian-plugins-react";
import { memo, useCallback, useMemo, useRef, type ChangeEvent } from "react";

import type { FilterPreset } from "../types/settings";

const PLACEHOLDER_VALUE = "";
const ACTION_CLEAR_VALUE = "__clear__";

export const FILTER_PRESET_CLEAR_LABEL = "Clear";
export const FILTER_PRESET_EMPTY_LABEL = "No presets — add them in Settings → Rules";

/**
 * Builds dropdown options for saved filter presets with `"Clear"` as the first
 * option (or a pointer to Settings → Rules when no presets exist).
 */
export function filterPresetOptions(presets: readonly FilterPreset[]): Record<string, string> {
	if (presets.length === 0) return { "": FILTER_PRESET_EMPTY_LABEL };
	return { "": FILTER_PRESET_CLEAR_LABEL, ...Object.fromEntries(presets.map((p) => [p.name, p.name])) };
}

interface FilterPresetSelectProps {
	presets: readonly FilterPreset[];
	/** Controlled selected preset name (`""` when cleared). Omit with `triggerLabel` for action-menu mode. */
	value?: string | undefined;
	/** Hidden trigger label shown in toolbar action-menu mode (e.g. `"▼"`). */
	triggerLabel?: string | undefined;
	className?: string | undefined;
	testId?: string | undefined;
	/** Invoked with the picked preset, or `null` when `Clear` is chosen. */
	onSelect: (preset: FilterPreset | null) => void;
}

/**
 * Encapsulated filter-preset picker shared between calendar toolbars and form
 * modals. Choosing a preset supplies its `FilterPreset`; choosing `Clear` passes
 * `null` so the caller resets the expression.
 */
export const FilterPresetSelect = memo(function FilterPresetSelect({
	presets,
	value,
	triggerLabel,
	className,
	testId,
	onSelect,
}: FilterPresetSelectProps) {
	const selectRef = useRef<HTMLSelectElement>(null);
	const options = useMemo(() => filterPresetOptions(presets), [presets]);

	const handleActionChange = useCallback(
		(event: ChangeEvent<HTMLSelectElement>) => {
			const picked = event.target.value;
			if (picked === ACTION_CLEAR_VALUE) {
				onSelect(null);
			} else if (picked !== PLACEHOLDER_VALUE) {
				const match = presets.find((p) => p.expression === picked);
				if (match) onSelect(match);
			}
			if (selectRef.current) selectRef.current.selectedIndex = 0;
		},
		[onSelect, presets]
	);

	const handleControlledChange = useCallback(
		(selectedName: string) => {
			if (!selectedName) {
				onSelect(null);
				return;
			}
			const match = presets.find((p) => p.name === selectedName);
			if (match) onSelect(match);
		},
		[onSelect, presets]
	);

	if (triggerLabel !== undefined) {
		return (
			<select
				ref={selectRef}
				className={className}
				data-testid={testId}
				defaultValue={PLACEHOLDER_VALUE}
				onChange={handleActionChange}
			>
				<option value={PLACEHOLDER_VALUE} disabled hidden>
					{triggerLabel}
				</option>
				<option value={ACTION_CLEAR_VALUE}>{FILTER_PRESET_CLEAR_LABEL}</option>
				{presets.map((preset) => (
					<option key={`${preset.name}:${preset.expression}`} value={preset.expression}>
						{preset.name}
					</option>
				))}
			</select>
		);
	}

	return <Dropdown value={value ?? ""} options={options} onChange={handleControlledChange} testId={testId} />;
});
