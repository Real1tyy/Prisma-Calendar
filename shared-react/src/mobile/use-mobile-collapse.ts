import { LocalKV } from "@real1ty/obsidian-plugins";
import { useCallback } from "react";
import { z } from "zod";

import { useMediaQuery } from "../hooks/dom/use-media-query";
import { useLocalKVState } from "../hooks/storage/use-local-kv";
import { MOBILE_MEDIA_QUERY } from "../responsive";

// No namespace: each `storageKey` is already a full key, and released ones stay readable.
const collapsedKV = new LocalKV({ schema: z.boolean() });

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
 * Two controls with the same `storageKey` always agree.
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
	const [stored, setCollapsed] = useLocalKVState(collapsedKV, active ? storageKey : undefined, defaultCollapsed);
	const toggle = useCallback(() => setCollapsed((prev) => !prev), [setCollapsed]);

	return { isMobile, collapsed: active && stored, setCollapsed, toggle };
}
