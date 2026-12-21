import {
	anchorWallClock,
	applySourceTimeToInstanceDate,
	createFileAtPathAtomic,
	createFileLink,
	DebouncedNotifier,
	debounceMsForEnv,
	extractContentAfterFrontmatter,
	FrontmatterPropagationDebouncer,
	getISOTimePart,
	getObsidianLinkPath,
	isObsidianLink,
	OPEN_SYNC_GATE,
	perf,
	pickCanonicalDuplicate,
	rebuildPhysicalInstanceFilename,
	replaceISOTime,
	sanitizeForFilename,
	showFrontmatterPropagationModal,
	WALL_CLOCK_PARSE_OPTS,
	withLock,
	type FrontmatterDiff,
	type ScopedLogger,
	type SyncGate,
} from "@real1ty/obsidian-plugins";
import { DateTime } from "luxon";
import { TFile, type App } from "obsidian";
import type { BehaviorSubject, Subscription } from "rxjs";

import { PROPAGATION_DEBOUNCE_MS } from "../constants";
import { eventDefaults, type CalendarEvent, type Frontmatter } from "../types";
import type { EventMetadata } from "../types/event-metadata";
import type { CalendarEventSource, RecurringEventFound } from "../types/event-source";
import type { NodeRecurringEvent, RecurringEventSeries } from "../types/recurring";
import type { SingleCalendarConfig } from "../types/settings";
import { stripZ, toInternalISO } from "../utils/dates/iso";
import { advanceOccurrenceToRangeStart, getNextOccurrence } from "../utils/dates/recurrence";
import {
	calculateTargetInstanceCount,
	findFirstValidStartDate,
	getStartDateTime,
	isOccurrenceWithinUntil,
	parseRRuleFromFrontmatter,
} from "../utils/dates/recurring";
import {
	applyFrontmatterChangesToInstance,
	filterExcludedPropsFromDiff,
	getExcludedProps,
	type TimePropagationDiff,
} from "../utils/events/frontmatter";
import { hashRRuleIdToZettelFormat, removeZettelId } from "../utils/events/zettel-id";
import { setEventBasics } from "../utils/frontmatter/basics";
import { enforceEventPropertyOrder } from "../utils/frontmatter/ordering";
import { batchedPromiseAll, deleteFilesByPaths, getFileAndFrontmatter, getFileByPathOrThrow } from "../utils/obsidian";
import type { CategoryTracker } from "./category-tracker";
import type { DeviceRoleStore } from "./device-role-store";
import type { EventSourceEvent, EventSourceRows } from "./event-source-view";
import type { EventStore } from "./event-store";
import { log } from "./logging";

const DATE_FORMAT = "yyyy-MM-dd";

/**
 * How long a duplicate physical instance is left alone before it is trashed.
 * A rename on another device reaches this one as "new path created, old path
 * deleted", a batch the sync tool can take a minute to deliver at startup.
 */
export const DUPLICATE_TRASH_SETTLE_MS = 60 * 1000;

/**
 * The calendar day a DateTime falls on, for comparing an occurrence against the
 * device's today. Occurrence dates are anchored on the wall clock so their
 * digits converge across devices, while `DateTime.now()` is anchored locally —
 * comparing the two as *instants* would silently shift the boundary by the
 * device's offset. Days are what both sides actually mean.
 */
const isoDay = (dateTime: DateTime): string => dateTime.toISODate() ?? "";

/**
 * Returns the first valid recurrence date, skipping the source day if it matches.
 * Recurring events should not generate an instance on the same day as the source note.
 */
function getInitialOccurrenceDate(rrules: NodeRecurringEvent["rrules"]): DateTime {
	const firstValidDate = findFirstValidStartDate(rrules);
	if (firstValidDate.hasSame(getStartDateTime(rrules), "day")) {
		return getNextOccurrence(firstValidDate, rrules.type, rrules.weekdays);
	}
	return firstValidDate;
}

/**
 * Advances a recurrence date forward until it is strictly past the given boundary.
 */
function advancePastDate(startDate: DateTime, boundary: DateTime, rrules: NodeRecurringEvent["rrules"]): DateTime {
	let current = startDate;
	while (current <= boundary) {
		current = getNextOccurrence(current, rrules.type, rrules.weekdays);
	}
	return current;
}

interface NodeRecurringEventInstance {
	recurringEvent: NodeRecurringEvent;
	instanceDate: DateTime;
	filePath: string;
	created: boolean;
}

interface PhysicalInstance {
	filePath: string;
	instanceDate: DateTime;
}

interface RecurringEventData {
	recurringEvent: NodeRecurringEvent | null;
	physicalInstances: Map<string, PhysicalInstance>;
}

interface ParsedTimeChange {
	prop: string;
	oldTimePart: string;
	newTimePart: string;
}

/**
 * What the manager reads: the recurring side channel, plus the two views its
 * maps are derived from. Readiness comes from the recurring-sources view, so the
 * manager never tracks indexing completion itself.
 */
export interface RecurringEventSource extends CalendarEventSource {
	readonly recurringSources: EventSourceRows;
	readonly physicalInstances: EventSourceRows;
}

export class RecurringEventManager extends DebouncedNotifier {
	private settings: SingleCalendarConfig;
	private recurringEventsMap: Map<string, RecurringEventData> = new Map();
	private subscriptions: Subscription[] = [];
	/** Mirrors the recurring-sources view's `ready$` — nothing may be generated or trashed before it. */
	private ready = false;
	/** Duplicate physical instances waiting to be trashed — see trashDuplicateInstance. */
	private readonly pendingDuplicateInstanceTrash = new Map<
		string,
		{ rruleId: string; dateKey: string; instanceDate: DateTime; timer: number | null }
	>();
	/** Series whose instances wait for the sync gate — see ensureSeriesHeldForSync. */
	private readonly seriesHeldForSync = new Set<string>();
	private creationLocks: Map<string, Promise<string | null>> = new Map();
	private sourceFileToRRuleId: Map<string, string> = new Map();
	private instanceFileToRRuleId: Map<string, string> = new Map();
	private physicalSourceToRRuleIds: Map<string, Set<string>> = new Map();
	private ensureInstancesLocks: Map<string, Promise<void>> = new Map();
	private propagationDebouncer: FrontmatterPropagationDebouncer<string>;
	private eventStore: EventStore | null = null;
	private categoryTracker: CategoryTracker | null = null;

	// ─── Lifecycle ────────────────────────────────────────────────

