import type { App } from "obsidian";
import { BehaviorSubject, distinctUntilChanged, filter, firstValueFrom, type Observable } from "rxjs";

import { isLiveSyncEnabled, readLiveSyncState } from "./livesync-state";

export const SYNC_GATE_TIMINGS = {
	pollMs: 1_000,
	/** How long the tool must stay settled: files still land in bursts. */
	quietMs: 3_000,
	/** A tool that cannot be read is waited on this long, from the measured 85–155 s LiveSync backlog. */
	unknownFallbackMs: 3 * 60 * 1_000,
	/** Polls further apart than this mean the device slept. */
	sleepGapMs: 30_000,
	/** After a sleep the tool reports its old state until it notices the dead connection. */
	wakeQuietMs: 60_000,
} as const;

/**
 * Whether the vault on this device is caught up with the others, as far as the
 * installed sync tool can tell. Automatic writes wait for it: a decision taken
 * on a stale note edits something another device has since changed, renamed or
 * deleted, and the sync tool can only report that as a conflict. A user's own
 * edit never waits.
 *
 * It delays a decision, it does not replace determinism — see
 * [[decision-automatic-writes-wait-for-the-sync-tool-and-a-shared-session-changes-only-on-a-user-gesture]].
 */
export interface SyncGate {
	readonly isOpen: boolean;
	/** Emits the current value, then every change: it closes again while the tool catches up after a reconnect. */
	readonly open$: Observable<boolean>;
	whenOpen(): Promise<void>;
	destroy(): void;
}

/** For vaults with no sync tool Prisma can read, and the default everywhere a gate is injected. */
export const OPEN_SYNC_GATE: SyncGate = {
	isOpen: true,
	open$: new BehaviorSubject(true).asObservable(),
	whenOpen: () => Promise.resolve(),
	destroy: () => {},
};

/** The gate for the sync tool installed in this vault; always open when there is none it can read. */
export function createSyncGate(app: App): SyncGate {
	return isLiveSyncEnabled(app) ? new LiveSyncGate(app) : OPEN_SYNC_GATE;
}

class LiveSyncGate implements SyncGate {
	private readonly openSubject = new BehaviorSubject(false);
	readonly open$ = this.openSubject.pipe(distinctUntilChanged());

	private readonly timer: number;
	private lastPollAt = Date.now();
	private settledSince: number | null = null;
	private unknownSince: number | null = null;
	private requiredQuietMs: number = SYNC_GATE_TIMINGS.quietMs;

	constructor(private readonly app: App) {
		this.timer = window.setInterval(() => this.poll(), SYNC_GATE_TIMINGS.pollMs);
	}

	get isOpen(): boolean {
		return this.openSubject.value;
	}

	async whenOpen(): Promise<void> {
		await firstValueFrom(this.open$.pipe(filter(Boolean)), { defaultValue: false });
	}

	destroy(): void {
		window.clearInterval(this.timer);
		this.openSubject.complete();
	}

	private poll(): void {
		const now = Date.now();
		if (now - this.lastPollAt > SYNC_GATE_TIMINGS.sleepGapMs) {
			this.settledSince = null;
			this.unknownSince = null;
			this.requiredQuietMs = SYNC_GATE_TIMINGS.wakeQuietMs;
		}
		this.lastPollAt = now;
		this.openSubject.next(this.isCaughtUp(now));
	}

	private isCaughtUp(now: number): boolean {
		const state = readLiveSyncState(this.app);
		this.settledSince = state === "settled" ? (this.settledSince ?? now) : null;
		this.unknownSince = state === "unknown" ? (this.unknownSince ?? now) : null;

		if (this.unknownSince !== null) return now - this.unknownSince >= SYNC_GATE_TIMINGS.unknownFallbackMs;
		if (this.settledSince === null) {
			// It noticed and is catching up, so its next "settled" can be trusted.
			this.requiredQuietMs = SYNC_GATE_TIMINGS.quietMs;
			return false;
		}
		return now - this.settledSince >= this.requiredQuietMs;
	}
}
