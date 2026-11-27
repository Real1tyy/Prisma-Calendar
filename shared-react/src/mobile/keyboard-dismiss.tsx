import { Platform, type App } from "obsidian";
import { memo, useEffect, useState } from "react";

import { useScopedStyles } from "../hooks/styles/use-styles";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { renderReactInHost } from "../react-inline";

/** Input types that bring up the on-screen keyboard. */
const KEYBOARD_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "number", "password"]);

/**
 * Obsidian's own editors (CodeMirror, contenteditable) get its mobile toolbar,
 * which already has a hide-keyboard button; plain fields get nothing.
 */
function isKeyboardField(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
	if (target instanceof HTMLTextAreaElement) return !target.readOnly;
	return target instanceof HTMLInputElement && KEYBOARD_INPUT_TYPES.has(target.type) && !target.readOnly;
}

export interface KeyboardDismissButtonProps {
	/** Fields outside this predicate (another plugin's, Obsidian's own) are left alone. */
	isInScope: (el: Element) => boolean;
	/**
	 * Read on every focus, so a platform switch (Obsidian's mobile emulation, a
	 * test) applies without remounting. Defaults to `Platform.isMobile`: there is
	 * no on-screen keyboard elsewhere.
	 */
	isActive?: () => boolean;
}

const isMobilePlatform = (): boolean => Platform.isMobile;

/**
 * The single button of Obsidian's mobile editor toolbar that plain inputs miss:
 * while a text field in scope has focus it floats above the keyboard, and a tap
 * blurs the field, which closes the keyboard.
 */
export const KeyboardDismissButton = memo(function KeyboardDismissButton({
	isInScope,
	isActive = isMobilePlatform,
}: KeyboardDismissButtonProps) {
	const { cls, tid } = useScopedStyles("keyboard-dismiss", buildKeyboardDismissStyles);
	const [field, setField] = useState<HTMLInputElement | HTMLTextAreaElement | null>(null);

	useEffect(() => {
		const doc = activeDocument;
		const onFocusIn = (e: FocusEvent) => {
			const target = e.target;
			setField(isKeyboardField(target) && isActive() && isInScope(target) ? target : null);
		};
		const onFocusOut = (e: FocusEvent) => {
			if (!isKeyboardField(e.relatedTarget)) setField(null);
		};
		doc.addEventListener("focusin", onFocusIn);
		doc.addEventListener("focusout", onFocusOut);
		return () => {
			doc.removeEventListener("focusin", onFocusIn);
			doc.removeEventListener("focusout", onFocusOut);
		};
	}, [isInScope, isActive]);

	if (!field) return null;

	return (
		<button
			type="button"
			className={`mobile-toolbar-floating-options ${cls("")}`}
			aria-label="Hide keyboard"
			data-testid={tid("")}
			// Acting on pointerdown keeps focus where it is until the field is blurred on
			// purpose; a click would arrive after the tap had already moved focus.
			onPointerDown={(e) => {
				e.preventDefault();
				field.blur();
				setField(null);
			}}
		>
			<ObsidianIcon icon="keyboard-off" />
		</button>
	);
});

export interface MobileKeyboardDismissOptions extends KeyboardDismissButtonProps {
	cssPrefix?: string;
}

/**
 * Mounts the hide-keyboard button once for a plugin; returns its teardown. The
 * host is idle (two focus listeners) wherever `isActive` is false.
 */
export function mountMobileKeyboardDismiss(
	app: App,
	{ cssPrefix = "", ...props }: MobileKeyboardDismissOptions
): () => void {
	return renderReactInHost(activeDocument.body, <KeyboardDismissButton {...props} />, app, {
		cssPrefix,
		hostClass: `${cssPrefix}keyboard-dismiss-host`,
	});
}

export function buildKeyboardDismissStyles(p: string): string {
	const root = `${p}keyboard-dismiss`;
	return `
/* Same round 44px button as Obsidian's floating toolbar option; sized here too,
   since its touch variables are only defined in the mobile app. The selector
   outranks the generic button rules that would otherwise square it.
   Placed exactly like Obsidian's own mobile toolbar: from the top of the
   viewport, minus the --keyboard-height Obsidian publishes while the keyboard
   is open. Measuring the visual viewport instead put it behind the iOS keyboard. */
button.${root}.${root} {
	position: fixed;
	top: calc(100vh - var(--keyboard-height, 0px) - 44px - var(--size-4-2));
	right: var(--size-4-3);
	z-index: var(--layer-menu);
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	min-width: 44px;
	height: 44px;
	padding: 0;
	border: none;
	border-radius: 50%;
	background-color: var(--touch-background, var(--interactive-normal));
	box-shadow: var(--shadow-s);
	color: var(--text-normal);
}
`;
}
