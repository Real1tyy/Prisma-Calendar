import {
	ensureISOSuffix,
	formatMsToHHMMSS,
	formatMsToMMSS,
	parseAsLocalDate,
	toLocalISOString,
} from "@real1ty/obsidian-plugins";
import { Notice, TFile, type App } from "obsidian";
import {
	BehaviorSubject,
	combineLatest,
	distinctUntilChanged,
	of,
	switchMap,
	type Observable,
	type Subscription,
} from "rxjs";

import type { EventFormState } from "../components/modals/event/event-form-state";
import { buildEventSaveData } from "../react/event-form/build-event-save-data";
import type { EventFormValues } from "../react/event-form/event-form";
import { openCategoryAssignModal } from "../react/modals";
import { openActiveSessionModal } from "../react/modals/event/active-session-modal";
import { openEventCreateModal, type EventModalData } from "../react/modals/event/event-create-modal";
import { deriveEditFormState, openEventEditModal } from "../react/modals/event/event-edit-modal";
import type { Frontmatter } from "../types";
import type { UpdateEventData } from "../types/event-boundaries";
import type { EventPreset, SingleCalendarConfig } from "../types/settings";
import { getEventName } from "../utils/events/naming";
import { formatDateTimeForInput } from "../utils/format";
import { getCategoriesFromFilePath } from "../utils/obsidian";
import { findBundleById } from "./api/bundle-resolver";
import type { CalendarBundle } from "./calendar-bundle";
import { assignCategories } from "./commands/frontmatter-update-command";
import type { EventSourceEvent } from "./event-source-view";
import type { SyncedSession } from "./time-tracker-session/session-record";
import type { TimeTrackerSync } from "./time-tracker-session/time-tracker-sync";

/**
 * Base form data shared between presets and modal state.
 * Excludes date/time values which are only needed for modal restoration.
 */
export type PresetFormData = Omit<EventPreset, "id" | "name" | "createdAt" | "updatedAt">;

/**
 * Full form data extracted from modals for restoration.
 * Extends PresetFormData with date/time values for restoring modal state.
 */
export interface FormData extends PresetFormData {
	date?: string | undefined;
	startDate?: string | undefined;
	endDate?: string | undefined;
}

export type StopwatchState = "idle" | "running" | "paused" | "stopped";

/** A time-tracking session's clock. Elapsed and break time derive from these timestamps. */
export interface StopwatchSnapshot {
	state: StopwatchState;
	startTime: number | null;
	breakStartTime: number | null;
	sessionStartTime: number | null;
	totalBreakMs: number;
}

/**
 * State captured from a minimized event modal.
 * Extends FormData with stopwatch and modal metadata.
 */
export interface MinimizedModalState extends FormData {
	formState: EventFormState;
	contentDirty?: boolean | undefined;
	contentChangedOnDisk?: boolean | undefined;

	stopwatch: StopwatchSnapshot;

	modalType: "create" | "edit";
	filePath: string | null;
	originalFrontmatter: Frontmatter;

	calendarId: string;
}

/**
 * Singleton manager for tracking minimized event modals.
 * Stores the form state and continues tracking stopwatch time
 * while the modal is closed.
 *
 * Automatically updates the saved state when the underlying event file
 * is modified, but only if the stopwatch is actively running.
 */
export const END_TIME_SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

/** Whether a `state$` emission is a live time-tracking session (running or on a break). */
export function isActiveSessionState<T extends Pick<MinimizedModalState, "stopwatch">>(state: T | null): state is T {
	const s = state?.stopwatch.state;
	return s === "running" || s === "paused";
}

class MinimizedModalManagerClass {
	/** The running or paused time-tracking session (drives `state$`). */
	private savedState: MinimizedModalState | null = null;
	/**
	 * A minimized Create/Edit Event draft. Its own slot, so minimizing a draft
	 * never ends a session and a session never hides a draft.
	 */
	private draftState: MinimizedModalState | null = null;
	private readonly stateSubject = new BehaviorSubject<MinimizedModalState | null>(null);
	private intervalId: number | null = null;
	private indexerSubscription: Subscription | null = null;
	private app: App | null = null;
	private bundle: CalendarBundle | null = null;
	private readonly sessionSyncSubject = new BehaviorSubject<TimeTrackerSync | null>(null);

	// ─── State Management ─────────────────────────────────────────

	get state$(): Observable<MinimizedModalState | null> {
		return this.stateSubject.asObservable();
	}

	private emitState(): void {
		this.stateSubject.next(this.savedState);
	}

	/** Mirror session gestures into the cross-device session file; `null` detaches. */
	setSessionSync(sync: TimeTrackerSync | null): void {
		this.sessionSyncSubject.next(sync);
	}

