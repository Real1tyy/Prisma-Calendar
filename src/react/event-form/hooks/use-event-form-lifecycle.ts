import { useEnterToSubmit } from "@real1ty/obsidian-plugins-react";
import type React from "react";
import { useCallback } from "react";

import type { EventFormValues } from "../event-form";

export interface UseEventFormLifecycleOptions {
	collectFormValues: () => EventFormValues;
	submit: () => void;
	onMinimize?: ((values: EventFormValues) => void) | undefined;
}

export interface UseEventFormLifecycleResult {
	handleKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	handleMinimize: () => void;
}

/**
 * Owns the event form's lifecycle wiring: the Enter-to-save hotkey and the
 * explicit Minimize handler.
 *
 * Closing the form never writes the time-tracking session: the session lives
 * in `MinimizedModalManager`, and a form opened from it holds only a snapshot
 * taken at open — writing that back on unmount clobbered a rename made by the
 * form's own save (stale file path → "File not found" on the next edit).
 */
export function useEventFormLifecycle({
	collectFormValues,
	submit,
	onMinimize,
}: UseEventFormLifecycleOptions): UseEventFormLifecycleResult {
	const handleMinimize = useCallback(() => {
		onMinimize?.(collectFormValues());
	}, [onMinimize, collectFormValues]);

	// Scoped to the form root so inputs that `stopPropagation` on Enter (e.g.
	// participant input) opt out.
	const handleKeyDown = useEnterToSubmit(submit);

	return { handleKeyDown, handleMinimize };
}
