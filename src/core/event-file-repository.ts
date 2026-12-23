import {
	applyFrontmatterPatch,
	deepEqualJsonLike,
	frontmatterFields,
	getTFileOrThrow,
	isFolderNote,
	OPEN_SYNC_GATE,
	replaceContentAfterFrontmatter,
	toSafeString,
	VaultTable,
	waitForFileCache,
	type FrontmatterDiff,
	type FrontmatterIntegrityStats,
	type FrontmatterPatch,
	type FrontmatterRepo,
	type SpanHandle,
	type SyncGate,
	type VaultRow,
	type VaultTableEvent,
	type VaultTableView,
} from "@real1ty/obsidian-plugins";
import { TFile, type App } from "obsidian";
import { BehaviorSubject, Subject, type Observable, type Subscription } from "rxjs";

import type { Frontmatter, SingleCalendarConfig } from "../types";
import type { CalendarEventSource, RecurringEventFound } from "../types/event-source";
import type { NodeRecurringEvent } from "../types/recurring";
import { PARSE_AFFECTING_KEYS, parseAffectingSettingsChanged } from "../utils/calendar/settings";
import { parseRRuleFromFrontmatter } from "../utils/dates/recurring";
import { ensureFileHasZettelId } from "../utils/events/file-naming";
import { parseEventMetadata } from "../utils/events/frontmatter";
import { buildCalendarTitleLink } from "../utils/events/naming";
import { deriveRRuleId, hasTimestamp } from "../utils/events/zettel-id";
import { enforceEventPropertyOrder, getOrderedPropertyNames } from "../utils/frontmatter/ordering";
import { shouldEventBeMarkedAsDone } from "../utils/frontmatter/predicates";
import type { DeviceRoleStore } from "./device-role-store";
import { createEventSchema } from "./event-schema";
import { allEventSources, EventSourceView, type EventSourceRows } from "./event-source-view";
import {
	addIntegrityStats,
	EMPTY_INTEGRITY_STATS,
	logFrontmatterIntegrityEvent,
} from "./frontmatter-integrity-reporting";
import { log } from "./logging";
import { MinimizedModalManager } from "./minimized-modal-manager";

export { PARSE_AFFECTING_KEYS, parseAffectingSettingsChanged };

/**
 * Namespace for the IndexedDB cache. One DB per plugin — isolated from other
 * plugins on the same origin. Bump {@link PRISMA_CACHE_SCHEMA_VERSION} when
 * the parsed event shape changes in a backwards-incompatible way.
 */
const PRISMA_CACHE_NAMESPACE = "prisma-calendar";
const PRISMA_CACHE_SCHEMA_VERSION = 2;

/**
 * Longest we wait for the metadata cache to catch up with a content-only
 * modify before minting a new rRuleId. The wait ends early on the file's
 * `changed` event; this is only the ceiling.
 */
const RRULE_ID_CACHE_CATCHUP_MS = 200;

export type FrontmatterSnapshot = {
	key: string;
	data: Frontmatter;
	content: string;
	filePath: string;
	/** Obsidian keeps TFile.path current through renames, so this reference
	 *  never goes stale — even if ZettelID assignment renames the file after
	 *  the snapshot was captured. */
	file: TFile;
};

type EventTable = VaultTable<Frontmatter>;

export class EventFileRepository implements CalendarEventSource, FrontmatterRepo<Frontmatter, FrontmatterSnapshot> {
	private table: EventTable;
	private settingsSub: Subscription | null = null;
	private readonly syncGateSub: Subscription;
	private tableSub: Subscription | null = null;
	private integritySub: Subscription | null = null;
	private indexingSpan: SpanHandle | null = null;
	/** Counters of tables a directory change retired, so the session total survives a rebuild. */
	private retiredIntegrityStats: FrontmatterIntegrityStats = { ...EMPTY_INTEGRITY_STATS };

	private settings: SingleCalendarConfig;
	private readonly recurringSubject = new Subject<RecurringEventFound>();
	private readonly indexingCompleteSubject = new BehaviorSubject<boolean>(false);

