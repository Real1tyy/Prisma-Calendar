import {
	addCalendarDays,
	calendarDayIndex,
	countInclusiveCalendarDays,
	fromCalendarDayIndex,
} from "@real1ty/obsidian-plugins";
import { memo, useCallback } from "react";

import { useInjectedStyles } from "../../hooks/styles/use-styles";
import { testIdAttr } from "../../utils/test-id";
import { DateInput } from "./date-input";
import { DualRangeSlider } from "./dual-range-slider";
import { NumberInput } from "./number-input";

const STYLE_ID = "shared-date-range-picker-styles";

const DATE_RANGE_PICKER_STYLES = `
.shared-date-range-picker {
	display: flex;
	flex-direction: column;
	gap: 8px;
	width: 100%;
	padding: 8px 10px;
	border: 1px solid var(--background-modifier-border);
	border-radius: var(--radius-s);
	background: var(--background-secondary);
}
.shared-date-range-inputs {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: 8px 12px;
}
.shared-date-range-field {
	display: flex;
	flex-direction: column;
	gap: 4px;
	flex: 1 1 130px;
	min-width: 0;
}
.shared-date-range-field-days {
	flex: 0 1 88px;
}
.shared-date-range-label {
	color: var(--text-muted);
	font-size: var(--font-ui-smaller);
	font-weight: var(--font-medium);
}
.shared-date-range-field .setting-input {
	width: 100%;
	min-width: 0;
}
.shared-date-range-slider-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 12px;
}
.shared-date-range-summary {
	color: var(--text-muted);
	font-size: var(--font-ui-smaller);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
`;

export interface DateRangeBounds {
	minDate: string;
	maxDate: string;
}

export interface DateRangePickerProps {
	/** Inclusive start date (`YYYY-MM-DD`), or empty when unavailable. */
	startDate: string;
	/** Inclusive end date (`YYYY-MM-DD`), or empty when unavailable. */
	endDate: string;
	/** Optional outer axis bounds (`YYYY-MM-DD`); defaults to `[startDate, endDate]`. */
	axisBounds?: DateRangeBounds | null | undefined;
	onChange: (startDate: string, endDate: string) => void;
	daysDebounceMs?: number | undefined;
	disabled?: boolean | undefined;
	summary?: string | undefined;
	testIdPrefix?: string | undefined;
}

/**
 * Paired Earliest / Latest `<input type="date">` controls, an inclusive Days
 * counter (edits anchor on Earliest and adjust Latest), and a non-crossing
 * dual-knob slider spanning the axis bounds.
 */
export const DateRangePicker = memo(function DateRangePicker({
	startDate,
	endDate,
	axisBounds,
	onChange,
	daysDebounceMs,
	disabled = false,
	summary,
	testIdPrefix,
}: DateRangePickerProps) {
	useInjectedStyles(STYLE_ID, DATE_RANGE_PICKER_STYLES);

	const tid = (part: string) => (testIdPrefix ? `${testIdPrefix}${part}` : undefined);

	const startIdx = calendarDayIndex(startDate);
	const endIdx = calendarDayIndex(endDate);
	const axisMinIdx = axisBounds ? calendarDayIndex(axisBounds.minDate) : null;
	const axisMaxIdx = axisBounds ? calendarDayIndex(axisBounds.maxDate) : null;

	const trackCandidatesMin = [axisMinIdx, startIdx].filter((v): v is number => v !== null);
	const trackCandidatesMax = [axisMaxIdx, endIdx].filter((v): v is number => v !== null);
	const trackMin = trackCandidatesMin.length > 0 ? Math.min(...trackCandidatesMin) : 0;
	const trackMax = trackCandidatesMax.length > 0 ? Math.max(...trackCandidatesMax) : 0;

	const inclusiveDays = countInclusiveCalendarDays(startDate, endDate);
	const daysValue = inclusiveDays !== null && inclusiveDays >= 1 ? inclusiveDays : 1;
	const inputsDisabled = disabled;
	const sliderDisabled = disabled || startIdx === null || endIdx === null || trackMax <= trackMin;

	const handleStartChange = useCallback(
		(nextStart: string) => {
			const nextStartIdx = calendarDayIndex(nextStart);
			if (nextStartIdx === null) return;
			const nextEnd = endIdx !== null && nextStartIdx > endIdx ? nextStart : endDate || nextStart;
			onChange(nextStart, nextEnd);
		},
		[endIdx, endDate, onChange]
	);

	const handleEndChange = useCallback(
		(nextEnd: string) => {
			const nextEndIdx = calendarDayIndex(nextEnd);
			if (nextEndIdx === null) return;
			const nextStart = startIdx !== null && nextEndIdx < startIdx ? nextEnd : startDate || nextEnd;
			onChange(nextStart, nextEnd);
		},
		[startIdx, startDate, onChange]
	);

	const handleDaysChange = useCallback(
		(days: number) => {
			if (startIdx === null || !Number.isFinite(days)) return;
			const clampedDays = Math.max(1, Math.round(days));
			const nextEnd = addCalendarDays(startDate, clampedDays - 1);
			if (nextEnd) onChange(startDate, nextEnd);
		},
		[startIdx, startDate, onChange]
	);

	const handleSliderChange = useCallback(
		(nextStartIdx: number, nextEndIdx: number) => {
			onChange(fromCalendarDayIndex(nextStartIdx), fromCalendarDayIndex(nextEndIdx));
		},
		[onChange]
	);

	return (
		<div
			className="shared-date-range-picker"
			onKeyDown={(e) => {
				if (e.key === "Enter") e.preventDefault();
			}}
			{...testIdAttr(tid("root"))}
		>
			<div className="shared-date-range-inputs">
				<label className="shared-date-range-field">
					<span className="shared-date-range-label">Earliest</span>
					<DateInput value={startDate} onChange={handleStartChange} disabled={inputsDisabled} testId={tid("start")} />
				</label>
				<label className="shared-date-range-field shared-date-range-field-days">
					<span className="shared-date-range-label">Days</span>
					<NumberInput
						value={daysValue}
						min={1}
						step={1}
						disabled={inputsDisabled || startIdx === null}
						debounceMs={daysDebounceMs}
						onChange={handleDaysChange}
						testId={tid("days")}
					/>
				</label>
				<label className="shared-date-range-field">
					<span className="shared-date-range-label">Latest</span>
					<DateInput value={endDate} onChange={handleEndChange} disabled={inputsDisabled} testId={tid("end")} />
				</label>
			</div>
			<div className="shared-date-range-slider-row">
				<DualRangeSlider
					min={trackMin}
					max={trackMax}
					start={startIdx ?? trackMin}
					end={endIdx ?? trackMax}
					onChange={handleSliderChange}
					startAriaLabel="Earliest exported date"
					endAriaLabel="Latest exported date"
					disabled={sliderDisabled}
					testId={tid("slider")}
					startTestId={tid("slider-start")}
					endTestId={tid("slider-end")}
				/>
				{summary !== undefined && (
					<span className="shared-date-range-summary" {...testIdAttr(tid("summary"))}>
						{summary}
					</span>
				)}
			</div>
		</div>
	);
});
