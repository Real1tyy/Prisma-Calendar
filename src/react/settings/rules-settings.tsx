import type { BaseRule, ColorRule, IconRule } from "@real1ty/obsidian-plugins";
import { ColorInput, SettingHeading, SettingItem, useSchemaField } from "@real1ty/obsidian-plugins-react";
import React, { memo, useCallback, useState, type ReactNode } from "react";

import { cls, tid } from "../../constants";
import type { CalendarSettingsStore } from "../../core/settings-store";
import { SingleCalendarConfigSchema, type FilterPreset } from "../../types/settings";
import { DefaultFilterPresetSetting } from "./_default-filter-preset-setting";
import { HelpBox } from "./_help-box";
import { PrismaSection } from "./_section";

const S = SingleCalendarConfigSchema.shape;

interface RulesSettingsProps {
	settingsStore: CalendarSettingsStore;
}

export const RulesSettingsReact = memo(function RulesSettingsReact({ settingsStore }: RulesSettingsProps) {
	return (
		<>
			<ColorRulesSection settingsStore={settingsStore} />
			<IconRulesSection settingsStore={settingsStore} />
			<FilterSection store={settingsStore} />
			<UntrackedFilterSection store={settingsStore} />
			<FilterPresetsSection settingsStore={settingsStore} />
		</>
	);
});

// ─── Shared Rule Helpers ────────────────────────────────────────────────

function useRuleListActions<TRule extends BaseRule>(setRules: (next: TRule[] | ((prev: TRule[]) => TRule[])) => void) {
	const updateRule = useCallback(
		(id: string, patch: Partial<TRule>) => {
			setRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
		},
		[setRules]
	);

	const deleteRule = useCallback((id: string) => setRules((prev) => prev.filter((r) => r.id !== id)), [setRules]);

	const moveRule = useCallback(
		(index: number, direction: "up" | "down") => {
			setRules((prev) => {
				const rules = [...prev];
				const toIndex = direction === "up" ? index - 1 : index + 1;
				if (toIndex < 0 || toIndex >= rules.length) return prev;
				[rules[index], rules[toIndex]] = [rules[toIndex], rules[index]];
				return rules;
			});
		},
		[setRules]
	);

	return { updateRule, deleteRule, moveRule };
}

interface RuleItemShellProps {
	classPrefix: "color-rule" | "icon-rule";
	rule: BaseRule;
	index: number;
	total: number;
	expressionPlaceholder: string;
	expressionTestId: string;
	enabledTestId?: string;
	moveUpTestId?: string;
	moveDownTestId?: string;
	deleteTestId?: string;
	onUpdate: (id: string, patch: Partial<BaseRule>) => void;
	onDelete: (id: string) => void;
	onMove: (index: number, direction: "up" | "down") => void;
	valueSlot: ReactNode;
}

