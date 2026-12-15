import { CodeBlockRepository, deepEqualJsonLike, type CodeBlockBinding } from "@real1ty/obsidian-plugins";
import type { App, EventRef } from "obsidian";
import { BehaviorSubject, distinctUntilChanged, map, type Observable } from "rxjs";

import { ACTIVE_SESSION_CODE_FENCE } from "../../constants";
import type { StopwatchSnapshot } from "../minimized-modal-manager";
import { buildSyncedSession, isActiveSnapshot, SyncedSessionSchema, type SyncedSession } from "./session-record";

/** How long a session record waits for the note it names to sync in before it is dropped. */
export const NOTE_ARRIVAL_TIMEOUT_MS = 2 * 60 * 1000;

/** What this device does when another device's session arrives or ends. */
export interface TimeTrackerSessionTarget {
	/** Returns `false` when the note/bundle is not in the vault yet so sync can retry once it lands. */
	adopt: (session: SyncedSession) => boolean;
	release: (calendarId: string, filePath: string) => void;
}

export interface TimeTrackerSyncOptions {
	app: App;
	deviceId: string;
	isEnabled: () => boolean;
	/** The Prisma.md that holds the calendar's session — the same file as its virtual events. */
	dataFilePath: (calendarId: string) => string;
	target: TimeTrackerSessionTarget;
	onLog?: (level: "info" | "debug", message: string, data?: Record<string, unknown>) => void;
	onError?: (message: string, error: unknown) => void;
}

interface DataFileSlot {
	repo: CodeBlockRepository<SyncedSession>;
	binding: CodeBlockBinding | null;
	calendarIds: string[];
	/** Serializes this file's writes so a quick start → break → stop lands in order. */
	chain: Promise<void>;
}

/**
 * Mirrors the one running time-tracker session into a `prisma-active-session`
 * block of each planning system's Prisma.md, so every device that syncs the
 * vault sees it, and follows that block when another device changes it.
 *
 * Writes happen only on a user gesture on this device (start, break, rename,
 * stop), so two devices never race an automatic write here — the last gesture
 * wins, which is what a person carrying the session from desktop to phone means.
 * See [[spec-sync-the-running-time-tracker-across-devices-with-session-notes-and-a-stop-time-reflection]].
 */
export class TimeTrackerSync {
	private readonly slots = new Map<string, DataFileSlot>();
	/** Last session this device wrote or applied, per calendar — echo filter, ownership, and which note an ending names. */
	private readonly known = new Map<string, SyncedSession>();
	/** Pending file-creation listeners when `Prisma.md` arrives before the event note it points at. */
	private readonly pendingNoteListeners = new Map<string, { ref: EventRef; timer: number }>();
	/** Bumped whenever `known` changes; `isOwner$` re-derives from it. */
	private readonly ownershipRevision = new BehaviorSubject(0);

	constructor(private readonly options: TimeTrackerSyncOptions) {}

	get deviceId(): string {
		return this.options.deviceId;
	}

	// ─── Lifecycle ────────────────────────────────────────────────

	/** Bind each calendar's Prisma.md, adopt what it holds, and follow its changes. */
	async start(calendarIds: readonly string[]): Promise<void> {
		this.destroy();
		this.known.clear();
		this.ownershipRevision.next(this.ownershipRevision.value + 1);
		if (!this.options.isEnabled()) {
			this.options.onLog?.("debug", "Time tracker sync disabled; not binding");
			return;
		}

		for (const calendarId of calendarIds) {
			const path = this.options.dataFilePath(calendarId);
			const slot = this.slots.get(path) ?? this.createSlot(path);
			slot.calendarIds.push(calendarId);
		}
		for (const [path, slot] of this.slots) {
			try {
				slot.binding = await slot.repo.bind(this.options.app, path, { onChange: () => this.applyFromDisk(slot) });
			} catch (error) {
				this.options.onError?.("Time tracker session bind failed", error);
			}
		}
		this.options.onLog?.("info", "Time tracker sync started", {
			deviceId: this.options.deviceId,
			slots: this.slots.size,
		});
	}