	private get sessionSync(): TimeTrackerSync | null {
		return this.sessionSyncSubject.value;
	}

	/** Share the session with the other devices — a gesture on this one. */
	publishCurrent(): void {
		const state = this.savedState;
		if (!state?.filePath || !this.sessionSync || !isActiveSessionState(state)) return;
		void this.sessionSync.publish(state.calendarId, state.filePath, state.stopwatch);
	}

	/**
	 * Whether this device advances the running session's End Date. `false` only
	 * while sync is on and another device made the last session gesture.
	 */
	get sessionOwnership$(): Observable<boolean> {
		return combineLatest([this.stateSubject, this.sessionSyncSubject]).pipe(
			switchMap(([state, sync]) =>
				sync && state && isActiveSessionState(state) ? sync.isOwner$(state.calendarId) : of(true)
			),
			distinctUntilChanged()
		);
	}

	/**
	 * Make this device the session's owner — for a session continued here while
	 * the device that last touched it is off, so nobody else advances End Date.
	 * Returns `false` when this device holds no running session for `calendarId`.
	 */
	takeOwnership(calendarId: string): boolean {
		const state = this.savedState;
		if (!state || state.calendarId !== calendarId || !isActiveSessionState(state)) return false;
		this.publishCurrent();
		return true;
	}

	/**
	 * Store a state in its slot: a live stopwatch is the session (periodic End
	 * sync, indexer follow, `state$`); anything else is a minimized draft. A
	 * session with a note is published to the other devices.
	 */
	saveState(state: MinimizedModalState, bundle: CalendarBundle): void {
		if (!isActiveSessionState(state)) {
			this.draftState = state;
			return;
		}
		this.applySession(state, bundle);
		this.publishCurrent();
	}

	/** Install a session without publishing it — adoption must not write back. */
	private applySession(state: MinimizedModalState, bundle: CalendarBundle): void {
		// Replace without emitting an intermediate null.
		this.stopInternalTracking();
		this.unsubscribeFromFileChanges();

		this.savedState = state;
		this.app = bundle.plugin.app;
		this.bundle = bundle;

		// If stopwatch was running or paused, periodically persist end time to file
		if (state.stopwatch.state === "running" || state.stopwatch.state === "paused") {
			this.startInternalTracking();
		}

		// Subscribe to indexer events to update the minimized modal when the file changes
		// Only update if stopwatch is running (not idle/stopped)
		if (state.stopwatch.state === "running" || state.stopwatch.state === "paused") {
			this.subscribeToFileChanges(bundle);
		}

		this.emitState();
	}

	/** Drop both the session and any draft (a full reset). */
	clear(): void {
		this.clearDraft();
		this.clearSession();
	}

	clearDraft(): void {
		this.draftState = null;
	}

	/** End-of-session cleanup: stops tracking and emits on `state$`. A draft is untouched. */
	clearSession(): void {
		this.stopInternalTracking();
		this.unsubscribeFromFileChanges();
		const hadState = this.savedState !== null;
		this.savedState = null;
		this.app = null;
		this.bundle = null;
		if (hadState || this.stateSubject.value !== null) {
			this.emitState();
		}
	}

	hasDraft(): boolean {
		return this.draftState !== null;
	}

	getDraft(): MinimizedModalState | null {
		return this.draftState;
	}

	/**
	 * Check if there is an active (running or paused) stopwatch session.
	 */
	isSessionActive(): boolean {
		return isActiveSessionState(this.savedState);
	}

	/**
	 * Return the filePath of the currently tracked event, or null if no session is active.
	 */
	getActiveFilePath(): string | null {
		return this.isSessionActive() ? (this.savedState?.filePath ?? null) : null;
	}

	/**
	 * Check whether the given filePath is currently being tracked by an active stopwatch session.
	 */
	isTrackingFile(filePath: string | null | undefined): boolean {
		if (!filePath) return false;
		return this.isSessionActive() && this.savedState?.filePath === filePath;
	}

	/**
	 * Get the saved state, including updated stopwatch times.
	 */
	getState(): MinimizedModalState | null {
		return this.savedState;
	}

	/**
	 * Merge a partial update into the saved state so call sites name only what
	 * changes instead of respreading the whole object. No-op when nothing is
	 * saved; the updater form receives the current state for derived edits.
	 */
	private patchState(
		patch: Partial<MinimizedModalState> | ((prev: MinimizedModalState) => Partial<MinimizedModalState>)
	): void {
		if (!this.savedState) return;
		const next = typeof patch === "function" ? patch(this.savedState) : patch;
		this.savedState = { ...this.savedState, ...next };
		this.emitState();
	}

