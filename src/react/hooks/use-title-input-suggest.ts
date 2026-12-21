import { useModalScope } from "@real1ty/obsidian-plugins-react";
import { useEffect, useRef, type RefObject } from "react";

import { TitleInputSuggest } from "../../components/title-input-suggest";
import type { CalendarBundle } from "../../core/calendar-bundle";

/**
 * Attaches the title suggester (ghost completion + suggestion list) to a title
 * input, honouring the `titleAutocomplete` setting. Shared by the event form
 * and the active-session name so both complete titles the same way.
 *
 * The input must sit inside its own wrapper element — the suggester reparents
 * it to overlay the ghost text.
 */
export function useTitleInputSuggest(
	bundle: CalendarBundle,
	inputRef: RefObject<HTMLInputElement | null>,
	onAcceptTitle: (title: string) => void
): void {
	const enabled = bundle.settingsStore.currentSettings.titleAutocomplete;
	const modalScope = useModalScope();

	// Latest callback behind a ref so the effect's identity doesn't depend on
	// it — otherwise the suggester would be rebuilt on every keystroke and lose
	// its `hasUserTyped` flag mid-edit.
	const onAcceptRef = useRef(onAcceptTitle);
	useEffect(() => {
		onAcceptRef.current = onAcceptTitle;
	});

	useEffect(() => {
		if (!enabled) return;
		const inputEl = inputRef.current;
		if (!inputEl) return;
		const suggest = new TitleInputSuggest(bundle.plugin.app, inputEl, bundle, {
			onAcceptTitle: (title) => onAcceptRef.current(title),
			modalScope,
		});
		return () => suggest.destroy();
	}, [bundle, enabled, inputRef, modalScope]);
}
