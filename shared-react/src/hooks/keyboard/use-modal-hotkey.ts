import type { Modifier } from "obsidian";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useModalScope } from "../../contexts/modal-scope-context";

/**
 * Binds a hotkey on the enclosing modal's keymap scope for as long as the
 * component is mounted. Outside a modal it does nothing. The handler is read
 * through a ref, so a new closure every render never re-binds the key.
 * Returns whether a modal scope is present.
 */
export function useModalHotkey(modifiers: Modifier[], key: string, handler: () => void): boolean {
	const scope = useModalScope();
	const handlerRef = useRef(handler);
	useLayoutEffect(() => {
		handlerRef.current = handler;
	});
	const modifierKey = modifiers.join("+");

	useEffect(() => {
		if (!scope) return;
		const registered = scope.register(modifierKey ? (modifierKey.split("+") as Modifier[]) : [], key, () => {
			handlerRef.current();
			return false;
		});
		return () => scope.unregister(registered);
	}, [scope, modifierKey, key]);

	return scope !== null;
}