	/**
	 * Update the live stopwatch snapshot of an active session (e.g. when the user
	 * toggles break / continue inside the Active Session Modal). Also updates
	 * accumulated breakMinutes in formState and persists to frontmatter if a
	 * file exists.
	 */
	updateStopwatchSnapshot(snapshot: StopwatchSnapshot): void {
		if (!this.savedState) return;
		const prevBreakMs = this.savedState.stopwatch.totalBreakMs;
		const deltaMs = snapshot.totalBreakMs - prevBreakMs;
		const breakMinutes =
			deltaMs > 0
				? mergeBreakMinutes(this.savedState.formState.breakMinutes, deltaMs)
				: this.savedState.formState.breakMinutes;

		this.patchState((prev) => ({
			stopwatch: snapshot,
			formState: {
				...prev.formState,
				breakMinutes,
			},
		}));
		this.publishCurrent();

		if (deltaMs > 0 && this.savedState.filePath && this.bundle) {
			const settings = this.bundle.settingsStore.currentSettings;
			const numericBreak = Number.parseFloat(breakMinutes);
			if (Number.isFinite(numericBreak) && numericBreak > 0 && settings.breakProp) {
				void this.bundle.fileRepository.automaticWriteFrontmatter(this.savedState.filePath, (fm: Frontmatter) => {
					fm[settings.breakProp] = numericBreak;
				});
			}
		}
	}

	/**
	 * Toggle pause/resume on the active session without mounting a modal.
	 */
	togglePauseSession(): void {
		if (!this.savedState) return;
		const current = this.savedState.stopwatch;
		if (current.state === "running") {
			this.updateStopwatchSnapshot({
				...current,
				state: "paused",
				breakStartTime: Date.now(),
			});
		} else if (current.state === "paused") {
			const additionalMs = current.breakStartTime ? Date.now() - current.breakStartTime : 0;
			this.updateStopwatchSnapshot({
				...current,
				state: "running",
				totalBreakMs: current.totalBreakMs + additionalMs,
				breakStartTime: null,
				sessionStartTime: Date.now(),
			});
		}
	}

	/**
	 * Patch the tracked session's title and/or note content in memory.
	 */
	updateSessionDetails(patch: { title?: string; content?: string; contentDirty?: boolean; filePath?: string }): void {
		if (!this.savedState) return;
		const previousPath = this.savedState.filePath;
		this.patchState((prev) => ({
			...(patch.title !== undefined ? { title: patch.title } : {}),
			...(patch.filePath !== undefined ? { filePath: patch.filePath } : {}),
			...(patch.contentDirty !== undefined ? { contentDirty: patch.contentDirty } : {}),
			formState: {
				...prev.formState,
				...(patch.title !== undefined ? { title: patch.title } : {}),
				...(patch.content !== undefined ? { content: patch.content } : {}),
			},
		}));
		// A save that renamed the note moves the shared session with it.
		if (patch.filePath !== undefined && patch.filePath !== previousPath) this.publishCurrent();
	}

	/**
	 * Rebind a pending "create" state to "edit" once the underlying file has
	 * been persisted. Called after `bundle.createEvent` resolves with a path,
	 * so that a subsequent `restoreModal` opens the edit modal targeting the
	 * just-created file instead of opening a fresh create modal and duplicating
	 * the event.
	 *
	 * No-op when no state is saved, when the state is already an edit, or when
	 * a `create` state already has a `filePath` (defensive — shouldn't happen,
	 * but means "someone else already linked it").
	 *
	 * When the note was created from the full Create Event form, pass its
	 * `formState`: the session adopts that title and those fields. The file
	 * watcher cannot be relied on for it — the note's index event can land
	 * before this rebind, while the session still has no path to match — and a
	 * session left with an empty title renames the note to the fallback name on
	 * its next save.
	 */
	upgradeCreateToEdit(
		filePath: string,
		saved: { frontmatter?: Frontmatter | undefined; formState?: EventFormState | undefined } = {}
	): void {
		if (!this.savedState) return;
		if (this.savedState.modalType !== "create" || this.savedState.filePath !== null) return;
		const { frontmatter, formState } = saved;
		this.patchState((prev) => ({
			modalType: "edit",
			filePath,
			...(frontmatter ? { originalFrontmatter: { ...frontmatter } } : {}),
			...(formState ? { title: formState.title, formState: { ...prev.formState, ...formState } } : {}),
		}));
		// The session only becomes shareable once it has a note to point at.
		this.publishCurrent();
	}

	// ─── Cross-Device Sessions ────────────────────────────────────

