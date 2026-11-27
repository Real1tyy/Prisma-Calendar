import { useEffect, useState } from "react";

import { useModalHotkey } from "../hooks/keyboard/use-modal-hotkey";
import { useScopedStyles } from "../hooks/styles/use-styles";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { buildModalEnlargeStyles } from "./modal-enlarge-toggle.styles";

const ENLARGE_HOTKEY_LABEL = "Ctrl/Cmd+Shift+F";

export interface ModalEnlargeToggleProps {
	modalEl: HTMLElement;
}

/**
 * Enlarge/restore control rendered by `showReactModal({ enlargeable: true })`.
 * Toggles `${prefix}modal-enlarged` on the modal element; the state lives for
 * one opening only. Ctrl/Cmd+F stays free for finding text in a modal.
 */
export function ModalEnlargeToggle({ modalEl }: ModalEnlargeToggleProps) {
	const { cls, tid } = useScopedStyles("modal", buildModalEnlargeStyles);
	const [enlarged, setEnlarged] = useState(false);
	const enlargedCls = cls("enlarged");

	useEffect(() => {
		modalEl.classList.toggle(enlargedCls, enlarged);
	}, [modalEl, enlargedCls, enlarged]);

	useModalHotkey(["Mod", "Shift"], "f", () => setEnlarged((value) => !value));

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
			onClick={() => setEnlarged((value) => !value)}
			data-testid={tid("enlarge-toggle")}
		>
			<ObsidianIcon icon={enlarged ? "minimize-2" : "maximize-2"} />
		</button>
	);
}
