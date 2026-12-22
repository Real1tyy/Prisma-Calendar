import { memo, useCallback } from "react";

import { useInjectedStyles } from "../../hooks/styles/use-styles";
import { testIdAttr } from "../../utils/test-id";

const STYLE_ID = "shared-dual-range-slider-styles";

const DUAL_RANGE_STYLES = `
.shared-dual-range {
	position: relative;
	flex: 1 1 160px;
	min-width: 120px;
	height: 20px;
	margin: 0 4px;
}
.shared-dual-range::before {
	content: "";
	position: absolute;
	left: 0;
	right: 0;
	top: 50%;
	height: 4px;
	transform: translateY(-50%);
	border-radius: 2px;
	background: var(--background-modifier-border);
}
.shared-dual-range-fill {
	position: absolute;
	top: 50%;
	height: 4px;
	transform: translateY(-50%);
	border-radius: 2px;
	background: var(--interactive-accent);
	pointer-events: none;
}
.shared-dual-range input[type="range"] {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	margin: 0;
	background: transparent;
	pointer-events: none;
	-webkit-appearance: none;
	appearance: none;
}
.shared-dual-range input[type="range"]::-webkit-slider-runnable-track {
	background: transparent;
}
.shared-dual-range input[type="range"]::-webkit-slider-thumb {
	pointer-events: auto;
	cursor: ew-resize;
}
.shared-dual-range[data-disabled="true"] {
	opacity: 0.45;
}
.shared-dual-range[data-disabled="true"] input[type="range"]::-webkit-slider-thumb {
	pointer-events: none;
	cursor: default;
}
`;

export interface DualRangeSliderProps {
	min: number;
	max: number;
	start: number;
	end: number;
	step?: number | undefined;
	onChange: (start: number, end: number) => void;
	startAriaLabel?: string | undefined;
	endAriaLabel?: string | undefined;
	disabled?: boolean | undefined;
	className?: string | undefined;
	fillClassName?: string | undefined;
	testId?: string | undefined;
	startTestId?: string | undefined;
	endTestId?: string | undefined;
}

/**
 * Two non-crossing range knobs sharing one track. Callers pass numeric bounds
 * (timestamps, day indices, or quantized steps) and receive clamped `[start, end]`.
 */
export const DualRangeSlider = memo(function DualRangeSlider({
	min,
	max,
	start,
	end,
	step = 1,
	onChange,
	startAriaLabel = "Range start",
	endAriaLabel = "Range end",
	disabled = false,
	className,
	fillClassName,
	testId,
	startTestId,
	endTestId,
}: DualRangeSliderProps) {
	useInjectedStyles(STYLE_ID, DUAL_RANGE_STYLES);

	const span = max - min;
	const clampedStart = span > 0 ? Math.min(Math.max(start, min), max) : min;
	const clampedEnd = span > 0 ? Math.max(Math.min(end, max), clampedStart) : max;
	const leftPct = span > 0 ? ((clampedStart - min) / span) * 100 : 0;
	const rightPct = span > 0 ? 100 - ((clampedEnd - min) / span) * 100 : 0;
	const isDisabled = disabled || span <= 0;

	const moveStart = useCallback(
		(next: number) => {
			if (isDisabled) return;
			onChange(Math.min(Math.max(next, min), clampedEnd), clampedEnd);
		},
		[isDisabled, onChange, min, clampedEnd]
	);

	const moveEnd = useCallback(
		(next: number) => {
			if (isDisabled) return;
			onChange(clampedStart, Math.max(Math.min(next, max), clampedStart));
		},
		[isDisabled, onChange, max, clampedStart]
	);

	// When both knobs meet in the upper half of the track, keep the start thumb
	// clickable so the user can still drag it back left.
	const prioritizeStart = span > 0 && clampedStart >= min + span / 2;

	return (
		<div
			className={className ?? "shared-dual-range"}
			data-disabled={isDisabled ? "true" : "false"}
			{...testIdAttr(testId)}
		>
			<div
				className={fillClassName ?? "shared-dual-range-fill"}
				style={{ left: `${leftPct}%`, right: `${rightPct}%` }}
			/>
			<input
				type="range"
				min={min}
				max={span > 0 ? max : min}
				step={step}
				value={clampedStart}
				disabled={isDisabled}
				aria-label={startAriaLabel}
				style={prioritizeStart ? { zIndex: 2 } : undefined}
				onChange={(event) => moveStart(Number(event.target.value))}
				{...testIdAttr(startTestId)}
			/>
			<input
				type="range"
				min={min}
				max={span > 0 ? max : min}
				step={step}
				value={clampedEnd}
				disabled={isDisabled}
				aria-label={endAriaLabel}
				onChange={(event) => moveEnd(Number(event.target.value))}
				{...testIdAttr(endTestId)}
			/>
		</div>
	);
});