	/**
	 * Take over a session another device published (or this device published
	 * before a reload) without writing anything back: the Active Session modal,
	 * stop-and-save and assign-categories then work as if it had started here.
	 * Returns `false` when the target bundle or note is not available yet.
	 */
	adoptSyncedSession(app: App, calendarBundles: CalendarBundle[], session: SyncedSession): boolean {
		const bundle = findBundleById(calendarBundles, session.calendarId);
		if (!bundle) return false;

		const current = this.savedState;
		if (current && current.calendarId === session.calendarId && current.filePath === session.filePath) {
			this.applySession({ ...current, stopwatch: { ...session.stopwatch } }, bundle);
			return true;
		}

		const file = app.vault.getFileByPath(session.filePath);
		if (!file) return false;

		// A shared session was already saved by the other device's start, so the
		// local copy is dropped, never saved: a device that wakes up hours later
		// would otherwise stamp its stale End to now and conflict with that save.
		// A session with no note was never shared, and saving it is the only way
		// its tracked time survives.
		if (current?.filePath) this.clearSession();
		else if (current) this.stopAndSaveCurrentEvent(app, calendarBundles);

		const settings = bundle.settingsStore.currentSettings;
		const frontmatter: Frontmatter = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
		const title = getEventName(settings.titleProp, frontmatter, file.path, settings.calendarTitleProp) ?? file.basename;
		const start = new Date(session.stopwatch.startTime ?? Date.now());
		const now = new Date();
		const derived = deriveEditFormState(app, bundle, {
			title,
			start: toLocalISOString(start),
			end: toLocalISOString(now),
			allDay: false,
			extendedProps: { filePath: file.path },
		});
		const formState: EventFormState = {
			...derived.initialState,
			allDay: false,
			startDate: formatDateTimeForInput(start),
			endDate: formatDateTimeForInput(now),
			startDay: "",
		};

		this.applySession(
			{
				formState,
				stopwatch: { ...session.stopwatch },
				modalType: "edit",
				filePath: file.path,
				originalFrontmatter: derived.originalFrontmatter,
				calendarId: bundle.calendarId,
				title: formState.title,
				allDay: false,
				categories: formState.categories.join(", "),
				location: formState.location,
				participants: formState.participants.join(", "),
				startDate: toLocalISOString(start),
				endDate: toLocalISOString(now),
			},
			bundle
		);
		return true;
	}

	/**
	 * Another device ended the session this device was following. Its note is
	 * already saved there, so the local copy is dropped — saving it here would
	 * overwrite that save with stale times.
	 */
	releaseSyncedSession(calendarId: string, filePath: string): void {
		const state = this.savedState;
		if (!state || state.calendarId !== calendarId || state.filePath !== filePath) return;
		this.clearSession();
		new Notice("Time tracker stopped on another device");
	}

	// ─── Internal Time Tracking ───────────────────────────────────

	/**
	 * Start internal tracking interval that periodically persists the
	 * current end time to the event file while the stopwatch is running.
	 */
	private startInternalTracking(): void {
		this.stopInternalTracking();
		this.intervalId = window.setInterval(() => void this.persistEndTime(), END_TIME_SYNC_INTERVAL_MS);
	}

	/**
	 * Write the current time as the event's end time to the file frontmatter.
	 */
	private async persistEndTime(): Promise<void> {
		if (!this.savedState?.filePath || !this.app || !this.bundle) return;
		if (this.savedState.stopwatch.state !== "running") return;
		// A synced session is followed on several devices; only the one that made
		// the last gesture stamps End, or every device would conflict on the note.
		if (this.sessionSync && !this.sessionSync.isOwner(this.savedState.calendarId)) return;

		const settings = this.bundle.settingsStore.currentSettings;

		// Inherently non-convergent: the value *is* the write moment on this device.
		// A running stopwatch is one device's activity; the queue keeps it gated,
		// serialized and off read-only devices. See the stopwatch spec for the
		// cross-device design.
		const now = new Date();
		const nowIso = ensureISOSuffix(toLocalISOString(now));
		await this.bundle.fileRepository.automaticWriteFrontmatter(this.savedState.filePath, (fm: Frontmatter) => {
			fm[settings.endDateProp] = nowIso;
		});

		// Mirror the write into the snapshot: restore reads formState.endDate, not the
		// top-level endDate the indexer refreshes, so update both. patchState
		// no-ops if a clear() landed during the await.
		this.patchState((prev) => ({
			endDate: nowIso,
			formState: { ...prev.formState, endDate: formatDateTimeForInput(now) },
		}));
	}

	private stopInternalTracking(): void {
		if (this.intervalId !== null) {
			window.clearInterval(this.intervalId);
			this.intervalId = null;
		}
	}

	// ─── File Change Subscription ─────────────────────────────────

