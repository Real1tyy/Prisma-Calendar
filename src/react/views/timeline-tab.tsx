import { useApp } from "@real1ty/obsidian-plugins-react";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { distinctUntilChanged, map, skip } from "rxjs";

import { renderTimelineInto, type TimelineHandle } from "../../components/modals";
import { CSS_PREFIX } from "../../constants";
import { getTimelineRenderingKey } from "../../utils/calendar/settings";
import { useBundle } from "../contexts/bundle-context";
import { useBundleChangeEffect } from "../hooks/use-bundle-changes";
import { mountFilterBarToolbar, useFilterBarHandle } from "./filter-bar";

const REFRESH_DEBOUNCE_MS = 100;

export const TimelineTab = memo(function TimelineTab() {
	const app = useApp();
	const bundle = useBundle();
	const containerRef = useRef<HTMLDivElement>(null);
	const handleRef = useRef<TimelineHandle | null>(null);
	const { filterRef, onHandleReady, resetFilter } = useFilterBarHandle();

	const handleFilterChange = useCallback(() => {
		handleRef.current?.setEventFilter((event) => filterRef.current.shouldInclude(event));
	}, [filterRef]);

	useEffect(() => {
		const el = containerRef.current;
		if (!el) return;

		const handle = renderTimelineInto(el, app, bundle, {
			fillContainer: true,
			eventFilter: (event) => filterRef.current.shouldInclude(event),
		});
		handleRef.current = handle;

		const unmountToolbar = mountFilterBarToolbar(handle.toolbarLeft, app, bundle, {
			onFilterChange: handleFilterChange,
			onHandleReady,
		});

		return () => {
			unmountToolbar();
			handle.destroy();
			handleRef.current = null;
			resetFilter();
		};
	}, [app, bundle, filterRef, handleFilterChange, onHandleReady, resetFilter]);

	const extra = useMemo(
		() => [bundle.settingsStore.settings$.pipe(skip(1), map(getTimelineRenderingKey), distinctUntilChanged())],
		[bundle]
	);
	useBundleChangeEffect(
		bundle,
		() => {
			handleRef.current?.invalidateAndRefetch();
		},
		{ debounceMs: REFRESH_DEBOUNCE_MS, extra }
	);

	return (
		<div ref={containerRef} style={{ flex: "1 1 auto", minHeight: 0 }} data-testid={`${CSS_PREFIX}timeline-tab`} />
	);
});
