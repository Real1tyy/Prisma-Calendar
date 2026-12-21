import { mergeSorted, perf, pollIntervalMsForEnv, WALL_CLOCK_PARSE_OPTS } from "@real1ty/obsidian-plugins";
import { DateTime } from "luxon";
import type { BehaviorSubject, Subscription } from "rxjs";
import BTree from "sorted-btree";

import { MARK_DONE_SCAN_INTERVAL_MS } from "../../constants";
import {
	eventDefaults,
	isAnyVirtual,
	isTimedEvent,
	type AllDayEvent,
	type CalendarEvent,
	type TimedEvent,
	type VirtualEventData,
} from "../../types/calendar";
import type { CalendarEventSource, RawEventSource } from "../../types/event-source";
import type { ISO } from "../../types/index";
import type { SingleCalendarConfig } from "../../types/settings";
import { allDayEnd, allDaySpanEnd, optionalEnd } from "../../utils/dates/all-day";
import { stripZ } from "../../utils/dates/iso";
import type { EventSourceView } from "../event-source-view";
import type { HolidayStore } from "../holidays";
import { MinimizedModalManager } from "../minimized-modal-manager";
import type { Parser } from "../parser";
import type { RecurringEventManager } from "../recurring-event-manager";
import type { VirtualEventStore } from "../virtual-event-store";
import { IndexedCacheStore } from "./indexed-cache-store";

export interface EventQuery {
	start: ISO;
	end: ISO;
}

export class EventStore extends IndexedCacheStore<CalendarEvent> {
	private static readonly SEP = "\0";
	private static readonly MAX = "\uffff";

	private readySubscription: Subscription | null = null;
	private settingsSubscription: Subscription | null = null;
	private settings: SingleCalendarConfig;
	private markDoneScanInterval: number | null = null;
	// Navigation BTrees — non-skipped timed events only (for fill-from-previous/next)
	private eventsByStartTime = new BTree<string, TimedEvent>();
	// Query BTrees — non-skipped events for range queries
	private timedByEndTime = new BTree<string, TimedEvent>();
	private allDayByEndTime = new BTree<string, AllDayEvent>();
	// Query BTrees — skipped events (separate so callers get exactly what they need)
	private skippedTimedByEndTime = new BTree<string, TimedEvent>();
	private skippedAllDayByEndTime = new BTree<string, AllDayEvent>();
	private holidayStore: HolidayStore | null = null;
	private virtualEventStore: VirtualEventStore | null = null;
	private virtualEventSubscription: Subscription | null = null;

	// ─── Lifecycle ────────────────────────────────────────────────

	constructor(
		private eventSource: CalendarEventSource,
		sourceView: EventSourceView,
		private parser: Parser,
		private recurringEventManager: RecurringEventManager,
		settingsStore: BehaviorSubject<SingleCalendarConfig>
	) {
		super(sourceView);

		this.settings = settingsStore.value;

		this.settingsSubscription = settingsStore.subscribe((newSettings) => {
			const markDoneChanged = this.settings.markPastInstancesAsDone !== newSettings.markPastInstancesAsDone;
			const filtersChanged =
				JSON.stringify(this.settings.filterExpressions) !== JSON.stringify(newSettings.filterExpressions);
			this.settings = newSettings;

			// Virtual events are filtered at query time, so no cached row changes
			// when only they are affected — the calendar still has to re-query.
			if (filtersChanged) this.scheduleRefresh();

			if (markDoneChanged) {
				if (newSettings.markPastInstancesAsDone) {
					this.startMarkDonePeriodicScan();
				} else {
					this.stopMarkDonePeriodicScan();
				}
			}
		});

		// Readiness comes from the view, which mirrors the table's — the store no
		// longer tracks indexing completion itself. The mark-done scan is an
		// automatic writer, so it may not start until the table says the index is
		// a complete picture of the vault ([[decision-vaulttable-write-gate]]).
		this.readySubscription = this.sourceView.ready$.subscribe((isReady: boolean) => {
			if (isReady) {
				this.flushPendingRefresh();
				if (this.settings.markPastInstancesAsDone) {
					this.startMarkDonePeriodicScan();
				}
			} else {
				// Indexing restarted (e.g., filter expressions changed or directory changed).
				// Clear the cache so events are re-parsed with updated settings.
				this.clearWithoutNotify();
			}
		});
	}