	private subscribeToFileChanges(bundle: CalendarBundle): void {
		this.unsubscribeFromFileChanges();

		// Every note, not just dated ones: the session belongs to the note, so a
		// note whose Start Date was cleared keeps it and its later deletion still
		// clears it. `allEvents` forwards only real deletions as removals.
		this.indexerSubscription = bundle.fileRepository.allEvents.sources$.subscribe((event: EventSourceEvent) => {
			if (!this.savedState || !this.savedState.filePath) {
				return;
			}

			// Only update if the event matches our minimized modal's file
			const oldPath = event.type === "source-changed" ? event.oldPath : undefined;
			const isOurFile = event.filePath === this.savedState.filePath || oldPath === this.savedState.filePath;
			if (!isOurFile) {
				return;
			}

			// Only update if stopwatch is running/paused (not idle/stopped)
			// This ensures we don't override preset saves
			const isStopwatchActive =
				this.savedState.stopwatch.state === "running" || this.savedState.stopwatch.state === "paused";
			if (!isStopwatchActive) {
				return;
			}

			if (event.type === "source-removed") {
				if (!event.isRename) {
					const { calendarId, filePath } = this.savedState;
					this.clearSession();
					void this.sessionSync?.end(calendarId, filePath);
					new Notice("Minimized event was deleted");
				}
				return;
			}

			// A dateless note has no times to restore; refreshing the snapshot from it
			// would blank the form a restore reads while the note is mid-edit.
			if (event.source.isUntracked) return;

			const settings = bundle.settingsStore.currentSettings;
			const frontmatter = event.source.frontmatter;
			const metadata = event.source.metadata;

			// Refresh form data from the file; stopwatch state stays intact.
			const resolvedTitle = getEventName(settings.titleProp, frontmatter, event.filePath, settings.calendarTitleProp);
			this.patchState((prev) => {
				// The session's name field holds whatever was typed but not saved. A
				// write that leaves the note's name as it was (the periodic End Date
				// sync, a category change) keeps that draft; a name given elsewhere wins.
				const previousTitle = prev.filePath
					? getEventName(settings.titleProp, prev.originalFrontmatter, prev.filePath, settings.calendarTitleProp)
					: "";
				const renamedOnDisk = resolvedTitle !== previousTitle;
				const draftTitle =
					resolvedTitle && (renamedOnDisk || !prev.formState.title) ? resolvedTitle : prev.formState.title;
				return {
					filePath: event.filePath,
					originalFrontmatter: frontmatter,
					title: draftTitle || resolvedTitle,
					categories: metadata.categories?.join(", "),
					location: metadata.location,
					participants: metadata.participants?.join(", "),
					date: frontmatter[settings.startDayProp] as string | undefined,
					startDate: frontmatter[settings.startDateProp] as string | undefined,
					endDate: frontmatter[settings.endDateProp] as string | undefined,
					allDay: event.source.isAllDay,
					formState: {
						...prev.formState,
						title: draftTitle,
						categories: metadata.categories ?? prev.formState.categories,
						location: metadata.location ?? prev.formState.location,
						participants: metadata.participants ?? prev.formState.participants,
					},
				};
			});

			// Point the shared session at the renamed note. Only the owner rewrites
			// it: every device sees the rename, and one write is enough.
			const renamed = oldPath !== undefined && oldPath !== event.filePath;
			if (renamed && this.sessionSync?.isOwner(this.savedState.calendarId)) this.publishCurrent();
		});
	}

	private unsubscribeFromFileChanges(): void {
		if (this.indexerSubscription) {
			this.indexerSubscription.unsubscribe();
			this.indexerSubscription = null;
		}
	}

	// ─── Modal Operations ─────────────────────────────────────────

	/**
	 * Stop any running stopwatch session, then immediately start a new one
	 * for the given event and stash it as a minimized modal — no modal mount.
	 *
	 * Mirrors the old imperative `setStartStopwatchAndMinimize` flow:
	 *  - converts all-day → timed
	 *  - writes start/end to frontmatter so the file shows the new session
	 *  - leaves the stopwatch running until the user stops & saves
	 */
	startStopwatchSession(app: App, bundle: CalendarBundle, eventData: EventModalData): void {
		const now = new Date();
		this.beginSession(app, bundle, eventData, now, new Date(now.getTime() + 5 * 60 * 1000));
		new Notice("Time tracker started");
	}

	/**
	 * Resume tracking an event from its existing Start Date instead of resetting
	 * it to now — the elapsed time counts from the original start, and End moves
	 * to now only if it is already in the past. Existing break minutes carry over
	 * and new breaks add to them. An all-day event, one with no start, or one that
	 * starts in the future has nothing to continue from, so it starts fresh.
	 */
	continueStopwatchSession(app: App, bundle: CalendarBundle, eventData: EventModalData): void {
		const now = new Date();
		const start = toDate(eventData.start);
		if (eventData.allDay || !start || start.getTime() > now.getTime()) {
			this.startStopwatchSession(app, bundle, eventData);
			return;
		}
		const existingEnd = toDate(eventData.end ?? null);
		const end = existingEnd && existingEnd.getTime() > now.getTime() ? existingEnd : now;
		this.beginSession(app, bundle, eventData, start, end);
		new Notice("Time tracker continued");
	}

