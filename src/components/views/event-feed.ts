import type { Calendar } from "@fullcalendar/core";
import { runProgressively, type RunProgress } from "@real1ty/obsidian-plugins";
import { BehaviorSubject } from "rxjs";

import type { FCPrismaEventInput } from "../../types/calendar";
import { diffEvents, eventFingerprint } from "../../utils/events/diff";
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

function byStart(a: FCPrismaEventInput, b: FCPrismaEventInput): number {
	return String(a.start ?? "").localeCompare(String(b.start ?? ""));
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
		try {
			await runProgressively(incoming.sort(byStart), {
				signal,
				...(this.hooks.isPaused ? { isPaused: this.hooks.isPaused } : {}),
				onProgress: (progress) => this.progressSubject.next(progress),
				apply: (batch) => {
					this.draw(batch);
					onBatch?.();
				},
			});
		} finally {
			this.progressSubject.next(null);
		}
		return true;
	}

	/**
	 * FullCalendar adds and removes events of its own when one is dragged between
	 * two calendars. Such a stray is redrawn or erased; a missing event is drawn again.
	 */
	private reconcile(): void {
		const present = eventIdsIn(this.calendar);
		for (const id of [...this.drawn.keys()]) {
			if (!present.has(id)) this.drawn.delete(id);
		}
		for (const id of present) {
			if (!this.drawn.has(id)) this.drawn.set(id, OUTDATED);
		}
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