	destroy(): void {
		for (const slot of this.slots.values()) slot.binding?.unsubscribe();
		this.slots.clear();
		for (const calendarId of [...this.pendingNoteListeners.keys()]) this.clearPendingNoteListener(calendarId);
	}

	// ─── Queries ──────────────────────────────────────────────────

	/**
	 * Whether this device runs the periodic end-time write for the calendar's
	 * session. One device writes; the others would only produce sync conflicts.
	 */
	isOwner(calendarId: string): boolean {
		if (!this.options.isEnabled()) return true;
		const session = this.known.get(calendarId);
		return !session || session.ownerDeviceId === this.options.deviceId;
	}

	/** `isOwner` as a stream, so the UI can offer "Take over" the moment another device owns the session. */
	isOwner$(calendarId: string): Observable<boolean> {
		return this.ownershipRevision.pipe(
			map(() => this.isOwner(calendarId)),
			distinctUntilChanged()
		);
	}

	// ─── Local gestures ───────────────────────────────────────────

	publish(calendarId: string, filePath: string, stopwatch: StopwatchSnapshot): Promise<void> {
		const slot = this.slotFor(calendarId);
		if (!slot || !isActiveSnapshot(stopwatch)) return Promise.resolve();
		this.clearPendingNoteListener(calendarId);
		const session = buildSyncedSession(calendarId, filePath, stopwatch, this.options.deviceId);
		this.setKnown(calendarId, session);
		return this.enqueue(slot, async () => {
			const existing = slot.repo.get(calendarId)?.data;
			if (existing && deepEqualJsonLike(existing, session)) return;
			await this.ensureBound(slot);
			if (slot.repo.get(calendarId)) await slot.repo.update(calendarId, session);
			else await slot.repo.create(session);
			this.options.onLog?.("info", "Published synced session", { calendarId, state: stopwatch.state });
		});
	}

	/**
	 * End the calendar's session. With a `filePath`, only a record naming that
	 * note is removed — another device may already have replaced it with a
	 * session of its own.
	 */
	end(calendarId: string, filePath?: string): Promise<void> {
		const slot = this.slotFor(calendarId);
		if (!slot) return Promise.resolve();
		this.clearPendingNoteListener(calendarId);
		// Starting a session over a running one calls `publish` before this queued
		// task runs. Forgetting whatever is known by then would drop the new session,
		// and this device would keep tracking it after another one ends it.
		const ending = this.known.get(calendarId);
		return this.enqueue(slot, async () => {
			const existing = slot.repo.get(calendarId)?.data;
			if (!existing) {
				this.options.onLog?.("debug", "End skipped; no synced session on disk", { calendarId });
				return;
			}
			if (filePath !== undefined && existing.filePath !== filePath) {
				this.options.onLog?.("debug", "End skipped; synced session belongs to another note", { calendarId });
				return;
			}
			if (this.known.get(calendarId) === ending) this.forget(calendarId);
			await slot.repo.delete(calendarId);
			this.options.onLog?.("info", "Ended synced session", { calendarId });
		});
	}

	// ─── Following the block ──────────────────────────────────────