const RuleItemShell = memo(function RuleItemShell({
	classPrefix,
	rule,
	index,
	total,
	expressionPlaceholder,
	expressionTestId,
	enabledTestId,
	moveUpTestId,
	moveDownTestId,
	deleteTestId,
	onUpdate,
	onDelete,
	onMove,
	valueSlot,
}: RuleItemShellProps) {
	const [localExpression, setLocalExpression] = useState(rule.expression);

	const commitExpression = useCallback(() => {
		if (localExpression !== rule.expression) {
			onUpdate(rule.id, { expression: localExpression });
		}
	}, [localExpression, rule.expression, rule.id, onUpdate]);

	const handleKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				commitExpression();
			}
		},
		[commitExpression]
	);

	return (
		<div className={cls(`${classPrefix}-item`)}>
			<div className={cls(`${classPrefix}-main-row`)}>
				<div className={cls(`${classPrefix}-left`)}>
					<span className={cls(`${classPrefix}-order`)}>#{index + 1}</span>
					<input
						type="checkbox"
						checked={rule.enabled}
						onChange={(e) => {
							onUpdate(rule.id, { enabled: e.target.checked });
						}}
						data-testid={enabledTestId}
					/>
					<input
						type="text"
						value={localExpression}
						placeholder={expressionPlaceholder}
						className={cls(`${classPrefix}-expression-input`)}
						onChange={(e) => setLocalExpression(e.target.value)}
						onBlur={commitExpression}
						onKeyDown={handleKeyDown}
						data-testid={expressionTestId}
					/>
				</div>
				<div className={cls(`${classPrefix}-right`)}>
					{valueSlot}
					<div className={cls(`${classPrefix}-controls`)}>
						{index > 0 && (
							<button
								type="button"
								className={cls(`${classPrefix}-btn`)}
								title="Move up"
								onClick={() => onMove(index, "up")}
								data-testid={moveUpTestId}
							>
								&uarr;
							</button>
						)}
						{index < total - 1 && (
							<button
								type="button"
								className={cls(`${classPrefix}-btn`)}
								title="Move down"
								onClick={() => onMove(index, "down")}
								data-testid={moveDownTestId}
							>
								&darr;
							</button>
						)}
						<button
							type="button"
							className={cls(`${classPrefix}-btn`, `${classPrefix}-btn-delete`)}
							title="Delete rule"
							onClick={() => onDelete(rule.id)}
							data-testid={deleteTestId}
						>
							&times;
						</button>
					</div>
				</div>
			</div>
		</div>
	);
});

// ─── Color Rules ────────────────────────────────────────────────────────

interface ColorRulesSectionProps {
	settingsStore: CalendarSettingsStore;
}

const COLOR_RULE_EXAMPLES: ExampleItem[] = [
	{ expression: "Priority === 'High'", color: "#ef4444", description: "High priority events in red" },
	{ expression: "Status === 'Done'", color: "#22c55e", description: "Completed events in green" },
	{ expression: "Project === 'Work'", color: "#3b82f6", description: "Work projects in blue" },
	{ expression: "Type === 'Meeting'", color: "#f59e0b", description: "Meetings in orange" },
];

const ColorRulesSection = memo(function ColorRulesSection({ settingsStore }: ColorRulesSectionProps) {
	const [colorRules, setColorRules] = useSchemaField(settingsStore, "colorRules");

	const handleAddRule = useCallback(() => {
		const newRule: ColorRule = {
			id: `color-rule-${Date.now()}`,
			expression: "",
			color: "hsl(200, 70%, 50%)",
			enabled: true,
		};
		setColorRules((prev) => [...prev, newRule]);
	}, [setColorRules]);

	return (
		<>
			<PrismaSection
				store={settingsStore}
				shape={S}
				heading="Event colors"
				fields={["colorMode", "showEventColorDots", "defaultNodeColor"]}
			/>

			<div>
				<p>
					Define color rules based on frontmatter properties. Rules are evaluated in order - the first matching rule
					determines the event color.
				</p>
				<ExamplesList title="Example color rules" slug="color-rules" examples={COLOR_RULE_EXAMPLES} />
				<div className={cls("settings-warning-box")}>
					<strong>&#9888;&#65039; important:</strong>
					<p>Use property names directly — invalid expressions will be ignored</p>
				</div>
			</div>

			<ColorRulesList colorRules={colorRules} setColorRules={setColorRules} />

			<SettingItem name="Add color rule" description="Add a new color rule">
				<button type="button" onClick={handleAddRule} data-testid={tid("rules-add-color-rule")}>
					Add rule
				</button>
			</SettingItem>
		</>
	);
});

// ─── Color Rules List ───────────────────────────────────────────────────

interface ColorRulesListProps {
	colorRules: ColorRule[];
	setColorRules: (next: ColorRule[] | ((prev: ColorRule[]) => ColorRule[])) => void;
}