	private beginSession(app: App, bundle: CalendarBundle, eventData: EventModalData, start: Date, end: Date): void {
		this.stopAndSaveCurrentEvent(app, bundle.plugin.calendarBundles);

		const settings = bundle.settingsStore.currentSettings;
		const filePath = eventData.extendedProps?.filePath ?? null;

		const derived = deriveEditFormState(app, bundle, eventData);
		const now = new Date();
		const startIso = toLocalISOString(start);
		const endIso = toLocalISOString(end);

		const formState: EventFormState = {
			...derived.initialState,
			allDay: false,
			startDate: formatDateTimeForInput(start),
			endDate: formatDateTimeForInput(end),
			startDay: "",
		};

		const stopwatch: StopwatchSnapshot = {
			state: "running",
			startTime: start.getTime(),
			sessionStartTime: now.getTime(),
			breakStartTime: null,
			totalBreakMs: 0,
		};

		const state: MinimizedModalState = {
			formState,
			stopwatch,
			modalType: "edit",
			filePath,
			originalFrontmatter: derived.originalFrontmatter,
			calendarId: bundle.calendarId,
			title: formState.title,
			allDay: false,
			categories: formState.categories.join(", "),
			location: formState.location,
			participants: formState.participants.join(", "),
			startDate: startIso,
			endDate: endIso,
		};

		this.saveState(state, bundle);

		if (filePath) {
			void this.writeStopwatchStart(app, filePath, settings, startIso, endIso);
		}
	}

	/**
	 * Stop any running stopwatch session, immediately begin a new stopwatch
	 * session for a brand-new event (in pending-create state until the user names
	 * and saves it, or stops it), and open the Active Session Modal with the
	 * title input focused.
	 */
	startNewStopwatchSessionAndOpenModal(app: App, bundle: CalendarBundle): void {
		this.stopAndSaveCurrentEvent(app, bundle.plugin.calendarBundles);

		const now = new Date();
		const end = new Date(now.getTime() + 5 * 60 * 1000);
		const nowIso = toLocalISOString(now);
		const endIso = toLocalISOString(end);

		const derived = deriveEditFormState(app, bundle, {
			title: "",
			start: nowIso,
			end: endIso,
			allDay: false,
			extendedProps: { filePath: null },
		});

		const formState: EventFormState = {
			...derived.initialState,
			title: "",
			allDay: false,
			startDate: formatDateTimeForInput(now),
			endDate: formatDateTimeForInput(end),
			startDay: "",
		};

		const stopwatch: StopwatchSnapshot = {
			state: "running",
			startTime: now.getTime(),
			sessionStartTime: now.getTime(),
			breakStartTime: null,
			totalBreakMs: 0,
		};

		const state: MinimizedModalState = {
			formState,
			stopwatch,
			modalType: "create",
			filePath: null,
			originalFrontmatter: {},
			calendarId: bundle.calendarId,
			title: "",
			allDay: false,
			startDate: nowIso,
			endDate: endIso,
		};

		this.saveState(state, bundle);
		openActiveSessionModal(app, bundle, { focusOnOpen: true });
	}