	constructor(
		private app: App,
		settingsStore: BehaviorSubject<SingleCalendarConfig>,
		private eventSource: RecurringEventSource,
		private deviceRoleStore: Pick<DeviceRoleStore, "data"> | null,
		private readonly syncGate: SyncGate = OPEN_SYNC_GATE
	) {
		super();
		this.settings = settingsStore.value;
		this.propagationDebouncer = new FrontmatterPropagationDebouncer({
			debounceMs: debounceMsForEnv(PROPAGATION_DEBOUNCE_MS),
			filterDiff: (diff) =>
				filterExcludedPropsFromDiff(
					diff,
					getExcludedProps(this.settings, this.settings.excludedRecurringInstanceProps)
				),
		});

		this.subscriptions.push(
			settingsStore.subscribe((newSettings) => {
				this.settings = newSettings;
			}),
			// Subscribed before the row streams, so a view that is already ready
			// (a manager built late) is known ready before its replayed rows arrive.
			eventSource.recurringSources.ready$.subscribe((isReady: boolean) => {
				this.ready = isReady;
				if (isReady) {
					this.armPendingDuplicateTrash();
					void this.processAllRecurringEvents();
				}
			}),
			eventSource.physicalInstances.sources$.subscribe((event: EventSourceEvent) => {
				this.handlePhysicalInstanceEvent(event);
			}),
			eventSource.recurringSources.sources$.subscribe((event: EventSourceEvent) => {
				// Any exit drops the series, deleted or no longer parsing as recurring:
				// that is the state a reload rebuilds, and a view never reports the
				// later deletion of a note that already left it.
				if (event.type === "source-removed") this.handleFileDeleted(event);
			}),
			syncGate.open$.subscribe((isOpen: boolean) => {
				if (!isOpen || !this.ready) return;
				this.armPendingDuplicateTrash();
				void this.ensureSeriesHeldForSync();
			}),
			eventSource.recurringEvents$.subscribe((event: RecurringEventFound) => {
				void this.handleRecurringEventFound(event);
			})
		);
	}

	override destroy(): void {
		for (const subscription of this.subscriptions) subscription.unsubscribe();
		this.subscriptions = [];
		this.propagationDebouncer.destroy();
		for (const filePath of [...this.pendingDuplicateInstanceTrash.keys()]) this.cancelPendingDuplicateTrash(filePath);
		super.destroy();
		this.recurringEventsMap.clear();
		this.creationLocks.clear();
		this.sourceFileToRRuleId.clear();
		this.instanceFileToRRuleId.clear();
		this.physicalSourceToRRuleIds.clear();
		this.ensureInstancesLocks.clear();
		this.seriesHeldForSync.clear();
	}

	/**
	 * Clears all internal state without notifying subscribers.
	 * Used during resync to avoid triggering a refresh before new data is loaded.
	 */
	clearWithoutNotify(): void {
		this.recurringEventsMap.clear();
		this.sourceFileToRRuleId.clear();
		this.instanceFileToRRuleId.clear();
		this.physicalSourceToRRuleIds.clear();
		// Keep locks intact to prevent race conditions during resync
	}

	// ─── Row Event Handling ───────────────────────────────────────

	private async handleRecurringEventFound(event: RecurringEventFound): Promise<void> {
		this.addRecurringEvent(event.recurringEvent, event.oldFrontmatter);
		if (!this.ready) return;
		if (event.oldPath) {
			// Rename: rename physical instances BEFORE ensuring count,
			// so ensurePhysicalInstances sees the correct (renamed) files
			// and doesn't create duplicates.
			await this.handleRecurringEventRenamedWithLock(event.recurringEvent);
		}
		await this.ensurePhysicalInstancesWithLock(event.recurringEvent.rRuleId);
		this.handleFrontmatterPropagation(event.recurringEvent, event.frontmatterDiff, event.oldFrontmatter);
	}

	/**
	 * Instance bookkeeping off the physical-instances view. A slot is held exactly
	 * while its note is in the view, so leaving it — deleted, or no longer dated
	 * or carrying the series id — frees the slot, as a reload would.
	 */
	private handlePhysicalInstanceEvent(event: EventSourceEvent): void {
		if (event.type === "source-changed") {
			this.handleFileChanged(event.filePath, event.source.metadata);
		} else {
			this.handleFileDeleted(event);
		}
	}

	private async handleRecurringEventRenamedWithLock(recurringEvent: NodeRecurringEvent): Promise<void> {
		return withLock(this.ensureInstancesLocks, recurringEvent.rRuleId, () =>
			this.handleRecurringEventRenamed(recurringEvent)
		);
	}

	private async handleRecurringEventRenamed(recurringEvent: NodeRecurringEvent): Promise<void> {
		// Renaming the instances is an automatic write; read-only devices leave it
		// to a writing device (the renames sync in like any other change).
		if (this.deviceRoleStore?.data.readOnly) return;
		const data = this.recurringEventsMap.get(recurringEvent.rRuleId);
		if (!data || data.physicalInstances.size === 0) {
			return;
		}

		await batchedPromiseAll(
			this.getPhysicalInstancesList(data.physicalInstances),
			(instance) => this.renamePhysicalInstance(instance, recurringEvent.title, recurringEvent.rRuleId),
			this.settings.fileConcurrencyLimit
		);
	}

	private async renamePhysicalInstance(instance: PhysicalInstance, newTitle: string, rruleId: string): Promise<void> {
		try {
			const file = this.app.vault.getAbstractFileByPath(instance.filePath);
			if (!(file instanceof TFile)) {
				log.warn("recurring", "Physical instance file not found for rename", { filePath: instance.filePath, rruleId });
				return;
			}

			const newBasename = rebuildPhysicalInstanceFilename(file.basename, newTitle);
			if (!newBasename) {
				log.warn("recurring", "Could not rebuild filename for physical instance", {
					basename: file.basename,
					rruleId,
				});
				return;
			}

			const oldPath = instance.filePath;
			const folderPath = file.parent?.path ? `${file.parent.path}/` : "";
			const newPath = `${folderPath}${newBasename}.md`;
			// A source rename that kept the title (a move, a ZettelID being assigned)
			// leaves every instance name valid; renaming onto itself would only fail.
			if (newPath === file.path) return;
			await this.eventSource.renameByPath(file.path, newPath);
			instance.filePath = newPath;
			this.instanceFileToRRuleId.delete(oldPath);
			this.instanceFileToRRuleId.set(newPath, rruleId);
		} catch (error) {
			log.error("recurring", "Failed to rename physical instance", { filePath: instance.filePath, rruleId, error });
		}
	}