const ColorRulesList = memo(function ColorRulesList({ colorRules, setColorRules }: ColorRulesListProps) {
	const { updateRule, deleteRule, moveRule } = useRuleListActions(setColorRules);

	if (colorRules.length === 0) {
		return <div>No color rules defined. Click &apos;add rule&apos; to create one.</div>;
	}

	return (
		<div>
			{colorRules.map((rule, index) => (
				<ColorRuleItem
					key={rule.id}
					rule={rule}
					index={index}
					total={colorRules.length}
					onUpdate={updateRule}
					onDelete={deleteRule}
					onMove={moveRule}
				/>
			))}
		</div>
	);
});

interface ColorRuleItemProps {
	rule: ColorRule;
	index: number;
	total: number;
	onUpdate: (id: string, patch: Partial<ColorRule>) => void;
	onDelete: (id: string) => void;
	onMove: (index: number, direction: "up" | "down") => void;
}

const ColorRuleItem = memo(function ColorRuleItem({
	rule,
	index,
	total,
	onUpdate,
	onDelete,
	onMove,
}: ColorRuleItemProps) {
	return (
		<RuleItemShell
			classPrefix="color-rule"
			rule={rule}
			index={index}
			total={total}
			expressionPlaceholder="Priority === 'High'"
			expressionTestId={tid("rules-color-expression", index)}
			onUpdate={onUpdate}
			onDelete={onDelete}
			onMove={onMove}
			valueSlot={
				<ColorInput
					value={rule.color}
					onChange={(next) => {
						onUpdate(rule.id, { color: next });
					}}
					testId={tid("rules-color-picker", index)}
				/>
			}
		/>
	);
});

// ─── Icon Rules ─────────────────────────────────────────────────────────

interface IconRulesSectionProps {
	settingsStore: CalendarSettingsStore;
}

const ICON_RULE_EXAMPLES: ExampleItem[] = [
	{ expression: "Status === 'Done'", icon: "✅", description: "Completed events" },
	{ expression: "Category.includes('Meeting')", icon: "📅", description: "Meeting events" },
	{ expression: "Priority === 'High'", icon: "🔥", description: "High priority events" },
	{ expression: "Project === 'Work'", icon: "💼", description: "Work projects" },
];

const IconRulesSection = memo(function IconRulesSection({ settingsStore }: IconRulesSectionProps) {
	const [iconRules, setIconRules] = useSchemaField(settingsStore, "iconRules");

	const handleAddRule = useCallback(() => {
		const newRule: IconRule = {
			id: `icon-rule-${Date.now()}`,
			expression: "",
			icon: "",
			enabled: true,
		};
		setIconRules((prev) => [...prev, newRule]);
	}, [setIconRules]);

	return (
		<>
			<SettingHeading name="Event icons" />

			<div>
				<p>
					Define icon rules based on frontmatter properties. Rules are evaluated in order — the first matching enabled
					rule sets the event icon whenever the note has no explicit Icon property.
				</p>
				<ExamplesList title="Example icon rules" slug="icon-rules" examples={ICON_RULE_EXAMPLES} />
				<div className={cls("settings-warning-box")}>
					<strong>&#9888;&#65039; important:</strong>
					<p>Use property names directly — invalid expressions will be ignored</p>
				</div>
			</div>

			<IconRulesList iconRules={iconRules} setIconRules={setIconRules} />

			<SettingItem name="Add icon rule" description="Add a new icon rule">
				<button type="button" onClick={handleAddRule} data-testid={tid("rules-add-icon-rule")}>
					Add icon rule
				</button>
			</SettingItem>
		</>
	);
});

interface IconRulesListProps {
	iconRules: IconRule[];
	setIconRules: (next: IconRule[] | ((prev: IconRule[]) => IconRule[])) => void;
}

const IconRulesList = memo(function IconRulesList({ iconRules, setIconRules }: IconRulesListProps) {
	const { updateRule, deleteRule, moveRule } = useRuleListActions(setIconRules);

	if (iconRules.length === 0) {
		return <div>No icon rules defined. Click &apos;Add icon rule&apos; to create one.</div>;
	}

	return (
		<div>
			{iconRules.map((rule, index) => (
				<IconRuleItem
					key={rule.id}
					rule={rule}
					index={index}
					total={iconRules.length}
					onUpdate={updateRule}
					onDelete={deleteRule}
					onMove={moveRule}
				/>
			))}
		</div>
	);
});