	private async writeStopwatchStart(
		app: App,
		filePath: string,
		settings: SingleCalendarConfig,
		startIso: string,
		endIso: string
	): Promise<void> {
		const file = app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile) || !this.bundle) return;
		try {
			await this.bundle.fileRepository.writeFrontmatter(file.path, (fm: Frontmatter) => {
				fm[settings.startDateProp] = ensureISOSuffix(startIso);
				fm[settings.endDateProp] = ensureISOSuffix(endIso);
				if (settings.allDayProp && fm[settings.allDayProp]) {
					fm[settings.allDayProp] = false;
				}
			});
		} catch (error) {
			console.error("[MinimizedModal] Failed to write stopwatch start:", error);
		}
	}

	/** Reopen the minimized Create/Edit Event draft. A running session is unaffected. */
	restoreModal(app: App, calendarBundles: CalendarBundle[]): void {
		const state = this.draftState;
		if (!state) {
			new Notice("No minimized modal to restore");
			return;
		}

		const bundle = findBundleById(calendarBundles, state.calendarId);
		if (!bundle) {
			new Notice("Planning system not found for minimized modal");
			this.clearDraft();
			return;
		}

		this.openRestoredModal(app, bundle, state);
	}

	/**
	 * Open the Active Session Modal for the running or paused session, keeping
	 * the session alive in the background.
	 */
	openActiveSession(app: App, calendarBundles: CalendarBundle[]): void {
		const state = this.getState();
		if (!state || !this.isSessionActive()) {
			new Notice("No active time-tracking session");
			return;
		}

		const bundle = findBundleById(calendarBundles, state.calendarId);
		if (!bundle) {
			new Notice("Planning system not found for active session");
			this.clearSession();
			return;
		}

		openActiveSessionModal(app, bundle);
	}

	/**
	 * Transition from the Active Session Modal into the full Edit/Create Event Modal
	 * while keeping the active stopwatch session running in the background.
	 */
	openFullEditForActiveSession(app: App, calendarBundles: CalendarBundle[]): void {
		const state = this.getState();
		if (!state) return;

		const bundle = findBundleById(calendarBundles, state.calendarId);
		if (!bundle) return;

		const eventData = this.buildEventDataFromState(state);
		if (state.modalType === "edit" && state.filePath) {
			openEventEditModal(app, bundle, eventData, { restoreState: state });
		} else {
			openEventCreateModal(app, bundle, eventData, { restoreState: state, forActiveSession: true });
		}
	}

	/**
	 * Stop the running stopwatch and save the current minimized event without
	 * mounting a modal. Drives the React save path (`buildEventSaveData` →
	 * `bundle.updateEvent` / `bundle.createEvent`) directly with the in-memory
	 * snapshot, mirroring what the imperative `setSilentStopAndSave` flow did
	 * via a hidden modal mount (see base-event-modal.ts:217-222).
	 */
	stopAndSaveCurrentEvent(_app: App, calendarBundles: CalendarBundle[]): void {
		const state = this.getState();
		if (!state) return;

		const isStopwatchActive = state.stopwatch.state === "running" || state.stopwatch.state === "paused";
		if (!isStopwatchActive) {
			this.clearSession();
			return;
		}

		const bundle = findBundleById(calendarBundles, state.calendarId);
		if (!bundle) {
			this.clearSession();
			return;
		}

		// Snapshot the inputs we need before we clear our state.
		const settings = bundle.settingsStore.currentSettings;
		const originalFrontmatter = state.originalFrontmatter;
		const customProperties = state.customProperties ?? {};
		const filePath = state.filePath;
		const modalType = state.modalType;

		// Compute the "stopped" snapshot — applyStop folds any pending paused
		// break (now − breakStartTime) into totalBreakMs so the additional
		// break time accrued between minimize and silent-stop is captured.
		const stoppedSnapshot = applyStop(state.stopwatch);

		// Mirror the imperative onStop + onBreakUpdate callbacks: write the
		// current time as End, and roll any additional break minutes since the
		// modal was minimized into the form's breakMinutes field so the saved
		// frontmatter matches what stopwatch.stop() would have produced.
		const now = new Date();
		const additionalBreakMs = stoppedSnapshot.totalBreakMs - state.stopwatch.totalBreakMs;
		const breakMinutes =
			additionalBreakMs > 0
				? mergeBreakMinutes(state.formState.breakMinutes, additionalBreakMs)
				: state.formState.breakMinutes;
		// The body is written only when it is an unsaved draft. An untouched one is
		// whatever the note held when it was last read, and writing it back would
		// undo edits made to the note since.
		const formState: EventFormState = {
			...state.formState,
			endDate: formatDateTimeForInput(now),
			breakMinutes,
			content: state.contentDirty ? state.formState.content : "",
		};

		const values: EventFormValues = {
			formState,
			customProperties,
			// initialMarkAsDone: best-effort from the saved formState; we don't
			// track the original explicitly in MinimizedModalState.
			// writeMetadataToFrontmatter compares before/after, so when the saved
			// formState already has markAsDone=true, replaying it is a no-op.
			initialMarkAsDoneState: formState.markAsDone,
		};

		const saveData = buildEventSaveData(
			values,
			settings,
			originalFrontmatter,
			new Set(Object.keys(customProperties)),
			bundle.plugin.deviceRoleStore.data.readOnly
		);

		this.clearSession();
		if (filePath) void this.sessionSync?.end(state.calendarId, filePath);

		if (modalType === "edit" && filePath) {
			const updateData: UpdateEventData = { ...saveData, filePath };
			bundle
				.updateEvent(updateData, { ensureZettelId: true })
				.catch((error: unknown) => console.error("[MinimizedModal] silent stop & save (edit) failed:", error));
			return;
		}

		bundle
			.createEvent(saveData)
			.catch((error: unknown) => console.error("[MinimizedModal] silent stop & save (create) failed:", error));
	}

	private openRestoredModal(app: App, bundle: CalendarBundle, state: MinimizedModalState): void {
		const eventData = this.buildEventDataFromState(state);

		this.clearDraft();

		if (state.modalType === "edit" && state.filePath) {
			openEventEditModal(app, bundle, eventData, { restoreState: state });
		} else {
			openEventCreateModal(app, bundle, eventData, { restoreState: state });
		}
	}

	/**
	 * Opens the category assignment modal for the session's event or the
	 * minimized draft's, and persists the pick to that file.
	 */
	assignCategories(app: App, calendarBundles: CalendarBundle[], target: "session" | "draft"): void {
		const state = target === "session" ? this.savedState : this.draftState;
		if (!state || !state.filePath) {
			new Notice("No minimized modal to assign categories to");
			return;
		}

		const bundle = findBundleById(calendarBundles, state.calendarId);
		if (!bundle) {
			new Notice("Planning system not found for minimized modal. This should not happen, please report this as a bug.");
			return;
		}

		const settings = bundle.settingsStore.currentSettings;
		const currentCategories = getCategoriesFromFilePath(app, state.filePath, settings.categoryProp);
		const categories = bundle.categoryTracker.getCategoriesWithColors();
		const defaultColor = settings.defaultNodeColor;

		void openCategoryAssignModal(app, categories, defaultColor, currentCategories).then(async (selectedCategories) => {
			if (!selectedCategories) return;
			try {
				if (!state.filePath) return;
				const command = assignCategories(bundle, state.filePath, selectedCategories);
				await bundle.commandManager.executeCommand(command);
				new Notice("Categories updated for minimized event");
			} catch (error) {
				console.error("[MinimizedModal] Failed to assign categories:", error);
				new Notice("Failed to assign categories");
			}
		});
	}

	/**
	 * Build event data object from minimized modal state.
	 */
	private buildEventDataFromState(state: MinimizedModalState) {
		return {
			title: state.title ?? "",
			start: state.startDate ?? (state.formState.startDate || null),
			end: state.endDate ?? (state.formState.endDate || null),
			allDay: state.allDay ?? false,
			extendedProps: {
				filePath: state.filePath,
			},
		};
	}

	// ─── Public Query API ──────────────────────────────────────────

	/**
	 * Get the current stopwatch elapsed time in milliseconds.
	 * Returns 0 if no active stopwatch.
	 */
	getElapsedMs(): number {
		if (!this.savedState?.stopwatch.startTime) {
			return 0;
		}
		return Date.now() - this.savedState.stopwatch.startTime;
	}

	/**
	 * Get the current break time in milliseconds.
	 */
	getBreakMs(): number {
		if (!this.savedState) {
			return 0;
		}

		let breakMs = this.savedState.stopwatch.totalBreakMs;

		// If currently on break, add time since break started
		if (this.savedState.stopwatch.state === "paused" && this.savedState.stopwatch.breakStartTime) {
			breakMs += Date.now() - this.savedState.stopwatch.breakStartTime;
		}

		return breakMs;
	}

	getBreakMinutes(): number {
		return Math.round((this.getBreakMs() / 60000) * 100) / 100;
	}

	formatElapsed(): string {
		return formatMsToHHMMSS(this.getElapsedMs());
	}

	formatBreak(): string {
		return formatMsToMMSS(this.getBreakMs());
	}
}