	private handleFrontmatterPropagation(
		recurringEvent: NodeRecurringEvent,
		frontmatterDiff?: FrontmatterDiff,
		oldFrontmatter?: Frontmatter
	): void {
		const data = this.recurringEventsMap.get(recurringEvent.rRuleId);
		if (!data || data.physicalInstances.size === 0) return;

		if (oldFrontmatter) {
			const oldRRules = parseRRuleFromFrontmatter(oldFrontmatter, this.settings);
			if (oldRRules && oldRRules.allDay !== recurringEvent.rrules.allDay) {
				void this.propagateAllDayShapeToFutureInstances(recurringEvent);
			} else {
				const timeDiff = this.extractTimeDiffFromFrontmatter(oldFrontmatter, recurringEvent.frontmatter);
				if (timeDiff) {
					void this.propagateTimeToFutureInstances(recurringEvent, timeDiff);
				}
			}
		}

		if (!frontmatterDiff?.hasChanges) return;

		if (!this.settings.propagateFrontmatterToInstances && !this.settings.askBeforePropagatingFrontmatter) {
			return;
		}

		this.propagationDebouncer.schedule(
			recurringEvent.rRuleId,
			frontmatterDiff,
			recurringEvent.rRuleId,
			(filteredDiff, rruleId) => {
				const currentData = this.recurringEventsMap.get(rruleId);
				const currentEvent = currentData?.recurringEvent;
				if (!currentData || !currentEvent || currentData.physicalInstances.size === 0) return;

				if (this.settings.propagateFrontmatterToInstances) {
					void this.propagateFrontmatterToInstances(currentEvent, filteredDiff);
				} else if (this.settings.askBeforePropagatingFrontmatter) {
					const instanceCount = currentData.physicalInstances.size;
					showFrontmatterPropagationModal(this.app, {
						eventTitle: currentEvent.title,
						diff: filteredDiff,
						instanceCount,
						onConfirm: () => this.propagateFrontmatterToInstances(currentEvent, filteredDiff),
					});
				}
			}
		);
	}

	private async propagateFrontmatterToInstances(
		recurringEvent: NodeRecurringEvent,
		frontmatterDiff: FrontmatterDiff
	): Promise<void> {
		const data = this.recurringEventsMap.get(recurringEvent.rRuleId);
		if (!data || data.physicalInstances.size === 0) {
			return;
		}

		if (!frontmatterDiff.hasChanges) {
			return;
		}

		const excludedProps = getExcludedProps(this.settings, this.settings.excludedRecurringInstanceProps);

		await batchedPromiseAll(
			this.getPhysicalInstancesList(data.physicalInstances),
			(instance) =>
				applyFrontmatterChangesToInstance(
					this.eventSource,
					instance.filePath,
					recurringEvent.frontmatter,
					frontmatterDiff,
					excludedProps
				),
			this.settings.fileConcurrencyLimit
		);
	}

	private getTodayAndFutureInstances(rruleId: string): PhysicalInstance[] {
		const data = this.recurringEventsMap.get(rruleId);
		if (!data) return [];
		const today = isoDay(DateTime.now());
		return this.getPhysicalInstancesList(data.physicalInstances).filter(
			(instance) => isoDay(instance.instanceDate) >= today
		);
	}

	/**
	 * A timed ↔ all-day switch rewrites every date property of the instance from
	 * the source and the instance's own date — the derivation that creates it —
	 * so an instance never holds half of each shape. Past instances keep the
	 * shape they happened in.
	 */
	private async propagateAllDayShapeToFutureInstances(recurringEvent: NodeRecurringEvent): Promise<void> {
		const futureInstances = this.getTodayAndFutureInstances(recurringEvent.rRuleId);
		if (futureInstances.length === 0) return;

		const { allDay } = recurringEvent.rrules;
		await batchedPromiseAll(
			futureInstances,
			async (instance) => {
				try {
					const { instanceStart, instanceEnd } = this.calculateInstanceTimes(recurringEvent, instance.instanceDate);
					const start = toInternalISO(instanceStart);
					if (!start) return;
					const end = instanceEnd ? toInternalISO(instanceEnd) : undefined;
					await this.eventSource.automaticWriteFrontmatter(instance.filePath, (fm) => {
						setEventBasics(fm, this.settings, { start, end, allDay });
					});
				} catch (error) {
					log.error("recurring", "Failed to propagate all-day change to instance", {
						filePath: instance.filePath,
						error,
					});
				}
			},
			this.settings.fileConcurrencyLimit
		);
	}

	private async propagateTimeToFutureInstances(
		recurringEvent: NodeRecurringEvent,
		timeDiff: TimePropagationDiff
	): Promise<void> {
		const futureInstances = this.getTodayAndFutureInstances(recurringEvent.rRuleId);
		if (futureInstances.length === 0) return;

		const parsedChanges = this.parseTimeDiffChanges(timeDiff);
		if (parsedChanges.length === 0) return;

		await batchedPromiseAll(
			futureInstances,
			(instance) => this.applyTimeChangeToInstance(instance, parsedChanges),
			this.settings.fileConcurrencyLimit
		);
	}

	private extractTimeDiffFromFrontmatter(oldFm: Frontmatter, newFm: Frontmatter): TimePropagationDiff | null {
		const { startDateProp, endDateProp } = this.settings;
		const oldStart = oldFm[startDateProp];
		const newStart = newFm[startDateProp];
		const oldEnd = oldFm[endDateProp];
		const newEnd = newFm[endDateProp];

		// Both sides must carry a time: a value cleared or made date-only is a shape
		// change, and replaying it as a time edit strips the instance's time.
		const timeChange = (oldValue: unknown, newValue: unknown) =>
			typeof oldValue === "string" &&
			typeof newValue === "string" &&
			getISOTimePart(oldValue) !== "" &&
			getISOTimePart(newValue) !== "" &&
			oldValue !== newValue
				? { oldValue, newValue }
				: undefined;

		const startChange = timeChange(oldStart, newStart);
		const endChange = timeChange(oldEnd, newEnd);

		if (!startChange && !endChange) return null;
		return { startChange, endChange };
	}

	private parseTimeDiffChanges(timeDiff: TimePropagationDiff): ParsedTimeChange[] {
		const changes: ParsedTimeChange[] = [];

		if (timeDiff.startChange) {
			changes.push({
				prop: this.settings.startDateProp,
				oldTimePart: getISOTimePart(timeDiff.startChange.oldValue),
				newTimePart: getISOTimePart(timeDiff.startChange.newValue),
			});
		}
		if (timeDiff.endChange) {
			changes.push({
				prop: this.settings.endDateProp,
				oldTimePart: getISOTimePart(timeDiff.endChange.oldValue),
				newTimePart: getISOTimePart(timeDiff.endChange.newValue),
			});
		}
		return changes;
	}

	private async applyTimeChangeToInstance(instance: PhysicalInstance, changes: ParsedTimeChange[]): Promise<void> {
		try {
			const { frontmatter } = getFileAndFrontmatter(this.app, instance.filePath);

			const applicableChanges = changes.filter(({ prop, oldTimePart }) => {
				const current = frontmatter[prop];
				if (typeof current !== "string" || !current.includes("T")) return false;
				return getISOTimePart(current) === oldTimePart;
			});

			if (applicableChanges.length === 0) return;

			await this.eventSource.automaticWriteFrontmatter(instance.filePath, (fm) => {
				for (const { prop, newTimePart } of applicableChanges) {
					fm[prop] = replaceISOTime(fm[prop] as string, newTimePart);
				}
			});
		} catch (error) {
			log.error("recurring", "Failed to apply time change to instance", { filePath: instance.filePath, error });
		}
	}