interface IconRuleItemProps {
	rule: IconRule;
	index: number;
	total: number;
	onUpdate: (id: string, patch: Partial<IconRule>) => void;
	onDelete: (id: string) => void;
	onMove: (index: number, direction: "up" | "down") => void;
}

const IconRuleItem = memo(function IconRuleItem({ rule, index, total, onUpdate, onDelete, onMove }: IconRuleItemProps) {
	const [localIcon, setLocalIcon] = useState(rule.icon);

	const commitIcon = useCallback(() => {
		if (localIcon !== rule.icon) {
			onUpdate(rule.id, { icon: localIcon });
		}
	}, [localIcon, rule.icon, rule.id, onUpdate]);

	const handleIconKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				commitIcon();
			}
		},
		[commitIcon]
	);

	return (
		<RuleItemShell
			classPrefix="icon-rule"
			rule={rule}
			index={index}
			total={total}
			expressionPlaceholder="Status === 'Done'"
			expressionTestId={tid("rules-icon-expression", index)}
			enabledTestId={tid("rules-icon-enabled", index)}
			moveUpTestId={tid("rules-icon-move-up", index)}
			moveDownTestId={tid("rules-icon-move-down", index)}
			deleteTestId={tid("rules-icon-delete", index)}
			onUpdate={onUpdate}
			onDelete={onDelete}
			onMove={onMove}
			valueSlot={
				<input
					type="text"
					value={localIcon}
					placeholder="✅"
					className={cls("icon-rule-value-input")}
					onChange={(e) => setLocalIcon(e.target.value)}
					onBlur={commitIcon}
					onKeyDown={handleIconKeyDown}
					data-testid={tid("rules-icon-value", index)}
				/>
			}
		/>
	);
});

// ─── Filter Sections ────────────────────────────────────────────────────

const FILTER_EXAMPLES = [
	{ expression: "Status !== 'Inbox'", description: "Exclude inbox items" },
	{ expression: "Priority === 'High'", description: "Only high priority events" },
	{ expression: "Status === 'Done' || Status === 'In Progress'", description: "Active or completed events" },
	{ expression: "!_Archived", description: "Exclude archived events" },
	{ expression: "Array.isArray(Project) && Project.length > 0", description: "Events with projects assigned" },
];

const UNTRACKED_FILTER_EXAMPLES = [
	{ expression: "Status !== 'Inbox'", description: "Exclude inbox items" },
	{ expression: "Type === 'Task'", description: "Only show tasks" },
	{ expression: "!_Archived", description: "Exclude archived events" },
];

interface FilterSectionProps {
	store: CalendarSettingsStore;
}

const FilterSection = memo(function FilterSection({ store }: FilterSectionProps) {
	return (
		<>
			<SettingHeading name="Event filtering" />
			<div>
				<p>
					Filter events based on their frontmatter properties using JavaScript expressions. Each expression should
					evaluate to true/false. Events must pass all filters to be included.
				</p>
				<ExamplesList title="Example filter expressions" slug="event-filters" examples={FILTER_EXAMPLES} />
				<div className={cls("settings-warning-box")}>
					<strong>&#9888;&#65039; important:</strong>
					<p>
						Use property names directly (e.g., status, priority). Invalid expressions will be ignored and logged to
						console.
					</p>
				</div>
			</div>
			<PrismaSection store={store} shape={{ filterExpressions: S.filterExpressions }} />
		</>
	);
});

interface UntrackedFilterSectionProps {
	store: CalendarSettingsStore;
}

