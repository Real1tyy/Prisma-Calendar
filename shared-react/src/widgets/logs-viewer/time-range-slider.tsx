import { memo, useCallback } from "react";

import type { ScopedTheme } from "../../contexts/theme-context";
import { DualRangeSlider } from "../../primitives/controls/dual-range-slider";
import type { LogTimeBounds } from "./filters";

/** Positions across the range. Fine enough to separate entries a few milliseconds apart in a short session. */
const STEPS = 1000;

export interface TimeRangeSliderProps extends Pick<ScopedTheme, "cls" | "tid"> {
	bounds: LogTimeBounds;
	start: number;
	end: number;
	onChange: (start: number, end: number) => void;
}

function toStep(ts: number, { min, max }: LogTimeBounds): number {
	return Math.round(((ts - min) / (max - min)) * STEPS);
}

function toTs(step: number, { min, max }: LogTimeBounds): number {
	return Math.round(min + (step / STEPS) * (max - min));
}

/**
 * Two thumbs over the loaded time range: drag the left one to drop older
 * entries, the right one to drop newer. The thumbs cannot cross.
 */
export const TimeRangeSlider = memo(function TimeRangeSlider({
	bounds,
	start,
	end,
	onChange,
	cls,
	tid,
}: TimeRangeSliderProps) {
	const startStep = toStep(Math.max(start, bounds.min), bounds);
	const endStep = toStep(Math.min(end, bounds.max), bounds);

	const handleChange = useCallback(
		(nextStartStep: number, nextEndStep: number) => {
			onChange(toTs(nextStartStep, bounds), toTs(nextEndStep, bounds));
		},
		[onChange, bounds]
	);

	return (
		<DualRangeSlider
			min={0}
			max={STEPS}
			start={startStep}
			end={endStep}
			onChange={handleChange}
			startAriaLabel="Oldest entry shown"
			endAriaLabel="Newest entry shown"
			className={cls("range")}
			fillClassName={cls("range-fill")}
			testId={tid("range")}
			startTestId={tid("range-start")}
			endTestId={tid("range-end")}
		/>
	);
});