	override destroy(): void {
		this.stopMarkDonePeriodicScan();
		this.readySubscription?.unsubscribe();
		this.readySubscription = null;
		this.settingsSubscription?.unsubscribe();
		this.settingsSubscription = null;
		this.virtualEventSubscription?.unsubscribe();
		this.virtualEventSubscription = null;
		super.destroy();
	}

	override clear(): void {
		super.clear();
		this.clearAllTrees();
	}

	/**
	 * Clears the cache without notifying subscribers.
	 * Used during resync to avoid triggering a refresh before new data is loaded.
	 */
	clearWithoutNotify(): void {
		for (const cached of this.cache.values()) {
			this.onBeforeRemove(cached);
		}
		this.cache.clear();
		this.clearAllTrees();
	}

	// ─── Cache Hooks ──────────────────────────────────────────────

	protected buildTemplate(source: RawEventSource): CalendarEvent | null {
		return this.parser.parseEventSource(source);
	}

	protected override onAfterUpsert(event: CalendarEvent): void {
		this.addToSortedSets(event);
	}

	protected override onBeforeRemove(event: CalendarEvent): void {
		this.removeFromSortedSets(event);
	}

	// ─── Public Event API ─────────────────────────────────────────

	/**
	 * Returns non-skipped events in the given range: physical + virtual + holidays + manual virtual.
	 */
	async getEvents(query: EventQuery): Promise<CalendarEvent[]> {
		return perf.measureAsync("eventStore.getEvents", async () => {
			const physical = this.queryNonSkippedPhysical(query);
			// The bounds are wall-clock digits (the view's own range), and so are
			// the occurrence and holiday dates they are compared against — parse
			// them on the same anchor or the comparison is off by the device's
			// offset at the edges of the rendered window.
			const queryStart = DateTime.fromISO(stripZ(query.start), WALL_CLOCK_PARSE_OPTS);
			const queryEnd = DateTime.fromISO(stripZ(query.end), WALL_CLOCK_PARSE_OPTS);
			const virtualEvents = this.recurringEventManager.generateAllVirtualInstances(queryStart, queryEnd);

			let holidays: CalendarEvent[] = [];
			if (this.holidayStore) {
				holidays = await this.holidayStore.getHolidaysForRange(queryStart, queryEnd);
			}

			const store = this.virtualEventStore;
			const manualVirtual = store
				? store.getInRange(queryStart, queryEnd).map((v) => toCalendarEvent(v, store.getFilePath()))
				: [];

			// Physical events are pre-sorted. Sort only the supplementary arrays
			// (typically small) and merge, avoiding a full O(N log N) re-sort.
			// Note-backed events were filtered when parsed; virtual events carry their
			// note-like properties in `meta` and must pass the same settings filter.
			const visibleVirtual = [...virtualEvents, ...manualVirtual].filter((event) =>
				this.parser.matchesFilters(event.meta)
			);
			const supplementary = [...visibleVirtual, ...holidays];
			if (supplementary.length === 0) return physical;

			supplementary.sort(EventStore.compareByStart);
			return mergeSorted(physical, supplementary, EventStore.compareByStart);
		});
	}

	/**
	 * Returns only skipped physical events in the given range.
	 * Uses dedicated skipped BTrees — O(log n + k), no filtering needed.
	 */
	getSkippedEvents(query: EventQuery): CalendarEvent[] {
		return this.querySkippedPhysical(query);
	}

