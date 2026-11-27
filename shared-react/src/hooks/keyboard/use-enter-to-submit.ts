import { useCallback, useEffect, useRef, type KeyboardEvent } from "react";

function isModEnter(event: KeyboardEvent): boolean {
	return event.key === "Enter" && (event.ctrlKey || event.metaKey);
}

function useLatest<T>(value: T): { readonly current: T } {
	const ref = useRef(value);
	useEffect(() => {
		ref.current = value;
	});
	return ref;
}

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
 * Ctrl/Cmd+Enter submits from every element, textareas included — it is the
 * one way out of a multi-line field without reaching for the mouse.
 *
 * The returned handler has stable identity across renders — `submit` is read
 * through a ref so memoized children that receive the handler never re-render
 * just because the parent's submit closure changed.
 */
export function useEnterToSubmit<T extends HTMLElement = HTMLDivElement>(
	submit: () => void
): (event: KeyboardEvent<T>) => void {
	const submitRef = useLatest(submit);

	return useCallback(
		(event: KeyboardEvent<T>) => {
			if (event.key !== "Enter") return;
			if (!isModEnter(event)) {
				const target = event.target as HTMLElement | null;
				if (target?.instanceOf(HTMLTextAreaElement)) return;
				if (target?.closest('[contenteditable]:not([contenteditable="false"])')) return;
				if (target?.instanceOf(HTMLButtonElement)) return;
				if (target?.instanceOf(HTMLSelectElement)) return;
			}
			event.preventDefault();
			submitRef.current();
		},
		[submitRef]
	);
}

/**
 * Like {@link useEnterToSubmit}, but only Ctrl/Cmd+Enter submits — for modals
 * where a bare Enter must keep its meaning everywhere (free-text feedback, an
 * email field that should not send on Enter).
 */
export function useModEnterToSubmit<T extends HTMLElement = HTMLDivElement>(
	submit: () => void
): (event: KeyboardEvent<T>) => void {
	const submitRef = useLatest(submit);

	return useCallback(
		(event: KeyboardEvent<T>) => {
			if (!isModEnter(event)) return;
			event.preventDefault();
			submitRef.current();
		},
		[submitRef]
	);
}
