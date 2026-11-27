import {
	CommittedFilterInput,
	renderReactInline,
	useMobileCollapse,
	type CommittedFilterInputHandle,
} from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";
import { memo, useCallback, useEffect, useRef, type RefObject } from "react";

import { CSS_PREFIX } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import type { CalendarEvent } from "../../types/calendar";
import { createExpressionMatcher, matchesSearch, type ExpressionMatcher } from "../../utils/filters/logic";
import { BundleContext } from "../contexts/bundle-context";
import { FilterPresetSelector } from "./filter-preset-selector";
import { VIEW_FILTERS_COLLAPSE_STORAGE_KEY } from "./header-toggles";

const SEARCH_DEBOUNCE_MS = 300;
const EXPRESSION_DEBOUNCE_MS = 300;

export interface FilterBarHandle {
	shouldInclude: (event: CalendarEvent) => boolean;
}

interface FilterBarProps {
	onFilterChange: () => void;
	onHandleReady: (handle: FilterBarHandle) => void;
}

export const PASS_ALL_FILTER: FilterBarHandle = { shouldInclude: () => true };

/**
 * Holds the live FilterBar handle for an imperative view. The ref reads as pass-all until the
 * bar reports ready, and `resetFilter` restores that before the bar's root is torn down.
 */
export function useFilterBarHandle(): {
	filterRef: RefObject<FilterBarHandle>;
	onHandleReady: (handle: FilterBarHandle) => void;
	resetFilter: () => void;
} {
	const filterRef = useRef<FilterBarHandle>(PASS_ALL_FILTER);
	const onHandleReady = useCallback((handle: FilterBarHandle) => {
		filterRef.current = handle;
	}, []);
	const resetFilter = useCallback(() => {
		filterRef.current = PASS_ALL_FILTER;
	}, []);
	return { filterRef, onHandleReady, resetFilter };
}

export const FilterBar = memo(function FilterBar({ onFilterChange, onHandleReady }: FilterBarProps) {
	const searchHandle = useRef<CommittedFilterInputHandle>(null);
	const expressionHandle = useRef<CommittedFilterInputHandle>(null);

	// Built lazily from callbacks: the matcher's getter reads a ref, which must never happen during render.
	const matcherRef = useRef<ExpressionMatcher | null>(null);
	const getMatcher = useCallback(
		() => (matcherRef.current ??= createExpressionMatcher(() => expressionHandle.current?.getValue() ?? "")),
		[]
	);

	const onSearchCommit = useCallback(() => onFilterChange(), [onFilterChange]);

	const onExpressionCommit = useCallback(() => {
		getMatcher().invalidate();
		onFilterChange();
	}, [getMatcher, onFilterChange]);

	const onPresetSelected = useCallback((expression: string) => expressionHandle.current?.setValue(expression), []);

	// Folded on a phone by the header ▾. CSS hides the bar rather than unmounting it, so
	// typed filters survive the fold.
	const { collapsed } = useMobileCollapse({ storageKey: VIEW_FILTERS_COLLAPSE_STORAGE_KEY });

	useEffect(() => {
		onHandleReady({
			shouldInclude: (event: CalendarEvent) =>
				matchesSearch(searchHandle.current?.getValue() ?? "", { title: event.title }) &&
				getMatcher().evaluate(event.meta),
		});
	}, [onHandleReady, getMatcher]);

	return (
		<div className="prisma-view-filter-bar" data-testid="prisma-filter-bar" data-collapsed={collapsed}>
			<FilterPresetSelector onPresetSelected={onPresetSelected} />
			<CommittedFilterInput
				handleRef={expressionHandle}
				placeholder="Status === 'Done'"
				className="prisma-fc-expression-input"
				debounceMs={EXPRESSION_DEBOUNCE_MS}
				flushOnBlur
				testId="prisma-filter-expression"
				onCommit={onExpressionCommit}
			/>
			<CommittedFilterInput
				handleRef={searchHandle}
				placeholder="Search events..."
				className="prisma-fc-search-input"
				debounceMs={SEARCH_DEBOUNCE_MS}
				flushOnBlur
				testId="prisma-filter-search"
				onCommit={onSearchCommit}
			/>
		</div>
	);
});

/** Mounts a FilterBar into an imperative renderer's toolbar slot. */
export function mountFilterBarToolbar(
	toolbarEl: HTMLElement,
	app: App,
	bundle: CalendarBundle,
	props: FilterBarProps
): () => void {
	return renderReactInline(
		toolbarEl,
		<BundleContext value={bundle}>
			<FilterBar {...props} />
		</BundleContext>,
		app,
		{ cssPrefix: CSS_PREFIX }
	);
}