	private handleFileChanged(filePath: string, metadata: EventMetadata): void {
		const { rruleId, instanceDate, source } = metadata;

		if (rruleId && instanceDate) {
			// Same zone as the query range and the source's start: a device-zone parse
			// here puts a range-start occurrence hours before rangeStart, and the
			// fast-forward then skips it by a whole interval.
			const parsedInstanceDate = DateTime.fromISO(stripZ(instanceDate), WALL_CLOCK_PARSE_OPTS);
			if (parsedInstanceDate.isValid) {
				let recurringData = this.recurringEventsMap.get(rruleId);

				if (!recurringData) {
					recurringData = {
						recurringEvent: null,
						physicalInstances: new Map(),
					};
					this.recurringEventsMap.set(rruleId, recurringData);
				}

				const dateKey = parsedInstanceDate.toISODate();
				if (dateKey) {
					const existing = recurringData.physicalInstances.get(dateKey);
					if (existing && existing.filePath !== filePath) {
						// The survivor is a function of the two paths, not of which one this
						// device saw first — so every device trashes the same twin. First-seen
						// made each device keep its own copy and trash the other's, and the two
						// trashes replicated into no instance at all.
						const loser =
							pickCanonicalDuplicate([existing.filePath, filePath]) === filePath ? existing.filePath : filePath;
						this.trashDuplicateInstance(loser, rruleId, parsedInstanceDate, dateKey);
						// A losing newcomer was never registered, so there is nothing to
						// unregister; a losing incumbent gives up its slot to the newcomer.
						if (loser === filePath) return;
						this.instanceFileToRRuleId.delete(existing.filePath);
					}

					recurringData.physicalInstances.set(dateKey, {
						filePath,
						instanceDate: parsedInstanceDate,
					});
					this.instanceFileToRRuleId.set(filePath, rruleId);
					this.trackPhysicalSourceMapping(rruleId, source, filePath);
					this.scheduleRefresh();
				}
			}
		}
	}

	private trackPhysicalSourceMapping(rruleId: string, sourceLinkValue: unknown, instancePath: string): void {
		if (typeof sourceLinkValue !== "string" || !sourceLinkValue.trim()) {
			return;
		}
		const sourcePath = this.resolvePhysicalSourcePath(sourceLinkValue, instancePath);
		if (!sourcePath) {
			return;
		}
		const existing = this.physicalSourceToRRuleIds.get(sourcePath) ?? new Set<string>();
		existing.add(rruleId);
		this.physicalSourceToRRuleIds.set(sourcePath, existing);
	}

	private resolvePhysicalSourcePath(sourceLink: string, instancePath: string): string | null {
		if (!isObsidianLink(sourceLink)) return null;
		const linkPath = getObsidianLinkPath(sourceLink);
		const sourceFile = this.app.metadataCache.getFirstLinkpathDest(linkPath, instancePath);
		return sourceFile?.path || null;
	}

	private handleFileDeleted(event: { filePath: string; isRename?: boolean }): void {
		// A twin that left by itself (the sync tool delivered its delete) needs no trashing.
		this.cancelPendingDuplicateTrash(event.filePath);
		const sourceFileRruleId = this.sourceFileToRRuleId.get(event.filePath);

		if (sourceFileRruleId) {
			if (event.isRename) {
				// Rename: only remove the old path mapping, keep recurring event data
				// and physical instances intact. The subsequent "recurring-event-found"
				// event for the new path will re-associate the data and rename instances.
				this.sourceFileToRRuleId.delete(event.filePath);
			} else {
				// The instances on disk outlive their source and stay registered under a
				// null source — the state a reload rebuilds from them. Forgetting them
				// here left recurrence turned back on shadowing each with a virtual
				// occurrence, and a series that has no instances has nothing to keep.
				const data = this.recurringEventsMap.get(sourceFileRruleId);
				if (data && data.physicalInstances.size > 0) data.recurringEvent = null;
				else this.recurringEventsMap.delete(sourceFileRruleId);
				this.sourceFileToRRuleId.delete(event.filePath);
			}
			this.scheduleRefresh();
			return;
		}

		// Check if this is an instance file using the O(1) cache
		const instanceRRuleId = this.instanceFileToRRuleId.get(event.filePath);
		if (instanceRRuleId) {
			this.instanceFileToRRuleId.delete(event.filePath);
			const data = this.recurringEventsMap.get(instanceRRuleId);
			if (data) {
				for (const [dateKey, instance] of data.physicalInstances.entries()) {
					if (instance.filePath === event.filePath) {
						data.physicalInstances.delete(dateKey);
						this.promotePendingTwin(instanceRRuleId, dateKey, data);
						break;
					}
				}
			}

			// Rename: skip refresh — the subsequent file-changed event for the new
			// path will re-register the instance and trigger refresh then.
			if (!event.isRename) {
				this.scheduleRefresh();
			}
		}
	}

	// ─── Recurring Event Registration ─────────────────────────────

	/**
	 * Trashing a duplicate physical instance is a write, and no write may land
	 * on a partial index: while the scan is still running the "newcomer" might
	 * be the original arriving late. Held until indexing completes and the sync
	 * gate opens, then for
	 * DUPLICATE_TRASH_SETTLE_MS so a sync tool still delivering the other
	 * device's delete gets there first — trashing it here as well turned every
	 * such twin into a sync conflict. Re-checked against the map before it goes.
	 */
	private trashDuplicateInstance(filePath: string, rruleId: string, instanceDate: DateTime, dateKey: string): void {
		this.cancelPendingDuplicateTrash(filePath);
		this.pendingDuplicateInstanceTrash.set(filePath, { rruleId, dateKey, instanceDate, timer: null });
		log.debug("recurring", "Holding duplicate recurring instance until sync settles", { rruleId, dateKey, filePath });
		if (this.ready) this.armPendingDuplicateTrash();
	}

	/** The survivor left (often the sync tool deleting it), so the twin held for trashing is the instance now. */
	private promotePendingTwin(rruleId: string, dateKey: string, data: RecurringEventData): void {
		for (const [filePath, pending] of this.pendingDuplicateInstanceTrash) {
			if (pending.rruleId !== rruleId || pending.dateKey !== dateKey) continue;
			this.cancelPendingDuplicateTrash(filePath);
			data.physicalInstances.set(dateKey, { filePath, instanceDate: pending.instanceDate });
			this.instanceFileToRRuleId.set(filePath, rruleId);
			return;
		}
	}

	private armPendingDuplicateTrash(): void {
		if (!this.syncGate.isOpen) return;
		for (const [filePath, pending] of this.pendingDuplicateInstanceTrash) {
			if (pending.timer !== null) continue;
			pending.timer = window.setTimeout(() => this.settleDuplicateInstance(filePath), DUPLICATE_TRASH_SETTLE_MS);
		}
	}