export const MinimizedModalManager = new MinimizedModalManagerClass();

/**
 * Compute the snapshot a stopwatch would have after firing `stop()`. Used by
 * the silent-stop-and-save path so the saved frontmatter / values reflect the
 * final break time. Mirrors stopwatch.tsx:139-153.
 */
function applyStop(snapshot: StopwatchSnapshot): StopwatchSnapshot {
	let totalBreakMs = snapshot.totalBreakMs;
	if (snapshot.state === "paused" && snapshot.breakStartTime !== null) {
		totalBreakMs += Date.now() - snapshot.breakStartTime;
	}
	return {
		...snapshot,
		state: "stopped",
		breakStartTime: null,
		totalBreakMs,
	};
}

/**
 * Add additional break milliseconds to the form's breakMinutes field.
 * Mirrors the imperative onBreakUpdate handler:
 * `setSimpleFieldValues({ breakMinutes: initial + accumulated })`. The
 * pre-minimize total is already baked into `current`, so we only need to
 * fold in the delta since minimize.
 */
function mergeBreakMinutes(current: string, additionalMs: number): string {
	const additionalMinutes = Math.round((additionalMs / 60000) * 100) / 100;
	const existing = Number.parseFloat(current || "0");
	const base = Number.isFinite(existing) ? existing : 0;
	const total = Math.round((base + additionalMinutes) * 100) / 100;
	return total.toString();
}

function toDate(value: string | Date | null): Date | null {
	if (value === null) return null;
	if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
	return parseAsLocalDate(value);
}
