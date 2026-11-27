import { useCallback, useEffect, useRef, type KeyboardEvent } from "react";

/**
 * Returns a React `onKeyDown` handler that fires `submit` when the user
 * presses Enter inside the bound element, mirroring native form semantics:
 *
 *   - skips `<textarea>` and editable content such as Obsidian's editor
 *     (Enter inserts a newline)
 *   - skips `<button>` (Enter triggers click)
 *   - skips `<select>` (Enter confirms the option)
 *   - respects React synthetic `stopPropagation` from descendant inputs that
 *     handle Enter themselves (chip / tag inputs, autocomplete pickers)
 *
 * The returned handler has stable identity across renders — `submit` is read
 * through a ref so memoized children that receive the handler never re-render
 * just because the parent's submit closure changed. The ref is updated in an
 * effect (not during render) to keep React's strict refs rule happy.
 */
export function useEnterToSubmit<T extends HTMLElement = HTMLDivElement>(
	submit: () => void
): (event: KeyboardEvent<T>) => void {
	const submitRef = useRef(submit);
	useEffect(() => {
		submitRef.current = submit;
	});

	return useCallback((event: KeyboardEvent<T>) => {
		if (event.key !== "Enter") return;
		const target = event.target as HTMLElement | null;
		if (target?.instanceOf(HTMLTextAreaElement)) return;
		if (target?.closest('[contenteditable]:not([contenteditable="false"])')) return;
		if (target?.instanceOf(HTMLButtonElement)) return;
		if (target?.instanceOf(HTMLSelectElement)) return;
		event.preventDefault();
		submitRef.current();
	}, []);
}