	private settleDuplicateInstance(filePath: string): void {
		const pending = this.pendingDuplicateInstanceTrash.get(filePath);
		if (!pending) return;
		if (!this.syncGate.isOpen) {
			pending.timer = null;
			return;
		}
		this.pendingDuplicateInstanceTrash.delete(filePath);
		const { rruleId, dateKey } = pending;
		const winner = this.recurringEventsMap.get(rruleId)?.physicalInstances.get(dateKey);
		if (!winner || winner.filePath === filePath) return;
		// An automatic write: a read-only device leaves the twin for a writing device.
		if (this.deviceRoleStore?.data.readOnly) return;
		log.warn("recurring", "Self-healing: trashing duplicate recurring instance", { rruleId, dateKey, filePath });
		void this.eventSource.trashByPath(filePath).catch((error: unknown) => {
			log.error("recurring", "Failed to trash duplicate instance", { filePath, rruleId, error });
		});
	}

	private cancelPendingDuplicateTrash(filePath: string): void {
		const pending = this.pendingDuplicateInstanceTrash.get(filePath);
		if (!pending) return;
		if (pending.timer !== null) window.clearTimeout(pending.timer);
		this.pendingDuplicateInstanceTrash.delete(filePath);
	}

	private async processAllRecurringEvents(): Promise<void> {
		await log.withSpan(
			"recurring",
			"prisma.recurring.generate-batch",
			async (span) => {
				const batchLog = span.logger("recurring");
				batchLog.debug("Processing every recurring series", { series: this.recurringEventsMap.size });
				await Promise.all(
					Array.from(this.recurringEventsMap.entries()).map(async ([rruleId, data]) => {
						try {
							await this.ensurePhysicalInstancesWithLock(rruleId, batchLog);
						} catch (error) {
							batchLog.error("Failed to process recurring series", {
								title: data.recurringEvent?.title ?? "Unknown Event",
								rruleId,
								error,
							});
						}
					})
				);

				// Force immediate notification after all recurring events are processed
				this.flushPendingRefresh();
			},
			{ attributes: { series: this.recurringEventsMap.size } }
		);
	}

	private addRecurringEvent(recurringEvent: NodeRecurringEvent, oldFrontmatter?: Frontmatter): void {
		const previousRRuleId = oldFrontmatter?.[this.settings.rruleIdProp];
		const previousRRuleIdStr = typeof previousRRuleId === "string" ? previousRRuleId : null;

		if (previousRRuleIdStr && previousRRuleIdStr !== recurringEvent.rRuleId) {
			this.migrateRecurringSeriesId(previousRRuleIdStr, recurringEvent.rRuleId, recurringEvent);
			return;
		}

		const existingRRuleId = this.sourceFileToRRuleId.get(recurringEvent.sourceFilePath);
		if (existingRRuleId && existingRRuleId !== recurringEvent.rRuleId) {
			this.migrateRecurringSeriesId(existingRRuleId, recurringEvent.rRuleId, recurringEvent);
			return;
		}

		const physicalLinkedIds = this.physicalSourceToRRuleIds.get(recurringEvent.sourceFilePath);
		if (physicalLinkedIds && physicalLinkedIds.size > 0) {
			for (const linkedRRuleId of Array.from(physicalLinkedIds)) {
				if (linkedRRuleId !== recurringEvent.rRuleId && this.recurringEventsMap.has(linkedRRuleId)) {
					this.migrateRecurringSeriesId(linkedRRuleId, recurringEvent.rRuleId, recurringEvent);
					return;
				}
			}
		}

		const existingData = this.recurringEventsMap.get(recurringEvent.rRuleId);
		if (existingData) {
			existingData.recurringEvent = recurringEvent;
		} else {
			this.recurringEventsMap.set(recurringEvent.rRuleId, {
				recurringEvent,
				physicalInstances: new Map(),
			});
		}
		this.sourceFileToRRuleId.set(recurringEvent.sourceFilePath, recurringEvent.rRuleId);
		this.notifyChange();
	}

	private migrateRecurringSeriesId(fromRRuleId: string, toRRuleId: string, recurringEvent: NodeRecurringEvent): void {
		const fromData = this.recurringEventsMap.get(fromRRuleId);
		const toData = this.recurringEventsMap.get(toRRuleId);
		const mergedPhysicalInstances = this.mergePhysicalInstances(fromData?.physicalInstances, toData?.physicalInstances);

		this.recurringEventsMap.set(toRRuleId, {
			recurringEvent,
			physicalInstances: mergedPhysicalInstances,
		});
		if (fromRRuleId !== toRRuleId) {
			this.recurringEventsMap.delete(fromRRuleId);
		}

		this.sourceFileToRRuleId.set(recurringEvent.sourceFilePath, toRRuleId);
		this.rebindPhysicalSourceMapping(recurringEvent.sourceFilePath, fromRRuleId, toRRuleId);

		for (const instance of mergedPhysicalInstances.values()) {
			this.instanceFileToRRuleId.set(instance.filePath, toRRuleId);
		}

		this.notifyChange();

		if (fromRRuleId !== toRRuleId && mergedPhysicalInstances.size > 0) {
			void this.rewritePhysicalInstancesRRuleId(mergedPhysicalInstances, toRRuleId);
		}
	}

	private mergePhysicalInstances(
		first?: Map<string, PhysicalInstance>,
		second?: Map<string, PhysicalInstance>
	): Map<string, PhysicalInstance> {
		return new Map([...(first ?? []), ...(second ?? [])]);
	}

	private rebindPhysicalSourceMapping(sourcePath: string, oldRRuleId: string, newRRuleId: string): void {
		const existing = this.physicalSourceToRRuleIds.get(sourcePath);
		const next = new Set(existing ?? []);
		next.delete(oldRRuleId);
		next.add(newRRuleId);
		this.physicalSourceToRRuleIds.set(sourcePath, next);
	}

	private async rewritePhysicalInstancesRRuleId(
		physicalInstances: Map<string, PhysicalInstance>,
		newRRuleId: string
	): Promise<void> {
		await batchedPromiseAll(
			Array.from(physicalInstances.values()),
			(instance) =>
				this.eventSource.automaticWriteFrontmatter(instance.filePath, (fm) => {
					fm[this.settings.rruleIdProp] = newRRuleId;
				}),
			this.settings.fileConcurrencyLimit
		);
	}

	// ─── Physical Instance Management ─────────────────────────────

	private async ensurePhysicalInstancesWithLock(rruleId: string, recurringLog?: ScopedLogger): Promise<void> {
		if (!this.syncGate.isOpen) {
			this.seriesHeldForSync.add(rruleId);
			return;
		}
		return withLock(this.ensureInstancesLocks, rruleId, async () => {
			const data = this.recurringEventsMap.get(rruleId);
			if (!data || !data.recurringEvent) return;
			await this.ensurePhysicalInstances(data, recurringLog);
		});
	}