	/**
	 * Per-file queue to serialize processFrontMatter calls. Keyed by the `TFile`,
	 * not its path: Obsidian keeps `TFile.path` current through renames, so a
	 * write queued before a ZettelID rename still finds the note and still
	 * serializes against writes queued after it.
	 */
	private fmLocks = new Map<TFile, Promise<void>>();
	/** Tracks files currently being renamed for ZettelID to prevent re-entrant triggers */
	private zettelIdRenamesInFlight = new Set<string>();
	/**
	 * Background frontmatter writes (auto ZettelID, title sync, etc.) are deferred until after
	 * the initial scan completes. Writing during the cold-start scan triggers a cascade of
	 * file-modify events that block the calendar from rendering. They also wait for the sync gate:
	 * marking a stale note done edits a note another device may have renamed or deleted, and the
	 * sync tool then restores it as a duplicate. Files touched before both
	 * are queued here, and decided again from their current row when drained.
	 */
	private tableReady = false;
	private deferredBackgroundFiles = new Set<string>();

	/**
	 * The single side channel left beside the views: resolving a recurring
	 * source's series id may mint one and queue its write, so it runs here, after
	 * the row, rather than as a view predicate. See {@link RecurringEventFound}.
	 */
	public readonly recurringEvents$: Observable<RecurringEventFound>;
	public readonly indexingComplete$: Observable<boolean>;

	/**
	 * The vault boundary every downstream cache reads from. Each is a scoped
	 * `VaultTableView` over the same table, so consumers inherit `ready$` instead
	 * of tracking indexing completion themselves ([[decision-vaulttable-write-gate]]).
	 * Owned here because this class owns the table's lifecycle: a directory change
	 * rebuilds the table, and the views have to be rebound onto the replacement.
	 */
	public readonly trackedEvents: EventSourceView;
	public readonly untrackedEvents: EventSourceView;
	public readonly recurringSources: EventSourceView;
	public readonly physicalInstances: EventSourceView;
	/** Every note, for consumers whose identity for a note is not its date (sync state, the stopwatch). */
	public readonly allEvents: EventSourceRows;
	private readonly views: EventSourceView[];
	/** Views built elsewhere over this table — rebound on a rebuild, destroyed by their owner. */
	private readonly attachedViews: VaultTableView<Frontmatter>[] = [];

	constructor(
		readonly app: App,
		settingsStore: BehaviorSubject<SingleCalendarConfig>,
		private deviceRoleStore: Pick<DeviceRoleStore, "data"> | null,
		private readonly syncGate: SyncGate = OPEN_SYNC_GATE
	) {
		this.settings = settingsStore.value;
		this.table = this.createTable(this.settings);
		this.recurringEvents$ = this.recurringSubject.asObservable();
		this.indexingComplete$ = this.indexingCompleteSubject.asObservable();

		// The same resolution `tryParseRecurring` performs, minus its bounded wait for
		// the cache: an id the metadata cache already holds is adopted, otherwise the
		// path-derived id it will mint — and none on a read-only device, which mints nothing.
		const viewOptions = {
			resolvePendingSeriesId: (row: VaultRow<Frontmatter>): string | undefined =>
				toSafeString(this.app.metadataCache.getFileCache(row.file)?.frontmatter?.[this.settings.rruleIdProp]) ??
				(this.isReadOnly ? undefined : deriveRRuleId(row.file.path)),
		};
		this.trackedEvents = new EventSourceView(this.table, "tracked", settingsStore, viewOptions);
		this.untrackedEvents = new EventSourceView(this.table, "untracked", settingsStore, viewOptions);
		this.recurringSources = new EventSourceView(this.table, "recurringSource", settingsStore, viewOptions);
		this.physicalInstances = new EventSourceView(this.table, "physicalInstance", settingsStore, viewOptions);
		this.views = [this.trackedEvents, this.untrackedEvents, this.recurringSources, this.physicalInstances];
		this.allEvents = allEventSources(this.trackedEvents, this.untrackedEvents);

		this.syncGateSub = syncGate.open$.subscribe(() => {
			if (this.canWriteInBackground) this.drainDeferredBackgroundUpdates();
		});

		this.settingsSub = settingsStore.subscribe((newSettings) => {
			const prevSettings = this.settings;
			this.settings = newSettings;
			if (
				newSettings.directory !== this.table.directory ||
				newSettings.indexSubdirectories !== prevSettings.indexSubdirectories
			) {
				this.indexingCompleteSubject.next(false);
				log.info("indexing", "Re-indexing after a directory settings change", {
					directory: newSettings.directory,
					indexSubdirectories: newSettings.indexSubdirectories,
				});
				this.retiredIntegrityStats = addIntegrityStats(this.retiredIntegrityStats, this.table.integrity.stats);
				this.table.destroy();
				this.table = this.createTable(newSettings);
				this.rebindViews();
				this.wireTableEvents();
				this.table.start().catch((error: unknown) => {
					log.error("indexing", "Table start failed after a settings change", {
						directory: newSettings.directory,
						error,
					});
				});
			} else if (parseAffectingSettingsChanged(prevSettings, newSettings)) {
				this.reemitAllRows();
			}
		});
	}

