import { ObsidianIcon, useApp } from "@real1ty/obsidian-plugins-react";
import { DateTime } from "luxon";
import {
	memo,
	useCallback,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type Ref,
} from "react";

import { cls, tid } from "../../../constants";
import type { CalendarEvent } from "../../../types/calendar";
import { attachCalendarTouchNavigation } from "../../../utils/calendar/touch-navigation";
import {
	filterReflectionEvents,
	firstReflectionDay,
	intervalIncludes,
	REFLECTION_SCOPE_LABELS,
	reflectionDayRange,
	reflectionIntervalRange,
	ReflectionScopeSchema,
	resolveReflectionIndex,
	shiftDay,
	stepReflectionCursor,
	type ReflectionCursor,
	type ReflectionDirection,
	type ReflectionInterval,
	type ReflectionScope,
} from "../../../utils/reflection/reflection-navigation";
import { useBundle } from "../../contexts/bundle-context";
import { useBundleChanges } from "../../hooks/use-bundle-changes";
import {
	ReflectionEventCard,
	type ReflectionCollapsedSections,
	type ReflectionPropertySection,
} from "./reflection-event-card";

const REFRESH_DEBOUNCE_MS = 100;
// Swiping inside the note editor would fight text selection and its drag
// handles, so only the card around it (header, properties, empty space) swipes.
const REFLECTION_IGNORED_SWIPE_ORIGINS = "input, textarea, select, button, .cm-editor, [contenteditable]";

export interface ReflectionTabHandle {
	prev(): void;
	next(): void;
	/** Jumps to the calendar's interval when it moved since the last sync. */
	syncToCalendar(): void;
}

interface ReflectionTabProps {
	handleRef?: Ref<ReflectionTabHandle>;
	/** The calendar's visible interval, or null before the calendar has rendered. */
	calendarInterval?: () => ReflectionInterval | null;
}

const intervalKey = (interval: ReflectionInterval): string => `${interval.start}/${interval.end}`;

function todayIso(): string {
	return DateTime.now().toISODate();
}

interface IconButtonProps {
	icon: string;
	label: string;
	testId: string;
	onClick: () => void;
	disabled?: boolean;
}

function IconButton({ icon, label, testId, onClick, disabled }: IconButtonProps) {
	return (
		<button
			type="button"
			className={cls("reflection-nav-button")}
			aria-label={label}
			title={label}
			onClick={onClick}
			disabled={disabled}
			data-testid={testId}
		>
			<ObsidianIcon icon={icon} />
		</button>
	);
}