	/**
	 * Returns the count of skipped physical events in the given range.
	 * Reuses the shared scan logic but only increments a counter — no array allocation or sorting.
	 */
	countSkippedEvents(query: EventQuery): number {
		let count = 0;
		this.scanPhysicalFromTrees(query, this.skippedTimedByEndTime, this.skippedAllDayByEndTime, () => {
			count++;
		});
		return count;
	}

	/**
	 * Returns ALL physical events (both skipped and non-skipped) in the given range.
	 * Used by callers that need the full set (e.g., global search with filter toggles).
	 */
	getPhysicalEvents(query: EventQuery): CalendarEvent[] {
		const nonSkipped = this.queryNonSkippedPhysical(query);
		const skipped = this.querySkippedPhysical(query);
		return mergeSorted(nonSkipped, skipped, EventStore.compareByStart);
	}

	getAllEvents(): CalendarEvent[] {
		return this.getAll().sort(EventStore.compareByStart);
	}

	getEventByPath(filePath: string): CalendarEvent | null {
		return this.getByPath(filePath);
	}

	updateEvent(filePath: string, template: CalendarEvent): void {
		this.upsert(filePath, template);
	}

	/**
	 * Triggers a refresh notification without modifying the cache.
	 * Used when virtual events (like holidays) need to be refreshed.
	 */
	refreshVirtualEvents(): void {
		this.notifyChange();
	}

	setHolidayStore(holidayStore: HolidayStore): void {
		this.holidayStore = holidayStore;
	}

	setVirtualEventStore(store: VirtualEventStore): void {
		this.virtualEventSubscription?.unsubscribe();
		this.virtualEventStore = store;
		this.virtualEventSubscription = store.changes$.subscribe(() => this.notifyChange());
	}

	// ─── Query Helpers ────────────────────────────────────────────

	private queryNonSkippedPhysical(query: EventQuery): CalendarEvent[] {
		return this.queryPhysicalFromTrees(query, this.timedByEndTime, this.allDayByEndTime);
	}

	private querySkippedPhysical(query: EventQuery): CalendarEvent[] {
		return this.queryPhysicalFromTrees(query, this.skippedTimedByEndTime, this.skippedAllDayByEndTime);
	}

	/**
	 * Queries physical events from the given BTree pair using range scans.
	 * Timed: events whose [start, end) intersects [queryStart, queryEnd).
	 * All-day: the same exclusive-end overlap rule as timed events.
	 */
	private queryPhysicalFromTrees(
		query: EventQuery,
		timedTree: BTree<string, TimedEvent>,
		allDayTree: BTree<string, AllDayEvent>
	): CalendarEvent[] {
		const timedResults: CalendarEvent[] = [];
		const allDayResults: CalendarEvent[] = [];

		this.scanPhysicalFromTrees(query, timedTree, allDayTree, (event) => {
			if (isTimedEvent(event)) {
				timedResults.push(event);
			} else {
				allDayResults.push(event);
			}
		});

		timedResults.sort(EventStore.compareByStart);
		allDayResults.sort(EventStore.compareByStart);
		return mergeSorted(timedResults, allDayResults, EventStore.compareByStart);
	}

