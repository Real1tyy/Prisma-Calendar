import { memo, useEffect, useState } from "react";

import { useDebouncedCommit } from "../../hooks/interaction/use-debounced-commit";
import { testIdAttr } from "../../utils/test-id";

interface NumberInputProps {
	value: number;
	min?: number;
	max?: number;
	step?: number;
	disabled?: boolean | undefined;
	onChange: (value: number) => void;
	/** Override the default 300ms commit delay. Pass `0` to commit synchronously. */
	debounceMs?: number | undefined;
	testId?: string | undefined;
}

export const NumberInput = memo(function NumberInput({
	value,
	min,
	max,
	step,
	disabled,
	onChange,
	debounceMs,
	testId,
}: NumberInputProps) {
	const { draft, setDraft, flush } = useDebouncedCommit<number>({
		value,
		onCommit: onChange,
		...(debounceMs !== undefined ? { debounceMs } : {}),
	});
	// Track temporary empty input locally so Backspace/clear lets the user type
	// a new number without snapping back to the previous digit or emitting NaN.
	const [isEmpty, setIsEmpty] = useState(false);

	useEffect(() => {
		setIsEmpty(false);
	}, [value]);

	return (
		<input
			type="number"
			className="setting-input"
			value={isEmpty ? "" : draft}
			min={min}
			max={max}
			step={step}
			disabled={disabled}
			onChange={(e) => {
				if (e.target.value === "") {
					setIsEmpty(true);
					return;
				}
				const parsed = e.target.valueAsNumber;
				if (Number.isNaN(parsed)) return;
				setIsEmpty(false);
				setDraft(parsed);
			}}
			onBlur={() => {
				setIsEmpty(false);
				flush();
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					setIsEmpty(false);
					flush();
				}
			}}
			{...testIdAttr(testId)}
		/>
	);
});