export const ReflectionTab = memo(function ReflectionTab({ handleRef, calendarInterval }: ReflectionTabProps) {
	const app = useApp();
	const bundle = useBundle();
	// Session-only: the setting seeds it, switching never writes back.
	const [scope, setScope] = useState<ReflectionScope>(
		() => bundle.settingsStore.currentSettings.reflectionDefaultScope
	);
	// Session-only too, and shared across cards so stepping keeps what you opened.
	const [collapsed, setCollapsed] = useState<ReflectionCollapsedSections>(() => {
		const settings = bundle.settingsStore.currentSettings;
		return {
			display: settings.reflectionCollapseDisplayProperties,
			other: settings.reflectionCollapseOtherProperties,
		};
	});
	const [filtersOpen, setFiltersOpen] = useState(false);
	const toggleSection = useCallback((section: ReflectionPropertySection, next: boolean) => {
		setCollapsed((prev) => ({ ...prev, [section]: next }));
	}, []);
	// Open where the calendar is — today when its interval includes today, else
	// the interval's start until its first event's day is known.
	const [cursor, setCursor] = useState<ReflectionCursor>(() => {
		const interval = calendarInterval?.();
		const today = todayIso();
		return { day: interval && !intervalIncludes(interval, today) ? interval.start : today, target: "first" };
	});
	const [loaded, setLoaded] = useState<{ day: string; events: CalendarEvent[] } | null>(null);
	const changeToken = useBundleChanges(bundle, { debounceMs: REFRESH_DEBOUNCE_MS });

	useEffect(() => {
		let cancelled = false;
		const day = cursor.day;
		void bundle.eventStore.getEvents(reflectionDayRange(day)).then((events) => {
			if (!cancelled) setLoaded({ day, events });
		});
		return () => {
			cancelled = true;
		};
	}, [bundle, cursor.day, changeToken]);

	const events = useMemo(
		() => (loaded?.day === cursor.day ? filterReflectionEvents(loaded.events, scope) : null),
		[loaded, cursor.day, scope]
	);
	const count = events?.length ?? 0;
	const index = resolveReflectionIndex(cursor.target, count);
	const current = events && index !== -1 ? events[index] : undefined;

	// Read through a ref so the imperative handle (bound once by the tab's key
	// handlers) always steps from the latest cursor and loaded count.
	const latest = useRef({ events, cursor, scope });
	useLayoutEffect(() => {
		latest.current = { events, cursor, scope };
	});

	const step = useCallback((direction: ReflectionDirection) => {
		const { events: list, cursor: at } = latest.current;
		// Before the day's events arrive the count is unknown; stepping then would
		// treat a full day as empty and skip it.
		if (list === null) return;
		setCursor(stepReflectionCursor(at, direction, list.length));
	}, []);

	// Follows calendar navigation, not tab switches: an unchanged interval keeps
	// the reader's place, so leaving for another tab and back loses nothing.
	const syncedInterval = useRef<string | null>(null);
	// The host may pass a new getter on every render; syncing is tied to mount and
	// tab activation, never to that identity.
	const intervalSource = useRef(calendarInterval);
	useLayoutEffect(() => {
		intervalSource.current = calendarInterval;
	});
	const syncToCalendar = useCallback(() => {
		const interval = intervalSource.current?.();
		if (!interval || intervalKey(interval) === syncedInterval.current) return;
		syncedInterval.current = intervalKey(interval);
		const today = todayIso();
		if (intervalIncludes(interval, today)) {
			setCursor({ day: today, target: "first" });
			return;
		}
		const from = latest.current.cursor;
		void bundle.eventStore.getEvents(reflectionIntervalRange(interval)).then((intervalEvents) => {
			if (syncedInterval.current !== intervalKey(interval)) return;
			const day = firstReflectionDay(intervalEvents, latest.current.scope, interval);
			// The reader stepped while this loaded — their choice wins.
			setCursor((prev) => (prev === from ? { day, target: "first" } : prev));
		});
	}, [bundle]);
	useEffect(syncToCalendar, [syncToCalendar]);

	useImperativeHandle(handleRef, () => ({ prev: () => step("prev"), next: () => step("next"), syncToCalendar }), [
		step,
		syncToCalendar,
	]);

	const rootRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const container = rootRef.current;
		if (!container) return;
		return attachCalendarTouchNavigation({
			container,
			onPrev: () => step("prev"),
			onNext: () => step("next"),
			ignoredOrigins: REFLECTION_IGNORED_SWIPE_ORIGINS,
		});
	}, [step]);

	const goToDay = useCallback((day: string) => setCursor({ day, target: "first" }), []);

	// Narrowing keeps the event you are reading when it survives the new scope.
	const changeScope = useCallback(
		(next: ReflectionScope) => {
			setScope(next);
			if (!loaded || loaded.day !== cursor.day || !current) return;
			const kept = filterReflectionEvents(loaded.events, next).findIndex((e) => e.id === current.id);
			setCursor({ day: cursor.day, target: kept === -1 ? "first" : kept });
		},
		[setScope, loaded, cursor.day, current]
	);
	const day = DateTime.fromISO(cursor.day);
	const dayLabel = day.toLocaleString({ weekday: "long", month: "long", day: "numeric", year: "numeric" });
	const shortDayLabel = day.toLocaleString({
		weekday: "short",
		month: "short",
		day: "numeric",
		...(day.year === DateTime.now().year ? {} : { year: "numeric" }),
	});
	const isToday = cursor.day === todayIso();

	return (
		<div ref={rootRef} className={cls("reflection")} data-testid={tid("reflection")}>
			<div className={cls("reflection-toolbar")}>
				<div className={cls("reflection-day-nav")}>
					<IconButton
						icon="chevrons-left"
						label="Previous day"
						testId={tid("reflection-prev-day")}
						onClick={() => goToDay(shiftDay(cursor.day, -1))}
					/>
					{/* On a phone the picker lies invisibly over the short label, so tapping the
					    day opens the system date picker — see the phone block in _reflection.scss. */}
					<div className={cls("reflection-day")}>
						<span className={cls("reflection-day-label")} data-testid={tid("reflection-day-label")}>
							{dayLabel}
						</span>
						<span className={cls("reflection-day-label-short")} aria-hidden="true">
							{shortDayLabel}
							<ObsidianIcon icon="calendar" />
						</span>
						<input
							type="date"
							className={cls("reflection-date-picker")}
							value={cursor.day}
							// Clearing the field yields "" — there is no day to jump to.
							onChange={(e) => e.target.value && goToDay(e.target.value)}
							aria-label="Go to day"
							data-testid={tid("reflection-date-picker")}
						/>
					</div>
					<IconButton
						icon="chevrons-right"
						label="Next day"
						testId={tid("reflection-next-day")}
						onClick={() => goToDay(shiftDay(cursor.day, 1))}
					/>
					<button
						type="button"
						className={cls("reflection-today")}
						onClick={() => goToDay(todayIso())}
						disabled={isToday}
						data-testid={tid("reflection-today")}
					>
						Today
					</button>
					{/* Phone only (see _reflection.scss): the scope switch folds behind it to save a row. */}
					<button
						type="button"
						className={cls("reflection-filter-toggle")}
						aria-label="Filter events"
						title="Filter events"
						aria-expanded={filtersOpen}
						data-filtered={scope !== "both"}
						onClick={() => setFiltersOpen((open) => !open)}
						data-testid={tid("reflection-filter-toggle")}
					>
						<ObsidianIcon icon="filter" />
					</button>
				</div>
				<div className={cls("reflection-scope")} role="group" aria-label="Events to include" data-open={filtersOpen}>
					{ReflectionScopeSchema.options.map((option) => (
						<button
							key={option}
							type="button"
							className={cls("reflection-scope-option")}
							aria-pressed={scope === option}
							onClick={() => changeScope(option)}
							data-testid={tid(`reflection-scope-${option}`)}
						>
							{REFLECTION_SCOPE_LABELS[option]}
						</button>
					))}
				</div>
			</div>

			<div className={cls("reflection-body")}>
				{current ? (
					<ReflectionEventCard
						key={current.id}
						app={app}
						bundle={bundle}
						event={current}
						collapsed={collapsed}
						onToggleSection={toggleSection}
					/>
				) : (
					<div className={cls("reflection-empty")} data-testid={tid("reflection-empty")}>
						{events === null
							? "Loading…"
							: scope === "both"
								? "No events on this day."
								: `No ${REFLECTION_SCOPE_LABELS[scope].toLowerCase()} events on this day.`}
					</div>
				)}
			</div>

			<div className={cls("reflection-event-nav")}>
				<button
					type="button"
					className={cls("reflection-step")}
					onClick={() => step("prev")}
					data-testid={tid("reflection-prev")}
				>
					<ObsidianIcon icon="chevron-left" /> Previous
				</button>
				<span className={cls("reflection-counter")} data-testid={tid("reflection-counter")}>
					{count === 0 ? "0 / 0" : `${index + 1} / ${count}`}
				</span>
				<button
					type="button"
					className={cls("reflection-step")}
					onClick={() => step("next")}
					data-testid={tid("reflection-next")}
				>
					Next <ObsidianIcon icon="chevron-right" />
				</button>
			</div>
		</div>
	);
});