const UntrackedFilterSection = memo(function UntrackedFilterSection({ store }: UntrackedFilterSectionProps) {
	return (
		<>
			<SettingHeading name="Untracked event filtering" />
			<div>
				<p>
					Filter untracked events (events without dates) based on their frontmatter properties. This works the same as
					event filtering but only applies to untracked events in the dropdown.
				</p>
				<ExamplesList
					title="Example filter expressions"
					slug="untracked-filters"
					examples={UNTRACKED_FILTER_EXAMPLES}
				/>
				<div className={cls("settings-warning-box")}>
					<strong>&#9888;&#65039; important:</strong>
					<p>Use property names directly. Invalid expressions will be ignored and logged to console.</p>
				</div>
			</div>
			<PrismaSection store={store} shape={{ untrackedFilterExpressions: S.untrackedFilterExpressions }} />
		</>
	);
});

// ─── Filter Presets ─────────────────────────────────────────────────────

const FILTER_PRESET_EXAMPLES = [
	{ expression: "Status === 'Done'", description: "Done tasks preset" },
	{ expression: "Priority === 'High'", description: "High priority preset" },
	{ expression: "Project === 'Work'", description: "Work projects preset" },
	{ expression: "!_Archived", description: "Not archived preset" },
];

interface FilterPresetsSectionProps {
	settingsStore: CalendarSettingsStore;
}

const FilterPresetsSection = memo(function FilterPresetsSection({ settingsStore }: FilterPresetsSectionProps) {
	const [filterPresets, setFilterPresets] = useSchemaField(settingsStore, "filterPresets");

	const handleAdd = useCallback(() => {
		setFilterPresets((prev) => [...prev, { name: "", expression: "" }]);
	}, [setFilterPresets]);

	return (
		<>
			<SettingHeading name="Filter presets" />
			<div>
				<p>
					Create named filter presets for quick access via a dropdown in the calendar toolbar. These presets auto-fill
					the filter expression input.
				</p>
				<ExamplesList title="Example filter presets" slug="filter-presets" examples={FILTER_PRESET_EXAMPLES} />
				<div className={cls("settings-warning-box")}>
					<strong>&#128161; tip:</strong>
					<p>
						Filter presets appear in a dropdown next to the zoom button. Click a preset to instantly apply its filter
						expression.
					</p>
				</div>
			</div>

			<DefaultFilterPresetSetting
				settingsStore={settingsStore}
				fieldKey="defaultFilterPreset"
				name="Default filter preset"
				description="Automatically pre-fill this preset's expression into the filter bar when a calendar view opens. Leave as None to start unfiltered."
				testId={tid("rules-default-filter-preset")}
			/>

			<FilterPresetsList filterPresets={filterPresets} settingsStore={settingsStore} />

			<SettingItem name="Add filter preset" description="Add a new filter preset">
				<button type="button" onClick={handleAdd}>
					Add preset
				</button>
			</SettingItem>
		</>
	);
});

interface FilterPresetsListProps {
	filterPresets: FilterPreset[];
	settingsStore: CalendarSettingsStore;
}