	/**
	 * Shared BTree range scan logic. Visits each matching event via the callback.
	 * Used by both queryPhysicalFromTrees (collects into arrays) and
	 * countSkippedEvents (increments a counter) to avoid duplicating scan logic.
	 */
	private scanPhysicalFromTrees(
		query: EventQuery,
		timedTree: BTree<string, TimedEvent>,
		allDayTree: BTree<string, AllDayEvent>,
		visitor: (event: CalendarEvent) => void
	): void {
		let queryStartNorm: string;
		let queryEndNorm: string;
		try {
			queryStartNorm = this.normIso(query.start);
			queryEndNorm = this.normIso(query.end);
		} catch {
			return;
		}

		// Tree is keyed on end-time, so forRange from `queryStart` inclusive would
		// also visit events with end == queryStart. One with a length only touches
		// the range — filter it out to match `getEventsInRange` and `aggregateStats`.
		// A zero-length event there starts inside it, and is in no other range.
		const timedLowKey = `${queryStartNorm}${EventStore.SEP}`;
		timedTree.forRange(timedLowKey, EventStore.MAX, true, (_key, event) => {
			const start = this.normIso(event.start);
			if (start < queryEndNorm && (this.normIso(event.end) > queryStartNorm || start === queryStartNorm)) {
				visitor(event);
			}
		});

		const allDayLowKey = `${queryStartNorm}${EventStore.SEP}`;
		// The key's fixed-width prefix is the resolved exclusive end, so the scan never re-parses dates.
		allDayTree.forRange(allDayLowKey, EventStore.MAX, true, (key, event) => {
			if (this.normIso(event.start) < queryEndNorm && key.slice(0, 19) > queryStartNorm) visitor(event);
		});
	}

	// ─── Navigation ───────────────────────────────────────────────

	findNextEventByStartTime(currentStartISO: string, excludeFilePath?: string): CalendarEvent | null {
		return this.findAdjacentEventInTree(
			currentStartISO,
			excludeFilePath,
			this.eventsByStartTime,
			(tree, key) => tree.nextHigherPair(key),
			(t) => `${t}${EventStore.SEP}`
		);
	}

	findPreviousEventByEndTime(currentEndISO: string, excludeFilePath?: string): CalendarEvent | null {
		return this.findAdjacentEventInTree(
			currentEndISO,
			excludeFilePath,
			this.timedByEndTime,
			(tree, key) => tree.nextLowerPair(key),
			(t) => `${t}${EventStore.SEP}${EventStore.MAX}`
		);
	}

	private findAdjacentEventInTree(
		currentTimeISO: string,
		excludeFilePath: string | undefined,
		tree: BTree<string, TimedEvent>,
		getNextPair: (tree: BTree<string, TimedEvent>, key: string) => [string, TimedEvent] | undefined,
		makeSearchKey: (currentTime: string) => string
	): TimedEvent | null {
		const currentTime = this.normIso(currentTimeISO);
		let pair = getNextPair(tree, makeSearchKey(currentTime));

		while (pair) {
			const [key, event] = pair;
			if (!excludeFilePath || event.ref.filePath !== excludeFilePath) {
				return event;
			}
			pair = getNextPair(tree, key);
		}

		return null;
	}

	// ─── Tree Management ──────────────────────────────────────────

	private addToSortedSets(event: CalendarEvent): void {
		if (isTimedEvent(event)) {
			const endKey = this.makeTreeKey(this.normIso(event.end), event.ref.filePath);
			if (event.skipped) {
				this.skippedTimedByEndTime.set(endKey, event);
			} else {
				this.timedByEndTime.set(endKey, event);
				// Navigation index — non-skipped only
				const startKey = this.makeTreeKey(this.normIso(event.start), event.ref.filePath);
				this.eventsByStartTime.set(startKey, event);
			}
		} else {
			const dateKey = this.makeTreeKey(this.normIso(allDayEnd(event.start, event.end)), event.ref.filePath);
			if (event.skipped) {
				this.skippedAllDayByEndTime.set(dateKey, event);
			} else {
				this.allDayByEndTime.set(dateKey, event);
			}
		}
	}

	private removeFromSortedSets(event: CalendarEvent): void {
		if (isTimedEvent(event)) {
			const endKey = this.makeTreeKey(this.normIso(event.end), event.ref.filePath);
			if (event.skipped) {
				this.skippedTimedByEndTime.delete(endKey);
			} else {
				this.timedByEndTime.delete(endKey);
				const startKey = this.makeTreeKey(this.normIso(event.start), event.ref.filePath);
				this.eventsByStartTime.delete(startKey);
			}
		} else {
			const dateKey = this.makeTreeKey(this.normIso(allDayEnd(event.start, event.end)), event.ref.filePath);
			if (event.skipped) {
				this.skippedAllDayByEndTime.delete(dateKey);
			} else {
				this.allDayByEndTime.delete(dateKey);
			}
		}
	}

