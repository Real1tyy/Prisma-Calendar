import { Platform, type App } from "obsidian";
import { memo, useEffect, useState, type CSSProperties } from "react";

import { useScopedStyles } from "../hooks/styles/use-styles";
import { ObsidianIcon } from "../primitives/atoms/obsidian-icon";
import { renderReactInHost } from "../react-inline";

/** Input types that bring up the on-screen keyboard. */
const KEYBOARD_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "number", "password"]);
const GAP_ABOVE_KEYBOARD_PX = 8;

/**
 * Obsidian's own editors (CodeMirror, contenteditable) get its mobile toolbar,
 * which already has a hide-keyboard button; plain fields get nothing.
 */
function isKeyboardField(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
	if (target instanceof HTMLTextAreaElement) return !target.readOnly;
	return target instanceof HTMLInputElement && KEYBOARD_INPUT_TYPES.has(target.type) && !target.readOnly;
}

/** Distance from the layout viewport's bottom to the keyboard's top edge. */
function keyboardInset(win: Window): number {
	const viewport = win.visualViewport;
	if (!viewport) return 0;
	return Math.max(0, win.innerHeight - (viewport.height + viewport.offsetTop));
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
	const [inset, setInset] = useState(0);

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

	// The keyboard shrinks the visual viewport, not the layout one, on most WebViews.
	useEffect(() => {
		if (!field) return;
		const win = field.ownerDocument.defaultView ?? window;
		const viewport = win.visualViewport;
		const update = () => setInset(keyboardInset(win));
		update();
		viewport?.addEventListener("resize", update);
		viewport?.addEventListener("scroll", update);
		return () => {
			viewport?.removeEventListener("resize", update);
			viewport?.removeEventListener("scroll", update);
		};
	}, [field]);

	if (!field) return null;

	const style: CSSProperties = { bottom: `${inset + GAP_ABOVE_KEYBOARD_PX}px` };
	return (
		<button
			type="button"
			className={`mobile-toolbar-floating-options ${cls("")}`}
			style={style}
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
   outranks the generic button rules that would otherwise square it. */
button.${root}.${root} {
	position: fixed;
	right: var(--size-4-3);
	z-index: var(--layer-notice);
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