const FilterPresetsList = memo(function FilterPresetsList({ filterPresets, settingsStore }: FilterPresetsListProps) {
	const updatePreset = useCallback(
		(index: number, patch: Partial<FilterPreset>) => {
			void settingsStore.updateSettings((prev) => {
				const target = prev.filterPresets.at(index);
				const nextPresets = prev.filterPresets.map((p, i) => (i === index ? { ...p, ...patch } : p));
				if (!target || patch.name === undefined || target.name === patch.name) {
					return { ...prev, filterPresets: nextPresets };
				}
				const replacement = patch.name.trim() ? patch.name : "";
				return {
					...prev,
					filterPresets: nextPresets,
					defaultFilterPreset: prev.defaultFilterPreset === target.name ? replacement : prev.defaultFilterPreset,
					defaultExportFilterPreset:
						prev.defaultExportFilterPreset === target.name ? replacement : prev.defaultExportFilterPreset,
				};
			});
		},
		[settingsStore]
	);

	const deletePreset = useCallback(
		(index: number) => {
			void settingsStore.updateSettings((prev) => {
				const target = prev.filterPresets.at(index);
				const nextPresets = prev.filterPresets.filter((_, i) => i !== index);
				if (!target) return { ...prev, filterPresets: nextPresets };
				return {
					...prev,
					filterPresets: nextPresets,
					defaultFilterPreset: prev.defaultFilterPreset === target.name ? "" : prev.defaultFilterPreset,
					defaultExportFilterPreset:
						prev.defaultExportFilterPreset === target.name ? "" : prev.defaultExportFilterPreset,
				};
			});
		},
		[settingsStore]
	);

	if (filterPresets.length === 0) {
		return <div>No filter presets defined. Click &apos;add preset&apos; to create one.</div>;
	}

	return (
		<div>
			{filterPresets.map((preset, index) => (
				<FilterPresetItem
					key={preset.name}
					preset={preset}
					index={index}
					onUpdate={updatePreset}
					onDelete={deletePreset}
				/>
			))}
		</div>
	);
});

interface FilterPresetItemProps {
	preset: FilterPreset;
	index: number;
	onUpdate: (index: number, patch: Partial<FilterPreset>) => void;
	onDelete: (index: number) => void;
}

const FilterPresetItem = memo(function FilterPresetItem({ preset, index, onUpdate, onDelete }: FilterPresetItemProps) {
	const [localName, setLocalName] = useState(preset.name);
	const [localExpression, setLocalExpression] = useState(preset.expression);

	const commitName = useCallback(() => {
		if (localName !== preset.name) onUpdate(index, { name: localName });
	}, [localName, preset.name, index, onUpdate]);

	const commitExpression = useCallback(() => {
		if (localExpression !== preset.expression) onUpdate(index, { expression: localExpression });
	}, [localExpression, preset.expression, index, onUpdate]);

	const handleNameKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				commitName();
			}
		},
		[commitName]
	);

	const handleExpressionKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				commitExpression();
			}
		},
		[commitExpression]
	);

	return (
		<div className={cls("filter-preset-item")}>
			<input
				type="text"
				value={localName}
				placeholder="Preset name (e.g., 'Done', 'High Priority')"
				className={cls("filter-preset-name-input")}
				onChange={(e) => setLocalName(e.target.value)}
				onBlur={commitName}
				onKeyDown={handleNameKeyDown}
			/>
			<input
				type="text"
				value={localExpression}
				placeholder="Filter expression (e.g., Status === 'Done')"
				className={cls("filter-preset-expression-input")}
				onChange={(e) => setLocalExpression(e.target.value)}
				onBlur={commitExpression}
				onKeyDown={handleExpressionKeyDown}
			/>
			<button
				type="button"
				className={cls("filter-preset-btn-delete")}
				title="Delete preset"
				onClick={() => onDelete(index)}
			>
				&times;
			</button>
		</div>
	);
});

// ─── Examples List ──────────────────────────────────────────────────────

interface ExampleItem {
	expression: string;
	description: string;
	color?: string;
	icon?: string;
}

const ExamplesList = memo(function ExamplesList({
	title,
	slug,
	examples,
}: {
	title: string;
	slug: string;
	examples: ExampleItem[];
}) {
	return (
		<HelpBox label={title} slug={slug}>
			<ul>
				{examples.map((ex) => (
					<li key={ex.expression} className={cls("color-example-item")}>
						<code className={cls("settings-info-box-example")}>{ex.expression}</code>
						<span className={cls("color-arrow")}>&rarr;</span>
						{ex.color && (
							<span
								className={cls("color-example-dot")}
								style={{ "--example-color": ex.color } as React.CSSProperties}
							/>
						)}
						{ex.icon && <span className={cls("icon-example-badge")}>{ex.icon}</span>}
						<span className={cls("color-example-description")}>{ex.description}</span>
					</li>
				))}
			</ul>
		</HelpBox>
	);
});