	/** Generation asked for while the vault was behind: another device may already have created these notes. */
	private async ensureSeriesHeldForSync(): Promise<void> {
		const held = [...this.seriesHeldForSync];
		this.seriesHeldForSync.clear();
		for (const rruleId of held) await this.ensurePhysicalInstancesWithLock(rruleId);
	}

	private async ensurePhysicalInstances(data: RecurringEventData, recurringLog?: ScopedLogger): Promise<void> {
		if (!data.recurringEvent) return;

		if (this.deviceRoleStore?.data.readOnly) {
			return;
		}

		const activeLog: ScopedLogger = recurringLog ?? {
			debug: (msg, payload) => log.debug("recurring", msg, payload),
			info: (msg, payload) => log.info("recurring", msg, payload),
			warn: (msg, payload) => log.warn("recurring", msg, payload),
			error: (msg, payload) => log.error("recurring", msg, payload),
			log: (level, msg, payload) => log.log(level, "recurring", msg, payload),
		};

		try {
			const { recurringEvent, physicalInstances } = data;

			if (recurringEvent.metadata.skip) {
				return;
			}

			const now = DateTime.now();
			const generatePastEvents = recurringEvent.metadata.generatePastEvents;
			const futureInstances = this.getPhysicalInstancesList(physicalInstances).filter(
				(instance) =>
					isoDay(instance.instanceDate) >= isoDay(now) &&
					isOccurrenceWithinUntil(instance.instanceDate, recurringEvent.rrules.until)
			);

			const targetInstanceCount = calculateTargetInstanceCount(
				recurringEvent.rrules,
				recurringEvent.metadata.futureInstancesCount,
				this.settings.futureInstancesCount
			);
			const currentCount = futureInstances.length;

			if (currentCount >= targetInstanceCount) {
				if (generatePastEvents) {
					await this.ensurePastInstances(recurringEvent, physicalInstances, now);
				}
				return;
			}

			const instancesToCreate = targetInstanceCount - currentCount;
			// Today's midnight on the occurrences' own anchor, so "strictly after
			// today" is decided by the day, not by the device's offset.
			let nextDate = this.getNextOccurrenceFromTime(
				recurringEvent,
				futureInstances,
				anchorWallClock(now).startOf("day")
			);
			activeLog.debug("Topping up future instances", {
				title: recurringEvent.title,
				rruleId: recurringEvent.rRuleId,
				existing: currentCount,
				target: targetInstanceCount,
			});

			for (let i = 0; i < instancesToCreate; i++) {
				if (!isOccurrenceWithinUntil(nextDate, recurringEvent.rrules.until)) {
					break;
				}
				await this.createInstanceIfMissing(recurringEvent, physicalInstances, nextDate);
				nextDate = getNextOccurrence(nextDate, recurringEvent.rrules.type, recurringEvent.rrules.weekdays);
			}

			if (generatePastEvents) {
				await this.ensurePastInstances(recurringEvent, physicalInstances, now);
			}

			this.scheduleRefresh();
		} catch (error) {
			activeLog.error("Failed to ensure physical instances", {
				title: data.recurringEvent.title,
				rruleId: data.recurringEvent.rRuleId,
				error,
			});
		}
	}

	private async createInstanceIfMissing(
		recurringEvent: NodeRecurringEvent,
		physicalInstances: Map<string, PhysicalInstance>,
		instanceDate: DateTime
	): Promise<void> {
		const dateKey = instanceDate.toISODate();
		if (!dateKey) return;

		const existing = physicalInstances.get(dateKey);
		if (existing) return;

		const filePath = await this.createPhysicalInstance(recurringEvent, instanceDate);
		if (filePath) {
			physicalInstances.set(dateKey, { filePath, instanceDate });
			this.instanceFileToRRuleId.set(filePath, recurringEvent.rRuleId);
		}
	}

	private async ensurePastInstances(
		recurringEvent: NodeRecurringEvent,
		physicalInstances: Map<string, PhysicalInstance>,
		now: DateTime
	): Promise<void> {
		let currentDate = getInitialOccurrenceDate(recurringEvent.rrules);

		while (isoDay(currentDate) <= isoDay(now) && isOccurrenceWithinUntil(currentDate, recurringEvent.rrules.until)) {
			await this.createInstanceIfMissing(recurringEvent, physicalInstances, currentDate);
			currentDate = getNextOccurrence(currentDate, recurringEvent.rrules.type, recurringEvent.rrules.weekdays);
		}
	}

	private async createPhysicalInstance(
		recurringEvent: NodeRecurringEvent,
		instanceDate: DateTime
	): Promise<string | null> {
		const lockKey = `${recurringEvent.rRuleId}-${instanceDate.toISODate()}`;
		const filePath = this.generateNodeInstanceFilePath(recurringEvent, instanceDate);

		return withLock(this.creationLocks, lockKey, async () => {
			// Check if file already exists - if so, skip creation
			if (this.app.vault.getAbstractFileByPath(filePath)) {
				return null;
			}

			// Re-check in-memory map (may have been populated since createInstanceIfMissing checked)
			const dateKey = instanceDate.toISODate();
			if (dateKey) {
				const data = this.recurringEventsMap.get(recurringEvent.rRuleId);
				const existing = data?.physicalInstances.get(dateKey);
				if (existing) {
					return null;
				}
			}

			// Lazy load content if not already loaded (deferred from initial scan)
			// Note: content can be empty string ("") which is valid, so check for undefined specifically
			let content = recurringEvent.content;
			if (content === undefined) {
				const sourceFile = getFileByPathOrThrow(this.app, recurringEvent.sourceFilePath);
				const fullContent = await this.app.vault.cachedRead(sourceFile);
				content = extractContentAfterFrontmatter(fullContent);
				recurringEvent.content = content;
			}

			const sourceFile = this.app.vault.getAbstractFileByPath(recurringEvent.sourceFilePath);
			const sourceLink = sourceFile instanceof TFile ? createFileLink(sourceFile) : undefined;
			const { instanceStart, instanceEnd } = this.calculateInstanceTimes(recurringEvent, instanceDate);

			const instanceFrontmatter = buildInstanceFrontmatter(recurringEvent.frontmatter, instanceDate, this.settings, {
				rRuleId: recurringEvent.rRuleId,
				sourceLink,
				instanceStart,
				instanceEnd,
				allDay: recurringEvent.rrules.allDay,
			});

			markInstanceStatusIfPast(instanceFrontmatter, this.settings, instanceStart, instanceEnd);
			enforceEventPropertyOrder(instanceFrontmatter, this.settings);

			// The path is the instance's identity across devices. If another device's
			// copy landed here since the check above, that file *is* the instance —
			// createFileAtPathAtomic returns it; a collision suffix would mint a twin.
			const file = await createFileAtPathAtomic(this.app, filePath, {
				...(content ? { content } : {}),
				frontmatter: instanceFrontmatter,
				...(this.settings.templatePath ? { templatePath: this.settings.templatePath } : {}),
			});

			// Index the instance from disk now rather than waiting for Obsidian's
			// metadata cache: under another plugin's load that lags by minutes, and
			// an instance the user cannot see reads as "generation stopped".
			await this.eventSource.ingestFile(file);
			// Don't notify here - let the batch operation handle notification
			return file.path;
		});
	}