	private clearAllTrees(): void {
		this.eventsByStartTime.clear();
		this.timedByEndTime.clear();
		this.allDayByEndTime.clear();
		this.skippedTimedByEndTime.clear();
		this.skippedAllDayByEndTime.clear();
	}

	// ─── Mark Done Periodic Scan ─────────────────────────────────

	private startMarkDonePeriodicScan(): void {
		this.stopMarkDonePeriodicScan();
		this.markDoneScanInterval = window.setInterval(
			() => this.scanPastEventsForMarkDone(),
			pollIntervalMsForEnv(MARK_DONE_SCAN_INTERVAL_MS)
		);
	}

	private stopMarkDonePeriodicScan(): void {
		if (this.markDoneScanInterval !== null) {
			window.clearInterval(this.markDoneScanInterval);
			this.markDoneScanInterval = null;
		}
	}

	private scanPastEventsForMarkDone(): void {
		if (!this.settings.markPastInstancesAsDone) return;
		// A read-only device performs no automatic writes; skip the scan rather
		// than dispatch a thousand writes the repository would drop one by one.
		if (this.eventSource.isReadOnly) return;

		const now = DateTime.now();
		const nowIso = now.toISO({ suppressMilliseconds: true, includeOffset: false });
		// All-day spans become past at their exclusive midnight boundary.
		const startOfTodayIso = now.startOf("day").toISO({ suppressMilliseconds: true, includeOffset: false });
		const doneValue = this.settings.doneValue;

		for (const event of this.cache.values()) {
			if (isAnyVirtual(event.virtualKind)) continue;
			if (event.metadata.rruleType) continue;
			if (event.metadata.status === doneValue) continue;
			// Skip events actively being tracked by the stopwatch
			if (MinimizedModalManager.isSessionNote(event.ref.filePath)) continue;

			const isPast = isTimedEvent(event)
				? event.end < nowIso
				: allDayEnd(event.start, event.end).slice(0, 19) <= startOfTodayIso;
			if (!isPast) continue;

			void this.eventSource.markFileAsDone(event.ref.filePath);
		}
	}

	// ─── Utilities ────────────────────────────────────────────────

	private static compareByStart(this: void, a: CalendarEvent, b: CalendarEvent): number {
		return a.start.localeCompare(b.start);
	}

	/**
	 * Normalizes an ISO string to a consistent format for BTree key comparison.
	 * Strips any Z suffix and ensures a fixed-length `YYYY-MM-DDTHH:MM:SS` format.
	 * Both keys and query bounds pass through this, ensuring consistent comparison.
	 */
	private normIso(iso: string): string {
		const stripped = stripZ(iso);
		if (stripped.length === 19) return stripped;
		if (stripped.length === 10) return `${stripped}T00:00:00`;
		return stripped.slice(0, 19);
	}

	private makeTreeKey(time: string, filePath: string): string {
		return `${time}${EventStore.SEP}${filePath}`;
	}
}

export function toCalendarEvent(data: VirtualEventData, virtualFilePath: string): CalendarEvent {
	const base = {
		...eventDefaults(),
		id: data.id,
		ref: { filePath: virtualFilePath },
		title: data.title,
		virtualKind: "manual" as const,
		meta: data.properties,
	};

	return data.allDay
		? {
				...base,
				type: "allDay" as const,
				start: data.start,
				...optionalEnd(allDaySpanEnd(data.start, data.end)),
				allDay: true as const,
			}
		: {
				...base,
				type: "timed" as const,
				start: data.start,
				end: data.end ?? data.start,
				allDay: false as const,
			};
}
