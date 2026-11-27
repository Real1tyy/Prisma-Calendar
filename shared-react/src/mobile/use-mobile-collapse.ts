import { useCallback, useEffect, useRef, useState } from "react";

import { useMediaQuery } from "../hooks/dom/use-media-query";
import { MOBILE_MEDIA_QUERY } from "../responsive";

// Every mounted instance per key, so two controls for one piece of chrome (a header
// button and the bar it folds) never disagree. Module scope: the flag is per key.
const subscribers = new Map<string, Set<(collapsed: boolean) => void>>();

function subscribe(key: string, listener: (collapsed: boolean) => void): () => void {
	const set = subscribers.get(key) ?? new Set();
	set.add(listener);
	subscribers.set(key, set);
	return () => {
		set.delete(listener);
		if (set.size === 0) subscribers.delete(key);
	};
}

function publish(key: string, collapsed: boolean): void {
	for (const listener of subscribers.get(key) ?? []) listener(collapsed);
}

export interface UseMobileCollapseOptions {
	/** `localStorage` slot the collapse flag is kept in. Namespace it per view. */
	storageKey: string;
	/** Set false to opt out entirely — the hook then always reports expanded. Default: true. */
	enabled?: boolean;
	/** Collapse state for a session that has no stored answer yet. Default: true. */
	defaultCollapsed?: boolean;
}

export interface MobileCollapse {
	isMobile: boolean;
	collapsed: boolean;
	setCollapsed: (collapsed: boolean) => void;
	toggle: () => void;
}

/**
 * Remembered "is this piece of chrome folded away?" state for narrow panes: the
 * primitive behind every collapsible-chrome toggle (the tab bar, view filters, …).
 *
 * Collapsing is a *mobile* affordance, so above the breakpoint the hook reports
 * expanded and never touches storage — a desktop user who once collapsed a
 * narrow side-dock must not find their full-width chrome missing. `localStorage`
 * rather than settings: the choice survives restarts on this device only, never
 * synced to another one. See [[knowledge-collapsible-mobile-chrome-tab-bar-and-calendar-header]].
 */
export function useMobileCollapse({
	storageKey,
	enabled = true,
	defaultCollapsed = true,
}: UseMobileCollapseOptions): MobileCollapse {
	const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
	const active = enabled && isMobile;

	// Seeded synchronously when the first render is already mobile, so a stored
	// "expanded" doesn't flash as collapsed for a frame before an effect corrects it.
	const [stored, setStored] = useState<boolean>(() =>
		active ? (readStoredFlag(storageKey) ?? defaultCollapsed) : defaultCollapsed
	);

	// Which key the current `stored` value was seeded from — `null` while the pane
	// has never been mobile. Re-seeds when the pane crosses into mobile (rotation,
	// dock resize) or the consumer swaps the key, and only then: a plain
	// `[storageKey]` effect would clobber the user's toggle on every re-render.
	const seededKeyRef = useRef<string | null>(active ? storageKey : null);

	useEffect(() => {
		if (!active || seededKeyRef.current === storageKey) return;
		seededKeyRef.current = storageKey;
		setStored(readStoredFlag(storageKey) ?? defaultCollapsed);
	}, [active, storageKey, defaultCollapsed]);

	useEffect(() => (active ? subscribe(storageKey, setStored) : undefined), [active, storageKey]);

	const setCollapsed = useCallback(
		(collapsed: boolean) => {
			setStored(collapsed);
			if (!active) return;
			writeStoredFlag(storageKey, collapsed);
			publish(storageKey, collapsed);
		},
		[active, storageKey]
	);

	const toggle = useCallback(() => setCollapsed(!stored), [setCollapsed, stored]);

	return { isMobile, collapsed: active && stored, setCollapsed, toggle };
}

/**
 * `localStorage` access is wrapped because it *throws* rather than returning
 * null under a private-mode / restricted-storage renderer (Obsidian mobile is
 * one). A tab bar must never take the view down over a cached boolean, so a
 * throwing store degrades to the hook's in-memory state.
 */
function readStoredFlag(key: string): boolean | null {
	try {
		const raw = getLocalStorage()?.getItem(key);
		if (raw === "true") return true;
		if (raw === "false") return false;
		return null;
	} catch {
		return null;
	}
}

function writeStoredFlag(key: string, value: boolean): void {
	try {
		getLocalStorage()?.setItem(key, String(value));
	} catch {
		// Intentionally swallowed — see readStoredFlag.
	}
}

/**
 * `lib.dom` types `window.localStorage` as always present, but it is absent
 * under SSR and in test envs that don't implement it — read it through a
 * nullable lens so the runtime guard stays honest instead of being optimised
 * away by `no-unnecessary-condition`. (Same shape as `getMatchMedia` in
 * `use-media-query`.)
 */
function getLocalStorage(): Storage | undefined {
	if (typeof window === "undefined") return undefined;
	const win = window as { localStorage?: Storage };
	return win.localStorage;
}