	private getNextOccurrenceFromTime(
		recurringEvent: NodeRecurringEvent,
		existingInstances: Array<PhysicalInstance>,
		fromDate: DateTime
	): DateTime {
		if (existingInstances.length > 0) {
			const sortedInstances = [...existingInstances].sort(
				(a, b) => a.instanceDate.toMillis() - b.instanceDate.toMillis()
			);
			const latestInstanceDate = sortedInstances[sortedInstances.length - 1].instanceDate;
			return getNextOccurrence(latestInstanceDate, recurringEvent.rrules.type, recurringEvent.rrules.weekdays);
		}

		return advancePastDate(getInitialOccurrenceDate(recurringEvent.rrules), fromDate, recurringEvent.rrules);
	}

	private generateNodeInstanceFilePath(recurringEvent: NodeRecurringEvent, instanceDate: DateTime): string {
		const dateStr = instanceDate.toFormat(DATE_FORMAT);
		const titleNoZettel = removeZettelId(recurringEvent.title);
		const zettelHash = hashRRuleIdToZettelFormat(recurringEvent.rRuleId);
		const base = sanitizeForFilename(`${titleNoZettel} ${dateStr}`, {
			style: "preserve",
		});
		const folder = this.settings.directory ? `${this.settings.directory}/` : "";
		return `${folder}${base}-${zettelHash}.md`;
	}

	// ─── Virtual Instance Generation ──────────────────────────────

	generateAllVirtualInstances(rangeStart: DateTime, rangeEnd: DateTime): CalendarEvent[] {
		return perf.measure("recurrence.expandVisibleRange", () => {
			const virtualEvents = Array.from(this.recurringEventsMap.values()).flatMap(
				({ recurringEvent, physicalInstances }) =>
					this.calculateVirtualOccurrencesInRange(recurringEvent, rangeStart, rangeEnd, physicalInstances).map(
						(occurrence) => this.createVirtualEvent(occurrence)
					)
			);
			perf.increment("recurrence.occurrencesGenerated", virtualEvents.length);
			return virtualEvents;
		});
	}

	private calculateVirtualOccurrencesInRange(
		recurringEvent: NodeRecurringEvent | null,
		rangeStart: DateTime,
		rangeEnd: DateTime,
		physicalInstances: Map<string, PhysicalInstance>
	): NodeRecurringEventInstance[] {
		if (!recurringEvent) return [];

		// Don't generate virtual events if recurring event is disabled (skipped)
		if (recurringEvent.metadata.skip) {
			return [];
		}

		// Start virtual events AFTER the latest physical instance
		let virtualStartDate: DateTime;

		const instances = this.getPhysicalInstancesList(physicalInstances);

		if (instances.length > 0) {
			const latestPhysicalDate = instances.reduce((latest, current) =>
				current.instanceDate > latest.instanceDate ? current : latest
			).instanceDate;

			virtualStartDate = getNextOccurrence(
				latestPhysicalDate,
				recurringEvent.rrules.type,
				recurringEvent.rrules.weekdays
			);
		} else {
			const sourceDate = getStartDateTime(recurringEvent.rrules);
			virtualStartDate = getNextOccurrence(sourceDate, recurringEvent.rrules.type, recurringEvent.rrules.weekdays);
		}

		virtualStartDate = advanceOccurrenceToRangeStart(
			virtualStartDate,
			rangeStart,
			recurringEvent.rrules.type,
			recurringEvent.rrules.weekdays
		);

		// Generate virtual instances from virtualStartDate to rangeEnd
		const virtualInstances: NodeRecurringEventInstance[] = [];
		let currentDate = virtualStartDate;

		while (currentDate <= rangeEnd && isOccurrenceWithinUntil(currentDate, recurringEvent.rrules.until)) {
			const filePath = this.generateNodeInstanceFilePath(recurringEvent, currentDate);
			virtualInstances.push({
				recurringEvent,
				instanceDate: currentDate,
				filePath,
				created: false,
			});
			currentDate = getNextOccurrence(currentDate, recurringEvent.rrules.type, recurringEvent.rrules.weekdays);
		}

		return virtualInstances;
	}

	private createVirtualEvent(occurrence: NodeRecurringEventInstance): CalendarEvent {
		const { recurringEvent, instanceDate } = occurrence;
		const { instanceStart, instanceEnd } = this.calculateInstanceTimes(recurringEvent, instanceDate);
		const isAllDay = recurringEvent.rrules.allDay;
		const start = toInternalISO(instanceStart);
		const { metadata } = recurringEvent;

		const baseEvent = {
			...eventDefaults(),
			id: `${recurringEvent.rRuleId}-${instanceDate.toISODate()}`,
			ref: { filePath: recurringEvent.sourceFilePath },
			title: recurringEvent.title,
			start: start,
			virtualKind: "recurring" as const,
			metadata: {
				...metadata,
				rruleId: recurringEvent.rRuleId,
				instanceDate: instanceDate.toISODate() ?? undefined,
			},
			meta: {
				...recurringEvent.frontmatter,
				rruleId: recurringEvent.rRuleId,
			},
		};

		return isAllDay
			? {
					...baseEvent,
					type: "allDay" as const,
					allDay: true,
				}
			: {
					...baseEvent,
					type: "timed" as const,
					end: instanceEnd ? toInternalISO(instanceEnd) : "",
					allDay: false,
				};
	}

	private calculateInstanceTimes(
		recurringEvent: NodeRecurringEvent,
		instanceDate: DateTime
	): { instanceStart: DateTime; instanceEnd: DateTime | null } {
		const { rrules } = recurringEvent;
		const sourceStart = getStartDateTime(rrules);
		const sourceEnd = rrules.allDay ? null : rrules.endTime;

		// `zone: "utc"` — the calendar day is the whole value for an all-day
		// series, and a device zone can lack the midnight it starts at
		// (America/Santiago springs forward at 24:00), which would move the
		// derived digits on that one device.
		const normalizedInstanceDate = rrules.allDay
			? DateTime.fromObject(
					{
						year: instanceDate.year,
						month: instanceDate.month,
						day: instanceDate.day,
					},
					{ zone: "utc" }
				)
			: instanceDate;

		const instanceStart = applySourceTimeToInstanceDate(normalizedInstanceDate, sourceStart);
		const instanceEnd = sourceEnd ? applySourceTimeToInstanceDate(normalizedInstanceDate, sourceEnd) : null;

		return { instanceStart, instanceEnd };
	}

	// ─── Public Query API ──────────────────────────────────────────

