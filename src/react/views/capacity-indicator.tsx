import { toLocalISOString } from "@real1ty/obsidian-plugins";
import { MOBILE_MEDIA_QUERY, useMediaQuery, useObservable } from "@real1ty/obsidian-plugins-react";
import { memo, useImperativeHandle, useMemo, useState, type Ref } from "react";
import { combineLatest, from, of } from "rxjs";
import { debounceTime, map, startWith, switchMap } from "rxjs/operators";

import { cls, tid } from "../../constants";
import { isActiveSessionState, MinimizedModalManager } from "../../core/minimized-modal-manager";
import type { CalendarEvent } from "../../types/calendar";
import type { SingleCalendarConfig } from "../../types/settings";
import { getDayBounds, pickDurationFormatter } from "../../utils/stats";
import { calculateCapacityFromEvents, formatBoundaryRange, formatCapacityLabel } from "../../utils/stats/capacity";
import { useBundle } from "../contexts/bundle-context";

const CHANGES_DEBOUNCE_MS = 150;

export interface CapacityIndicatorHandle {
	setRange: (start: Date, end: Date) => void;
}

interface CapacityIndicatorProps {
	ref?: Ref<CapacityIndicatorHandle>;
	rangeStart?: Date;
	rangeEnd?: Date;
}

interface CapacityVM {
	label: string;
	tooltip: string;
}

function buildVM(
	events: CalendarEvent[],
	settings: SingleCalendarConfig,
	start: Date,
	end: Date,
	compact: boolean
): CapacityVM {
	const capacity = calculateCapacityFromEvents(events, start, end, settings.hourStart, settings.hourEnd);
	const fmt = pickDurationFormatter(settings);
	const label = formatCapacityLabel(capacity, settings.showDecimalHours, compact);
	return {
		// A phone header shares its row with the toggles, so the icon goes too.
		label: `${compact ? "" : "⏱ "}${label} (${capacity.percentUsed.toFixed(0)}%)`,
		tooltip: `Bounds: ${formatBoundaryRange(capacity)}\nRemaining: ${fmt(capacity.remainingMs)}`,
	};
}

export const CapacityIndicator = memo(function CapacityIndicator({
	ref,
	rangeStart,
	rangeEnd,
}: CapacityIndicatorProps) {
	const bundle = useBundle();
	// A phone header shares its row with the ▾ and the page actions, so minutes go.
	const compact = useMediaQuery(MOBILE_MEDIA_QUERY);
	const initialRange = useMemo(() => getDayBounds(new Date()), []);
	const [imperativeRange, setImperativeRange] = useState<{ start: Date; end: Date }>(initialRange);

	useImperativeHandle(
		ref,
		() => ({
			setRange: (start, end) => {
				setImperativeRange({ start, end });
			},
		}),
		[]
	);

	const start = rangeStart ?? imperativeRange.start;
	const end = rangeEnd ?? imperativeRange.end;
	const startMs = start.getTime();
	const endMs = end.getTime();

	const vm$ = useMemo(() => {
		const startDate = new Date(startMs);
		const endDate = new Date(endMs);

		return combineLatest([
			bundle.settingsStore.settings$,
			bundle.eventStore.changes$.pipe(debounceTime(CHANGES_DEBOUNCE_MS), startWith(null)),
		]).pipe(
			switchMap(([settings]) =>
				!settings.capacityTrackingEnabled
					? of(null)
					: from(
							bundle.eventStore.getEvents({
								start: toLocalISOString(startDate),
								end: toLocalISOString(endDate),
							})
						).pipe(map((events) => buildVM(events, settings, startDate, endDate, compact)))
			)
		);
	}, [bundle.eventStore, bundle.settingsStore, startMs, endMs, compact]);

	const vm = useObservable(vm$);
	// A running session takes this slot (the session pill mounts right after it):
	// on a phone header there is room for only one readout, and the live one wins.
	const session = useObservable(MinimizedModalManager.state$, MinimizedModalManager.getState());
	if (!vm || isActiveSessionState(session)) return null;

	return (
		<div className={cls("capacity-indicator")} title={vm.tooltip} data-testid={tid("capacity-indicator")}>
			{vm.label}
		</div>
	);
});