	// ─── CalendarEventSource ─────────────────────────────────────

	/** True once the table's scan has settled — the precondition for every write. */
	get isWritable(): boolean {
		return this.table.isReady;
	}

	/** Throws while the table is not ready. Raw-write helpers call this first. */
	assertWritable(operation: string): void {
		this.table.assertWritable(operation);
	}

	async trashByPath(filePath: string): Promise<boolean> {
		this.assertWritable(`trash ${filePath}`);
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) return false;
		await this.app.fileManager.trashFile(file);
		return true;
	}

	async renameByPath(filePath: string, newPath: string): Promise<void> {
		this.assertWritable(`rename ${filePath}`);
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) throw new Error(`[EventFileRepository] File not found for rename: ${filePath}`);
		await this.table.rename(file, newPath);
	}

	/** True on a device the user set to read-only: automatic writers must perform nothing. */
	get isReadOnly(): boolean {
		return this.deviceRoleStore?.data.readOnly === true;
	}

	/** The index is complete and the vault has caught up with the other devices. */
	private get canWriteInBackground(): boolean {
		return this.tableReady && this.syncGate.isOpen;
	}

	/**
	 * Edits one note's frontmatter through the per-file queue: held until the
	 * table is ready, serialized per note, written in the deterministic property
	 * order, and skipped when the mutation would not change the file. For
	 * user-initiated edits; automatic writers use {@link automaticWriteFrontmatter}.
	 */
	async writeFrontmatter(filePath: string, mutate: (fm: Frontmatter) => void): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (file instanceof TFile) await this.enqueueFrontmatterWrite(file, mutate);
	}

	/**
	 * {@link writeFrontmatter} for an explicit edit, which always reaches the note:
	 * it may have changed on disk since the cache that check would read.
	 */
	async editFrontmatter(filePath: string, mutate: (fm: Frontmatter) => void): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (file instanceof TFile) await this.enqueueFrontmatterWrite(file, mutate, true);
	}

	async applyFrontmatterPatch(filePath: string, patch: FrontmatterPatch): Promise<FrontmatterPatch> {
		let inverse = frontmatterFields({});
		await this.editFrontmatter(filePath, (fm) => {
			inverse = applyFrontmatterPatch(patch, fm);
		});
		return inverse;
	}

	/** The note's frontmatter as it is on disk — what an undo snapshot needs, where a row can be behind. */
	async readFrontmatter(filePath: string): Promise<Frontmatter> {
		return this.table.readFrontmatter(getTFileOrThrow(this.app, filePath));
	}

	/** Makes `frontmatter` the note's whole frontmatter, dropping every property it does not name. */
	async replaceFrontmatter(filePath: string, frontmatter: Frontmatter): Promise<void> {
		await this.editFrontmatter(filePath, (fm) => {
			for (const key of Object.keys(fm)) Reflect.deleteProperty(fm, key);
			Object.assign(fm, frontmatter);
		});
	}

	async automaticApplyFrontmatterPatch(filePath: string, patch: FrontmatterPatch): Promise<void> {
		await this.automaticWriteFrontmatter(filePath, (fm) => {
			applyFrontmatterPatch(patch, fm);
		});
	}

	/**
	 * {@link writeFrontmatter} for writes the plugin performs without a user
	 * gesture (mark-done, sort date, notifications, propagation, stopwatch):
	 * additionally a no-op on a read-only device, so the flag is honoured in one
	 * place instead of at every call site.
	 */
	async automaticWriteFrontmatter(filePath: string, mutate: (fm: Frontmatter) => void): Promise<void> {
		if (this.isReadOnly) return;
		await this.writeFrontmatter(filePath, mutate);
	}

	/** Skipped while the vault is behind the other devices; the periodic scan asks again. */
	async markFileAsDone(filePath: string): Promise<void> {
		if (!this.syncGate.isOpen) return;
		try {
			await this.automaticWriteFrontmatter(filePath, (fm: Frontmatter) => {
				fm[this.settings.statusProperty] = this.settings.doneValue;
			});
		} catch (error) {
			log.error("indexing", "Failed to mark event as done", { filePath, error });
		}
	}

	/** True while the table's scan runs; a {@link resync} in this window joins it. */
	get isScanning(): boolean {
		return this.table.isScanning;
	}

	resync(): void {
		if (this.table.isScanning) return;
		this.indexingCompleteSubject.next(false);
		this.table.resync();
	}

	async createNote(create: () => Promise<TFile>): Promise<TFile> {
		return this.table.writeNote(create);
	}

	/** The underlying VaultTable — use for creating VaultTableViews or direct access */
	getTable(): EventTable {
		return this.table;
	}

	// ─── Row-level access ────────────────────────────────────────

	getRow(key: string): VaultRow<Frontmatter> | undefined {
		return this.table.get(key);
	}

	getRowByPath(filePath: string): VaultRow<Frontmatter> | undefined {
		return this.getRow(this.toKey(filePath));
	}

	getAllRows(): ReadonlyArray<VaultRow<Frontmatter>> {
		return this.table.toArray();
	}

	has(key: string): boolean {
		return this.table.has(key);
	}

	// ─── Path resolution ─────────────────────────────────────────

	toKey(filePath: string): string {
		return this.table.toRowKey(filePath);
	}

	getByPath(filePath: string): Frontmatter | undefined {
		return this.table.get(this.toKey(filePath))?.data;
	}

	// ─── CRUD ────────────────────────────────────────────────────

	async create(fileName: string, data: Frontmatter, content?: string): Promise<VaultRow<Frontmatter>> {
		return this.table.create({ fileName, data, ...(content !== undefined ? { content } : {}) });
	}

	async update(key: string, patch: Partial<Frontmatter>): Promise<VaultRow<Frontmatter>> {
		return this.table.update(key, patch);
	}

	async updateByPath(filePath: string, patch: Partial<Frontmatter>): Promise<VaultRow<Frontmatter>> {
		return this.update(this.toKey(filePath), patch);
	}

	async delete(key: string): Promise<void> {
		await this.table.delete(key);
	}

	async deleteByPath(filePath: string): Promise<void> {
		return this.delete(this.toKey(filePath));
	}

	// ─── Frontmatter operations ──────────────────────────────────

	/**
	 * Applies an updater function to the file's frontmatter.
	 * Uses table.replace() (not table.update()) so property deletions in the
	 * updater are properly reflected — update() merges partials and would
	 * resurrect deleted keys from existing data.
	 */
	async updateFrontmatterByPath(filePath: string, updater: (fm: Frontmatter) => void): Promise<Frontmatter> {
		const key = this.toKey(filePath);
		const existing = this.table.get(key);
		if (!existing) throw new Error(`Event file not found: ${key}`);
		const updated = { ...existing.data };
		updater(updated);
		const row = await this.table.replace(key, updated);
		return row.data;
	}

	/** Replaces a note body without routing arbitrary content through the event index. */
	async replaceBodyByPath(filePath: string, body: string): Promise<void> {
		const row = this.table.get(this.toKey(filePath));
		if (!row) throw new Error(`Event file not found: ${filePath}`);
		await this.table.writeNote(async () => {
			await this.app.vault.process(row.file, (current) => replaceContentAfterFrontmatter(current, body));
			return row.file;
		});
	}

	async snapshotByPath(filePath: string): Promise<FrontmatterSnapshot> {
		const key = this.toKey(filePath);
		const row = this.table.get(key);
		if (!row) throw new Error(`Event file not found: ${key}`);
		const rawContent = await this.app.vault.read(row.file);
		return {
			key,
			data: { ...row.data },
			content: rawContent,
			filePath: row.filePath,
			file: row.file,
		};
	}

	async restoreSnapshot(snapshot: FrontmatterSnapshot): Promise<void> {
		this.assertWritable(`restore ${snapshot.filePath}`);
		// snapshot.file.path stays current through renames; snapshot.filePath
		// is the path at capture time (used as fallback for deleted files).
		const currentPath = snapshot.file.path;
		const file = this.app.vault.getAbstractFileByPath(currentPath);
		await this.table.writeNote(async () => {
			if (!(file instanceof TFile)) return this.app.vault.create(snapshot.filePath, snapshot.content);
			await this.app.vault.modify(file, snapshot.content);
			return file;
		});
	}

	// ─── Lifecycle ───────────────────────────────────────────────

	async start(): Promise<void> {
		this.indexingSpan?.end();
		const scanSpan = log.startSpan("indexing", "prisma.indexing.scan", {
			attributes: {
				directory: this.settings.directory,
				indexSubdirectories: this.settings.indexSubdirectories,
			},
		});
		this.indexingSpan = scanSpan;
		scanSpan.info("Starting the event table scan", {
			directory: this.settings.directory,
			indexSubdirectories: this.settings.indexSubdirectories,
		});
		this.wireTableEvents();
		try {
			await this.table.start();
		} catch (error) {
			scanSpan.recordException(error);
			scanSpan.end();
			if (this.indexingSpan === scanSpan) this.indexingSpan = null;
			throw error;
		}
	}

	async waitUntilReady(): Promise<void> {
		await this.table.waitUntilReady();
	}

	detachSettingsSubscription(): void {
		this.settingsSub?.unsubscribe();
		this.settingsSub = null;
	}

	destroy(): void {
		this.indexingSpan?.end();
		this.indexingSpan = null;
		this.detachSettingsSubscription();
		this.syncGateSub.unsubscribe();
		this.tableSub?.unsubscribe();
		this.tableSub = null;
		this.integritySub?.unsubscribe();
		this.integritySub = null;
		for (const view of this.views) view.destroy();
		this.table.destroy();
		this.recurringSubject.complete();
		this.indexingCompleteSubject.complete();
	}

	/** Duplicate-key repairs across every table this repository has run this session. */
	get integrityStats(): FrontmatterIntegrityStats {
		return addIntegrityStats(this.retiredIntegrityStats, this.table.integrity.stats);
	}

	/**
	 * Points every view at the table that replaced the one just destroyed. A
	 * subclass that injects its own table (the test double) calls this too.
	 */
	protected rebindViews(): void {
		for (const view of [...this.views, ...this.attachedViews]) view.rebind(this.table);
	}

	/**
	 * Keeps a view someone else built over {@link getTable} following the table
	 * across a directory change. Without it the view listens to the destroyed
	 * table and silently stops updating until a reload.
	 */
	attachView(view: VaultTableView<Frontmatter>): void {
		this.attachedViews.push(view);
	}

	/**
	 * Re-runs the parser over every in-memory row so a parse-affecting settings
	 * change (a property remap, a filter edit) takes effect without an Obsidian
	 * reload. Metadata-only — reuses the rows already in the table rather than
	 * re-reading from disk. Each row re-emits the same event type
	 * (`file-changed` / `untracked-file-changed`) it would on a normal edit, so
	 * the two stores cross-invalidate correctly when a note crosses the
	 * tracked/untracked boundary under the new mapping.
	 */
	private reemitAllRows(): void {
		for (const row of this.table.toArray()) {
			void this.processRow(row, undefined, undefined).catch((error: unknown) => {
				log.error("indexing", "Failed to re-emit a row after a settings change", { filePath: row.filePath, error });
			});
		}
	}

	// ─── VaultTable Event Bridge ─────────────────────────────────

	private wireTableEvents(): void {
		this.tableSub?.unsubscribe();
		this.tableReady = false;
		this.deferredBackgroundFiles.clear();

		// `subscribeAsync` registers the handler with the table's in-flight tracker so
		// `ready$` holds its `true` signal until every initial-scan handler has settled.
		// Without it, downstream consumers (e.g. RecurringEventManager.ensurePhysicalInstances)
		// would run their post-indexing work against a partial map of file state and
		// fabricate duplicate physical recurring instances.
		this.tableSub = this.table.subscribeAsync((event) => this.handleTableEvent(event));

		this.integritySub?.unsubscribe();
		this.integritySub = this.table.integrity.events$.subscribe(logFrontmatterIntegrityEvent);

		this.table.ready$.subscribe((ready) => {
			if (ready) {
				if (!this.tableReady) {
					this.tableReady = true;
					const rows = this.table.toArray().length;
					const scanSpan = this.indexingSpan;
					this.indexingSpan = null;
					if (scanSpan) {
						scanSpan.setAttribute("rows", rows);
						scanSpan.info("Initial scan complete", {
							directory: this.settings.directory,
							rows,
							deferredBackgroundUpdates: this.deferredBackgroundFiles.size,
						});
						scanSpan.end();
					} else {
						log.info("indexing", "Initial scan complete", {
							directory: this.settings.directory,
							rows,
							deferredBackgroundUpdates: this.deferredBackgroundFiles.size,
						});
					}
					if (this.canWriteInBackground) this.drainDeferredBackgroundUpdates();
				}
				this.indexingCompleteSubject.next(true);
			}
		});
	}

	private async handleTableEvent(event: VaultTableEvent<Frontmatter>): Promise<void> {
		switch (event.type) {
			case "row-created": {
				await this.processRow(event.row, undefined, undefined, event.oldPath);
				break;
			}
			case "row-updated": {
				await this.processRow(event.newRow, event.oldRow.data, event.diff, event.oldPath);
				break;
			}
		}
	}

	/**
	 * The per-row work that is not a projection: recurring detection (which may
	 * mint and queue a series id) and the background normalisation writes. Row
	 * projection itself belongs to the views.
	 */
	private async processRow(
		row: VaultRow<Frontmatter>,
		oldFrontmatter: Frontmatter | undefined,
		frontmatterDiff: FrontmatterDiff | undefined,
		oldPath?: string
	): Promise<void> {
		// Always add recurring events even if skipped - this allows navigation
		// to source from physical instances and viewing recurring event lists.
		// The RecurringEventManager will check skip property and not generate new instances.
		const table = this.table;
		const recurring = await this.tryParseRecurring(row);
		// A directory change replaced the table meanwhile: this row's series left with it.
		if (this.table !== table) return;
		if (recurring) {
			this.recurringSubject.next({
				filePath: row.filePath,
				recurringEvent: recurring,
				...(oldFrontmatter ? { oldFrontmatter } : {}),
				...(frontmatterDiff ? { frontmatterDiff } : {}),
				...(oldPath !== undefined ? { oldPath } : {}),
			});
		}

		if (this.canWriteInBackground) {
			const isUntracked = !row.data[this.settings.startDateProp] && !row.data[this.settings.startDayProp];
			this.runBackgroundUpdates(row.file, row.data, isUntracked);
		} else {
			this.deferredBackgroundFiles.add(row.filePath);
		}
	}

	// ─── Recurring Event Detection ───────────────────────────────

	/**
	 * Never awaited. `tryParseRecurring` runs inside a table event handler that
	 * the readiness barrier tracks, and the frontmatter queue holds writes until
	 * the table is ready — awaiting the write here would make readiness wait on
	 * a handler that waits on readiness, and the plugin would never start. The
	 * generated id is already in the event being emitted; the disk write lands
	 * once the scan settles.
	 */
	private queueRRuleIdWrite(row: VaultRow<Frontmatter>, rRuleId: string): void {
		void this.enqueueFrontmatterWrite(row.file, (fm: Frontmatter) => {
			fm[this.settings.rruleIdProp] = rRuleId;
		}).catch((error: unknown) => {
			log.error("indexing", "Failed to write the recurring series id", { filePath: row.filePath, error });
		});
	}

	private async tryParseRecurring(row: VaultRow<Frontmatter>): Promise<NodeRecurringEvent | null> {
		const frontmatter = row.data;
		const rrules = parseRRuleFromFrontmatter(frontmatter, this.settings);
		if (!rrules) return null;

		let rRuleId = toSafeString(frontmatter[this.settings.rruleIdProp]);
		const frontmatterCopy = { ...frontmatter };
		// An id that changed on disk is adopted as-is (RecurringEventManager migrates
		// the instances). Writing the previous id back looked like a safety net but
		// was anti-convergent: after a sync conflict picked the other device's id,
		// each device "restored" its own and the note ping-ponged forever.

		if (!rRuleId) {
			// vault.on("modify") fires BEFORE the metadata cache updates, so the rRuleId
			// might already exist on disk but not be in the cache yet. Wait for the
			// cache's next `changed` for this file (bounded, since a `changed`-sourced
			// event has no follow-up) before deciding to generate a new ID — prevents
			// duplicates. `afterChange` is load-bearing: the cache exists but is stale.
			const freshCache = await waitForFileCache(this.app, row.file, {
				afterChange: true,
				timeoutMs: RRULE_ID_CACHE_CATCHUP_MS,
			});
			const cachedId = toSafeString(freshCache?.frontmatter?.[this.settings.rruleIdProp]);

			if (cachedId) {
				rRuleId = cachedId;
			} else if (this.deviceRoleStore?.data.readOnly) {
				// In readOnly mode we can't write an rRuleId — skip this recurring event entirely.
				// Without a stable ID, instances can't be deduplicated across reloads.
				return null;
			} else {
				rRuleId = deriveRRuleId(row.file.path);
				this.queueRRuleIdWrite(row, rRuleId);
			}
		}

		frontmatterCopy[this.settings.rruleIdProp] = rRuleId;
		const metadata = parseEventMetadata(frontmatterCopy, this.settings);

		// Defer content reading - we'll read it lazily when needed
		// This avoids blocking I/O during the initial scan
		return {
			sourceFilePath: row.filePath,
			title: row.file.basename,
			rRuleId,
			rrules,
			frontmatter: frontmatterCopy,
			metadata,
			content: undefined, // Empty initially - will be loaded on-demand by RecurringEventManager
		};
	}

	// ─── Background File Updates ─────────────────────────────────

	private runBackgroundUpdates(file: TFile, frontmatter: Frontmatter, isUntracked: boolean): void {
		// Auto-assign ZettelID: fire-and-forget. The rename triggers a new
		// event cycle with the updated path, so we don't need to await or update state here.
		void this.autoAssignZettelId(file, isUntracked, frontmatter).catch((error: unknown) => {
			log.error("indexing", "Auto-assigning a ZettelID failed", { filePath: file.path, error });
		});
		void this.applyBackgroundFrontmatterUpdates(file, frontmatter, isUntracked).catch((error: unknown) => {
			log.error("indexing", "Background frontmatter update failed", { filePath: file.path, error });
		});
	}

	private drainDeferredBackgroundUpdates(): void {
		const paths = Array.from(this.deferredBackgroundFiles);
		this.deferredBackgroundFiles.clear();
		const settings = this.settings;
		for (const path of paths) {
			const row = this.table.get(this.toKey(path));
			if (!row) continue;
			const isUntracked = !row.data[settings.startDateProp] && !row.data[settings.startDayProp];
			this.runBackgroundUpdates(row.file, row.data, isUntracked);
		}
	}

	private async applyBackgroundFrontmatterUpdates(
		file: TFile,
		frontmatter: Frontmatter,
		isUntracked: boolean
	): Promise<void> {
		if (this.deviceRoleStore?.data.readOnly) return;

		const settings = this.settings;
		const { calendarTitleProp, sortDateProp, statusProperty, doneValue } = settings;

		const titleLink = buildCalendarTitleLink(file.path);
		const needsTitleUpdate = !!calendarTitleProp && frontmatter[calendarTitleProp] !== titleLink;
		const needsSortDateCleanup = isUntracked && !!sortDateProp && sortDateProp in frontmatter;
		const needsMarkAsDone =
			!isUntracked &&
			shouldEventBeMarkedAsDone(frontmatter, settings) &&
			!MinimizedModalManager.isSessionNote(file.path);

		if (!needsTitleUpdate && !needsSortDateCleanup && !needsMarkAsDone) return;

		await this.enqueueFrontmatterWrite(file, (fm: Frontmatter) => {
			if (needsTitleUpdate) fm[calendarTitleProp] = titleLink;
			if (needsSortDateCleanup) Reflect.deleteProperty(fm, sortDateProp);
			if (needsMarkAsDone) fm[statusProperty] = doneValue;
		});
	}

	/**
	 * Auto-assigns a ZettelID to a file if the setting is enabled and the file doesn't have one.
	 * Uses a Set to track in-flight renames and prevent re-entrant triggers from the rename event.
	 * @param isUntracked - true if the file has no date/time properties (untracked event)
	 */
	private async autoAssignZettelId(file: TFile, isUntracked: boolean, frontmatter?: Frontmatter): Promise<void> {
		const mode = this.settings.autoAssignZettelId;
		if (mode === "disabled") return;
		if (mode === "calendarEvents" && isUntracked) return;
		if (this.deviceRoleStore?.data.readOnly) return;
		if (hasTimestamp(file.basename)) return;
		if (isFolderNote(file.path)) return;
		// Prevent re-entrant renames: if we're already renaming this file (by original path),
		// skip. Also check the current path in case the event arrives after rename started.
		if (this.zettelIdRenamesInFlight.has(file.path)) return;

		this.zettelIdRenamesInFlight.add(file.path);
		try {
			await ensureFileHasZettelId(this, file, this.settings, frontmatter);
		} catch (error) {
			log.error("indexing", "Failed to rename the note with a ZettelID", { filePath: file.path, error });
		} finally {
			this.zettelIdRenamesInFlight.delete(file.path);
		}
	}

	// ─── Utilities ───────────────────────────────────────────────

	/**
	 * Serialize processFrontMatter calls per file to prevent interleaving writes
	 * and suppress the resulting file-changed events from our own writebacks.
	 *
	 * Queued writes can outlive the file: background updates on a freshly-created
	 * event race with the user undoing the create (or any other delete). When the
	 * queued write finally dequeues, the TFile is stale and processFrontMatter
	 * throws ENOENT. Re-resolve the path at dequeue time and no-op if the file is
	 * gone — the deletion already rendered the write moot.
	 *
	 * This is the one write path that *defers* rather than refuses while the
	 * table is not ready: everything queued here is an idempotent normalisation
	 * of a single file's own frontmatter (ZettelID, title link, rRuleId,
	 * mark-done), never a decision that depends on the rest of the index, so
	 * holding it until the scan settles is safe — and the deferral is what lets
	 * the scan itself queue them. Decisions that *do* depend on the index go
	 * through the table's gated CRUD or {@link trashByPath} / {@link renameByPath},
	 * which throw instead.
	 */
	private enqueueFrontmatterWrite(file: TFile, fn: (fm: Frontmatter) => void, skipCachedCheck = false): Promise<void> {
		const prev = this.fmLocks.get(file) ?? Promise.resolve();
		// A rejected `prev` would skip `.then` for every downstream write, silently
		// no-opping the rest of the queue. The lock map holds a rejection-proof
		// `chain`; callers still observe rejections via `result`.
		const result = prev
			.catch(() => {})
			.then(async () => {
				// Synchronous check first: awaiting an already-ready table would add a
				// microtask the race tests pin against.
				if (!this.table.isReady) await this.table.waitUntilReady();
				// `file.path` is the note's current path even if it was renamed while
				// queued; a note that no longer resolves was deleted meanwhile.
				const current = this.app.vault.getAbstractFileByPath(file.path);
				if (!(current instanceof TFile)) return;
				// Explicit edits must inspect disk even when the cache already holds the
				// requested value; the note can have changed before its cache refresh.
				if (!skipCachedCheck && !this.wouldChangeFrontmatter(current, fn)) return;
				try {
					await this.table.editFrontmatter(current, fn);
				} catch (err: unknown) {
					if (err instanceof Error && err.message.includes("ENOENT")) return;
					throw err;
				}
			});
		const chain: Promise<void> = result
			.catch(() => {})
			.finally(() => {
				if (this.fmLocks.get(file) === chain) this.fmLocks.delete(file);
			});
		this.fmLocks.set(file, chain);
		return result;
	}

	/**
	 * The idempotence guard: a queued write that would leave the note byte-for-
	 * byte as it is (same keys, same values, same order) is dropped. The value
	 * may already be there because another device wrote it and the file synced
	 * in between, or because two callers queued the same normalisation; either
	 * way a rewrite would only bump the mtime and hand the sync tool a no-op
	 * change. Decided against the metadata cache; without a cache entry the
	 * write proceeds.
	 */
	private wouldChangeFrontmatter(file: TFile, fn: (fm: Frontmatter) => void): boolean {
		const cached = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!cached) return true;
		const before: Frontmatter = {};
		for (const key of Object.keys(cached)) {
			if (key !== "position") before[key] = cached[key];
		}
		const after: Frontmatter = { ...before };
		fn(after);
		enforceEventPropertyOrder(after, this.settings);
		const beforeKeys = Object.keys(before);
		const afterKeys = Object.keys(after);
		if (beforeKeys.length !== afterKeys.length) return true;
		if (beforeKeys.some((key, i) => key !== afterKeys[i])) return true;
		return !deepEqualJsonLike(before, after);
	}

	protected createTable(settings: SingleCalendarConfig): EventTable {
		return new VaultTable({
			app: this.app,
			directory: settings.directory,
			schema: createEventSchema(),
			invalidStrategy: "skip",
			debounceMs: 100,
			emitCrudEvents: true,
			recursive: settings.indexSubdirectories,
			propertyOrder: () => getOrderedPropertyNames(this.settings),
			automaticRepair: () => !this.isReadOnly,
			onIndexFailure: (filePath, error) => {
				log.warn("indexing", "Could not index a written note directly; waiting for Obsidian's indexer", {
					filePath,
					error,
				});
			},
			persistence: {
				namespace: PRISMA_CACHE_NAMESPACE,
				schemaVersion: PRISMA_CACHE_SCHEMA_VERSION,
			},
		});
	}
}
