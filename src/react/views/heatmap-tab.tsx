import { useApp } from "@real1ty/obsidian-plugins-react";
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import { distinctUntilChanged, map, skip } from "rxjs";

import { renderHeatmapInto, type HeatmapHandle } from "../../components/modals";
import { CSS_PREFIX } from "../../constants";
import { PRO_FEATURES } from "../../core/license";
import { getHeatmapRenderingKey } from "../../utils/calendar/settings";
import { useBundle } from "../contexts/bundle-context";
import { useBundleChangeEffect } from "../hooks/use-bundle-changes";
import { mountFilterBarToolbar, useFilterBarHandle } from "./filter-bar";
import { ProGatedContent } from "./pro-gated-content";

export interface HeatmapTabHandle {
	handleArrow(direction: "left" | "right" | "up" | "down"): void;
}

interface HeatmapTabProps {
	handleRef?: Ref<HeatmapTabHandle>;
}

const REFRESH_DEBOUNCE_MS = 100;

const HeatmapBody = memo(function HeatmapBody({ handleRef }: HeatmapTabProps) {
	const app = useApp();
	const bundle = useBundle();
	const containerRef = useRef<HTMLDivElement>(null);
	const heatmapRef = useRef<HeatmapHandle | null>(null);
	const { filterRef, onHandleReady, resetFilter } = useFilterBarHandle();

	const getFilteredEvents = useCallback(
		() => bundle.eventStore.getAllEvents().filter((event) => filterRef.current.shouldInclude(event)),
		[bundle, filterRef]
	);

	const handleFilterChange = useCallback(() => {
		heatmapRef.current?.refresh(getFilteredEvents());
	}, [getFilteredEvents]);

	useEffect(() => {
		const el = containerRef.current;
		if (!el) return;

		const handle = renderHeatmapInto(el, app, bundle, {
			events: getFilteredEvents(),
		});
		heatmapRef.current = handle;

		const unmountToolbar = mountFilterBarToolbar(handle.toolbarLeft, app, bundle, {
			onFilterChange: handleFilterChange,
			onHandleReady,
		});

		return () => {
			unmountToolbar();
			handle.destroy();
			heatmapRef.current = null;
			resetFilter();
		};
	}, [app, bundle, getFilteredEvents, handleFilterChange, onHandleReady, resetFilter]);

	const extra = useMemo(
		() => [bundle.settingsStore.settings$.pipe(skip(1), map(getHeatmapRenderingKey), distinctUntilChanged())],
		[bundle]
	);
	useBundleChangeEffect(
		bundle,
		() => {
			heatmapRef.current?.refresh(getFilteredEvents());
		},
		{ debounceMs: REFRESH_DEBOUNCE_MS, extra }
	);

	useImperativeHandle(
		handleRef,
		() => ({
			handleArrow: (direction) => heatmapRef.current?.handleArrow(direction),
		}),
		[]
	);

	return <div ref={containerRef} style={{ flex: "1 1 auto", minHeight: 0 }} data-testid={`${CSS_PREFIX}heatmap-tab`} />;
});

export const HeatmapTab = memo(function HeatmapTab(props: HeatmapTabProps) {
	return (
		<ProGatedContent
			featureName={PRO_FEATURES.HEATMAP}
			description="Visualize your events over time with an interactive heatmap. See patterns, streaks, and activity density at a glance."
			previewKey="HEATMAP"
		>
			<HeatmapBody {...props} />
		</ProGatedContent>
	);
});