	private applyFromDisk(slot: DataFileSlot): void {
		for (const calendarId of slot.calendarIds) {
			const session = slot.repo.get(calendarId)?.data ?? null;
			const previous = this.known.get(calendarId);

			if (!session) {
				this.clearPendingNoteListener(calendarId);
				if (!previous) continue;
				this.forget(calendarId);
				this.options.onLog?.("info", "Released synced session (removed on disk)", { calendarId });
				this.options.target.release(calendarId, previous.filePath);
				continue;
			}
			if (previous && deepEqualJsonLike(previous, session)) continue;

			if (previous && previous.filePath !== session.filePath) {
				this.options.target.release(calendarId, previous.filePath);
			}
			if (isActiveSnapshot(session.stopwatch)) {
				if (!this.options.target.adopt(session)) {
					this.options.onLog?.("debug", "Deferred synced session adoption until note lands", { calendarId });
					this.waitForNoteCreation(calendarId, session.filePath, slot);
					continue;
				}
				this.clearPendingNoteListener(calendarId);
				this.setKnown(calendarId, session);
				this.options.onLog?.("info", "Adopted synced session", {
					calendarId,
					ownerDeviceId: session.ownerDeviceId,
					state: session.stopwatch.state,
				});
			} else {
				this.clearPendingNoteListener(calendarId);
				this.setKnown(calendarId, session);
				this.options.onLog?.("info", "Released synced session (inactive snapshot)", { calendarId });
				this.options.target.release(calendarId, session.filePath);
			}
		}
	}

	/**
	 * Sync tools deliver files in no particular order, so the note usually lands
	 * seconds after Prisma.md. Past the timeout the record names a note this vault
	 * will not get, and the session is left alone until the block changes again.
	 */
	private waitForNoteCreation(calendarId: string, filePath: string, slot: DataFileSlot): void {
		this.clearPendingNoteListener(calendarId);
		const ref = this.options.app.vault.on("create", (created) => {
			if (created.path !== filePath) return;
			this.clearPendingNoteListener(calendarId);
			this.applyFromDisk(slot);
		});
		const timer = window.setTimeout(() => {
			this.clearPendingNoteListener(calendarId);
			this.options.onLog?.("info", "Dropped synced session; its note never arrived", { calendarId });
		}, NOTE_ARRIVAL_TIMEOUT_MS);
		this.pendingNoteListeners.set(calendarId, { ref, timer });
	}

	private clearPendingNoteListener(calendarId: string): void {
		const pending = this.pendingNoteListeners.get(calendarId);
		if (!pending) return;
		this.options.app.vault.offref(pending.ref);
		window.clearTimeout(pending.timer);
		this.pendingNoteListeners.delete(calendarId);
	}

	private setKnown(calendarId: string, session: SyncedSession): void {
		this.known.set(calendarId, session);
		this.ownershipRevision.next(this.ownershipRevision.value + 1);
	}

	private forget(calendarId: string): void {
		if (!this.known.delete(calendarId)) return;
		this.ownershipRevision.next(this.ownershipRevision.value + 1);
	}

	// ─── Plumbing ─────────────────────────────────────────────────

	private createSlot(path: string): DataFileSlot {
		const slot: DataFileSlot = {
			repo: new CodeBlockRepository<SyncedSession>({
				codeFence: ACTIVE_SESSION_CODE_FENCE,
				itemSchema: SyncedSessionSchema,
				idField: "calendarId",
			}),
			binding: null,
			calendarIds: [],
			chain: Promise.resolve(),
		};
		this.slots.set(path, slot);
		return slot;
	}

	private slotFor(calendarId: string): DataFileSlot | null {
		if (!this.options.isEnabled()) return null;
		return this.slots.get(this.options.dataFilePath(calendarId)) ?? null;
	}

	/** A Prisma.md that did not exist at start (a brand-new planning folder) is created on the first write. */
	private async ensureBound(slot: DataFileSlot): Promise<void> {
		const path = [...this.slots].find(([, s]) => s === slot)?.[0];
		if (!path || this.options.app.vault.getFileByPath(path)) return;
		slot.binding?.unsubscribe();
		slot.binding = await slot.repo.bind(this.options.app, path, {
			createIfMissing: true,
			onChange: () => this.applyFromDisk(slot),
		});
	}

	private enqueue(slot: DataFileSlot, task: () => Promise<void>): Promise<void> {
		const next = slot.chain.then(task).catch((error: unknown) => {
			this.options.onError?.("Time tracker session sync failed", error);
		});
		slot.chain = next;
		return next;
	}
}