	getRecurringEventSeries(rruleId: string): RecurringEventSeries | null {
		const data = this.recurringEventsMap.get(rruleId);
		if (!data) return null;

		const instances = this.getPhysicalInstancesAsEvents(rruleId);

		if (data.recurringEvent) {
			const { title: sourceTitle, sourceFilePath, rrules, metadata } = data.recurringEvent;
			const rruleType = rrules.type;
			const rruleSpec = rrules.weekdays.join(", ");
			const sourceCategory = this.getCategoryColor(metadata.categories);
			return { sourceTitle, sourceFilePath, instances, rruleType, rruleSpec, sourceCategory };
		}

		// Source event not yet associated — fall back to physical instance metadata
		if (instances.length === 0) return null;

		const firstInstance = instances[0];
		return {
			sourceTitle: firstInstance.event.title,
			sourceFilePath: firstInstance.event.ref.filePath,
			instances,
		};
	}

	getInstanceCountByRRuleId(rruleId: string): number {
		return this.getPhysicalInstancesAsEvents(rruleId).length;
	}

	getPhysicalInstancesAsEvents(rruleId: string): Array<{
		event: CalendarEvent;
		instanceDate: DateTime;
	}> {
		const physicalInstances = this.getPhysicalInstancesByRRuleId(rruleId);

		return physicalInstances
			.map((instance) => {
				const event = this.eventStore?.getEventByPath(instance.filePath);
				return event ? { event, instanceDate: instance.instanceDate } : null;
			})
			.filter((result): result is { event: CalendarEvent; instanceDate: DateTime } => result !== null);
	}

	getPhysicalInstancesByRRuleId(rruleId: string): PhysicalInstance[] {
		const data = this.recurringEventsMap.get(rruleId);
		return data ? this.getPhysicalInstancesList(data.physicalInstances) : [];
	}

	private getCategoryColor(categories: string[] | undefined): string {
		if (!categories || categories.length === 0 || !this.categoryTracker) {
			return this.settings.defaultNodeColor;
		}

		const categoryColor = this.categoryTracker.getCategoriesWithColors().find((c) => c.name === categories[0])?.color;

		return categoryColor || this.settings.defaultNodeColor;
	}

	getRRuleIdForSourcePath(sourceFilePath: string): string | null {
		return this.sourceFileToRRuleId.get(sourceFilePath) ?? null;
	}

	getAllRRuleIds(): string[] {
		return Array.from(this.recurringEventsMap.keys());
	}

	getAllRecurringEvents(): NodeRecurringEvent[] {
		return Array.from(this.recurringEventsMap.values())
			.filter((data) => !!data.recurringEvent)
			.map((data) => data.recurringEvent as NodeRecurringEvent);
	}

	getEnabledRecurringEvents(): NodeRecurringEvent[] {
		return Array.from(this.recurringEventsMap.values())
			.filter((data) => data.recurringEvent && !data.recurringEvent.metadata.skip)
			.map((data) => data.recurringEvent as NodeRecurringEvent);
	}

	getDisabledRecurringEvents(): NodeRecurringEvent[] {
		return Array.from(this.recurringEventsMap.values())
			.filter((data) => data.recurringEvent?.metadata.skip)
			.map((data) => data.recurringEvent as NodeRecurringEvent);
	}

	setEventStore(eventStore: EventStore): void {
		this.eventStore = eventStore;
	}

	setCategoryTracker(categoryTracker: CategoryTracker): void {
		this.categoryTracker = categoryTracker;
	}

	async deleteAllPhysicalInstances(rruleId: string): Promise<number> {
		const data = this.recurringEventsMap.get(rruleId);
		if (!data) return 0;

		const physicalInstances = this.getPhysicalInstancesList(data.physicalInstances);
		const filePaths = physicalInstances.map((instance) => instance.filePath);
		await deleteFilesByPaths(this.app, filePaths, this.settings.fileConcurrencyLimit);

		for (const filePath of filePaths) {
			this.instanceFileToRRuleId.delete(filePath);
		}
		data.physicalInstances.clear();
		this.scheduleRefresh();
		return filePaths.length;
	}

	// ─── Utilities ────────────────────────────────────────────────

	private getPhysicalInstancesList(physicalInstances: Map<string, PhysicalInstance>): PhysicalInstance[] {
		return Array.from(physicalInstances.values());
	}
}

// ─── Extracted Pure Helpers ──────────────────────────────────────

interface InstanceFrontmatterContext {
	rRuleId: string;
	sourceLink: string | undefined;
	instanceStart: DateTime;
	instanceEnd: DateTime | null;
	allDay: boolean | undefined;
}

export function buildInstanceFrontmatter(
	sourceFrontmatter: Frontmatter,
	instanceDate: DateTime,
	settings: SingleCalendarConfig,
	ctx: InstanceFrontmatterContext
): Frontmatter {
	const excludeProps = getExcludedProps(settings, settings.excludedRecurringInstanceProps);
	const fm: Frontmatter = Object.fromEntries(
		Object.entries(sourceFrontmatter).filter(([key]) => !excludeProps.has(key))
	);

	fm[settings.rruleIdProp] = ctx.rRuleId;
	fm[settings.instanceDateProp] = instanceDate.toISODate();

	if (ctx.sourceLink) {
		fm[settings.sourceProp] = ctx.sourceLink;
	}

	if (ctx.allDay !== undefined) {
		fm[settings.allDayProp] = ctx.allDay;
	}

	const instanceStartISO = toInternalISO(ctx.instanceStart);
	const instanceEndISO = ctx.instanceEnd ? toInternalISO(ctx.instanceEnd) : undefined;
	if (instanceStartISO) {
		setEventBasics(fm, settings, {
			start: instanceStartISO,
			end: instanceEndISO,
			allDay: ctx.allDay,
		});
	}

	return fm;
}

/**
 * Marks past instances as Done at creation time when the setting is enabled.
 * Physical instances created by ensurePastInstances are always in the past;
 * setting Status here ensures they're correct immediately without relying on
 * the indexer (which may miss newly created files due to metadata cache delays).
 */
export function markInstanceStatusIfPast(
	frontmatter: Frontmatter,
	settings: SingleCalendarConfig,
	instanceStart: DateTime,
	instanceEnd: DateTime | null
): void {
	if (!settings.markPastInstancesAsDone || !settings.statusProperty) return;

	// "Past" is the instance's wall clock against the device's — the same test
	// `scanPastEventsForMarkDone` and `isEventPastFromFrontmatter` already make,
	// and the only one that survives instance times being anchored off the
	// device zone. Comparing instants asked whether the instance was over in
	// *its own* anchor, which is not the zone the user's day runs on.
	const now = DateTime.now();
	const isPast = instanceEnd
		? toInternalISO(instanceEnd) < toInternalISO(now)
		: (instanceStart.toISODate() ?? "") < now.toISODate();

	if (isPast && frontmatter[settings.statusProperty] !== settings.doneValue) {
		frontmatter[settings.statusProperty] = settings.doneValue;
	}
}
