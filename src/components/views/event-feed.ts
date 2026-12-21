import type { Calendar } from "@fullcalendar/core";
import { runProgressively, type RunProgress } from "@real1ty/obsidian-plugins";
import { BehaviorSubject } from "rxjs";

import type { FCPrismaEventInput } from "../../types/calendar";
import { diffEvents, eventFingerprint, findRenderDrift } from "../../utils/events/diff";
import { addEventsInBulk, eventIdsIn, removeEventsInBulk } from "./bulk-events";

/** Up to this many new tiles draw too fast for filling in gradually to help. */
export const PROGRESSIVE_THRESHOLD = 100;

/** Matches no real fingerprint, so the event counts as changed. */
const OUTDATED = "";

export interface EventFeedHooks {
	/** While true, a running load holds still. */
	isPaused?: () => boolean;
}

export interface EventSyncHooks {
	/** Events that left the range are gone; the new ones are not drawn yet. */
	onCleared?: () => void;
	/** One batch of new tiles is drawn. */
	onBatch?: () => void;
}

const MS_PER_DAY = 86_400_000;
/** 1 January 1970 was a Thursday. */
const EPOCH_WEEKDAY = 4;

/**
 * The events in date order, one group per calendar week. A week is what
 * FullCalendar's day grids redraw as a whole, so a batch that ended mid-week
 * would have that week drawn twice.
 */
function groupByWeek(events: readonly FCPrismaEventInput[], firstDay: number): FCPrismaEventInput[][] {
	const weeks = new Map<number, FCPrismaEventInput[]>();
	for (const event of events) {
		const day = Math.floor(Date.parse(String(event.start).slice(0, 10)) / MS_PER_DAY);
		const week = Math.floor((day + EPOCH_WEEKDAY - firstDay) / 7);
		const group = weeks.get(week);
		if (group) group.push(event);
		else weeks.set(week, [event]);
	}
	return [...weeks].sort(([a], [b]) => a - b).map(([, group]) => group);
}

/**
 * Keeps a FullCalendar instance showing exactly the events it is given. Small
 * changes are drawn at once; a large load fills in by date while the window
 * stays responsive, and can be cancelled halfway. Changed tiles are swapped in
 * place, so a load never blanks what is already on screen. What is drawn is
 * recorded per batch, so the sync after a cancelled load continues from the truth.
 */
export class EventFeed {
	private readonly drawn = new Map<string, string>();
	private readonly progressSubject = new BehaviorSubject<RunProgress | null>(null);
	private controller: AbortController | null = null;

	/** How far the running load is; null when nothing is loading. */
	readonly progress$ = this.progressSubject.asObservable();

	constructor(
		private readonly calendar: Calendar,
		private readonly hooks: EventFeedHooks = {}
	) {}

	get isLoading(): boolean {
		return this.progressSubject.value !== null;
	}

	/** Opens a sync. Its signal also covers the caller's own work before {@link sync}. */
	begin(): AbortSignal {
		this.controller?.abort();
		this.controller = new AbortController();
		return this.controller.signal;
	}

	/** Stops the running sync, if any. The caller syncs again when it still needs the events. */
	cancel(): void {
		this.controller?.abort();
		this.controller = null;
	}

	/** Cancels, and makes the next sync redraw every tile, changed or not. */
	invalidate(): void {
		this.cancel();
		for (const id of this.drawn.keys()) this.drawn.set(id, OUTDATED);
	}

	/** Returns whether any tile was added, replaced or removed. */
	async sync(
		events: readonly FCPrismaEventInput[],
		signal: AbortSignal,
		{ onCleared, onBatch }: EventSyncHooks = {}
	): Promise<boolean> {
		if (signal.aborted) return false;

		this.reconcile();
		const { added, changed, removed } = diffEvents(this.drawn, [...events]);
		const incoming = [...changed, ...added];
		if (incoming.length === 0 && removed.length === 0) return false;

		if (incoming.length <= PROGRESSIVE_THRESHOLD) {
			this.calendar.batchRendering(() => {
				this.erase(removed);
				this.draw(incoming);
			});
			onCleared?.();
			onBatch?.();
			return true;
		}

		this.erase(removed);
		onCleared?.();
		const total = incoming.length;
		let done = 0;
		this.progressSubject.next({ done, total });
		try {
			await runProgressively(groupByWeek(incoming, this.calendar.getOption("firstDay") ?? 0), {
				signal,
				initialBatchSize: 1,
				...(this.hooks.isPaused ? { isPaused: this.hooks.isPaused } : {}),
				apply: (weeks) => {
					const batch = weeks.flat();
					this.draw(batch);
					done += batch.length;
					this.progressSubject.next({ done, total });
					onBatch?.();
				},
			});
		} finally {
			this.progressSubject.next(null);
		}
		return true;
	}

	/**
	 * FullCalendar adds and removes events of its own: when one is dragged between
	 * two calendars, and when a drop merges back the copy taken at drag start. Such a
	 * stray or second copy is redrawn or erased; a missing event is drawn again.
	 */
	private reconcile(): void {
		const present = eventIdsIn(this.calendar);
		const { stray, duplicated } = findRenderDrift(present, this.drawn);
		const presentIds = new Set(present);
		for (const id of [...this.drawn.keys()]) {
			if (!presentIds.has(id)) this.drawn.delete(id);
		}
		for (const id of [...stray, ...duplicated]) this.drawn.set(id, OUTDATED);
	}

	private erase(ids: readonly string[]): void {
		removeEventsInBulk(this.calendar, new Set(ids));
		for (const id of ids) this.drawn.delete(id);
	}

	private draw(events: readonly FCPrismaEventInput[]): void {
		const replaced = events.map((event) => event.id as string).filter((id) => this.drawn.has(id));
		this.calendar.batchRendering(() => {
			removeEventsInBulk(this.calendar, new Set(replaced));
			addEventsInBulk(this.calendar, events);
		});
		for (const event of events) this.drawn.set(event.id as string, eventFingerprint(event));
	}
}
