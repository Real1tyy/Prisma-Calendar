import type { Scope } from "obsidian";
import { useEffect, useState } from "react";

import { useScopedStyles } from "../hooks/styles/use-styles";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { buildModalEnlargeStyles } from "./modal-enlarge-toggle.styles";

const ENLARGE_HOTKEY_LABEL = "Ctrl/Cmd+F";

export interface ModalEnlargeToggleProps {
	modalEl: HTMLElement;
	/** The modal's own keymap scope — Ctrl/Cmd+F only fires while this modal is the top-most one. */
	scope: Pick<Scope, "register" | "unregister">;
}

/**
 * Enlarge/restore control rendered by `showReactModal({ enlargeable: true })`.
 * Toggles `${prefix}modal-enlarged` on the modal element; the state lives for
 * one opening only.
 */
export function ModalEnlargeToggle({ modalEl, scope }: ModalEnlargeToggleProps) {
	const { cls, tid } = useScopedStyles("modal", buildModalEnlargeStyles);
	const [enlarged, setEnlarged] = useState(false);
	const enlargedCls = cls("enlarged");

	useEffect(() => {
		modalEl.classList.toggle(enlargedCls, enlarged);
	}, [modalEl, enlargedCls, enlarged]);

	useEffect(() => {
		const handler = scope.register(["Mod"], "f", () => {
			setEnlarged((value) => !value);
			return false;
		});
		return () => scope.unregister(handler);
	}, [scope]);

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
			// keyboard handlers (Ctrl/Cmd+Enter to save) out of reach.
			onMouseDown={(event) => event.preventDefault()}
			onClick={() => setEnlarged((value) => !value)}
			data-testid={tid("enlarge-toggle")}
		>
			<ObsidianIcon icon={enlarged ? "minimize-2" : "maximize-2"} />
		</button>
	);
}
