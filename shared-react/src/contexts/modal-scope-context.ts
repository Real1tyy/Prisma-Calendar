import type { Scope } from "obsidian";
import { createContext, useContext } from "react";

export type ModalScope = Pick<Scope, "register" | "unregister">;

/**
 * The keymap scope of the Obsidian modal a component renders in. Obsidian
 * offers every key to the top-most modal's scope before the focused element
 * sees it, so a hotkey registered here fires whatever has focus — nothing,
 * a field, or an embedded editor with key bindings of its own.
 */
export const ModalScopeContext = createContext<ModalScope | null>(null);

export function useModalScope(): ModalScope | null {
	return useContext(ModalScopeContext);
}
