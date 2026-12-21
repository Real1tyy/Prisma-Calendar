import { LocalKV, type KVBackend } from "@real1ty/obsidian-plugins";
import { useCallback, useLayoutEffect, useState } from "react";
import { z } from "zod";

import { useModalHotkey } from "../hooks/keyboard/use-modal-hotkey";
import { useScopedStyles } from "../hooks/styles/use-styles";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { buildModalEnlargeStyles } from "./modal-enlarge-toggle.styles";

const ENLARGE_HOTKEY_LABEL = "Ctrl/Cmd+Shift+F";
const ENLARGED_NAMESPACE = "obsidian-plugins:modal-enlarged";
const EnlargedSchema = z.boolean();

function getLocalStorage(): Storage | undefined {
	if (typeof window === "undefined") return undefined;
	const win = window as { localStorage?: Storage };
	return win.localStorage;
}

// Resolve `window.localStorage` per call so tests swapping storage never hit
// a stale reference and restricted renderers degrade to in-memory state.
const safeLocalStorageBackend: KVBackend = {
	getItem: (key) => getLocalStorage()?.getItem(key) ?? null,
	setItem: (key, value) => getLocalStorage()?.setItem(key, value),
	removeItem: (key) => getLocalStorage()?.removeItem(key),
};

function createEnlargedKV(): LocalKV<boolean> {
	return new LocalKV<boolean>({
		namespace: ENLARGED_NAMESPACE,
		schema: EnlargedSchema,
		backend: safeLocalStorageBackend,
	});
}

function readStoredEnlarged(storageKey: string | undefined): boolean {
	if (!storageKey) return false;
	try {
		return createEnlargedKV().get(storageKey) ?? false;
	} catch {
		return false;
	}
}

function writeStoredEnlarged(storageKey: string | undefined, enlarged: boolean): void {
	if (!storageKey) return;
	try {
		createEnlargedKV().set(storageKey, enlarged);
	} catch {
		// Intentionally swallowed: private-mode / mobile renderers may throw on write.
	}
}

export interface ModalEnlargeToggleProps {
	modalEl: HTMLElement;
	/**
	 * Optional key under `obsidian-plugins:modal-enlarged` in `localStorage`.
	 * When provided, enlarged state persists across close/discard and restore;
	 * when omitted, state stays local to the current mount.
	 */
	storageKey?: string | undefined;
}

/**
 * Enlarge/restore control rendered by `showReactModal({ enlargeable: true })`.
 * Toggles `${prefix}modal-enlarged` on the modal element and remembers the state
 * per modal in `localStorage` when `storageKey` is set. Ctrl/Cmd+F stays free
 * for finding text in a modal.
 */
export function ModalEnlargeToggle({ modalEl, storageKey }: ModalEnlargeToggleProps) {
	const { cls, tid } = useScopedStyles("modal", buildModalEnlargeStyles);
	const [enlarged, setEnlarged] = useState(() => readStoredEnlarged(storageKey));
	const enlargedCls = cls("enlarged");

	useLayoutEffect(() => {
		modalEl.classList.toggle(enlargedCls, enlarged);
	}, [modalEl, enlargedCls, enlarged]);

	const toggle = useCallback(() => {
		const next = !enlarged;
		setEnlarged(next);
		writeStoredEnlarged(storageKey, next);
	}, [enlarged, storageKey]);

	useModalHotkey(["Mod", "Shift"], "f", toggle);

	const label = `${enlarged ? "Restore size" : "Enlarge"} (${ENLARGE_HOTKEY_LABEL})`;
	return (
		<button
			type="button"
			className={`clickable-icon ${cls("enlarge-toggle")}`}
			aria-label={label}
			aria-pressed={enlarged}
			title={label}
			// Keep focus in the field being typed into: the toggle sits outside the
			// modal content, so focusing it would also put the content's own
			// keyboard handlers out of reach.
			onMouseDown={(event) => event.preventDefault()}
			onClick={toggle}
			data-testid={tid("enlarge-toggle")}
		>
			<ObsidianIcon icon={enlarged ? "minimize-2" : "maximize-2"} />
		</button>
	);
}
