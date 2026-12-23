import type { App, TFile } from "obsidian";
import { BehaviorSubject, filter, firstValueFrom, Subject, take, type Observable, type Subscription } from "rxjs";

import { AsyncBarrier } from "../../utils/async/async-barrier";
import { deepEqualJsonLike } from "../../utils/deep-equal";
import { CommandManager } from "../commands/command-manager";
import type { HistoryEntry } from "../commands/history-entry";
import { createOperationNotifier, type OperationNotifier } from "../commands/operation-notice";
import type { Repository } from "../data-access/repository";
import {
	extractFileName,
	extractRelativePath,
	getFolderPath,
	isDirectChildOrFolderNote,
	isFileInConfiguredDirectory,
	toDisplayLink,
} from "../file/file";
import { ensureDirectory, extractContentAfterFrontmatter } from "../file/file-utils";
import { createFileAtPathAtomic, guardFromTemplater } from "../file/templater";
import { compareFrontmatter } from "../frontmatter/frontmatter-diff";
import { correctFrontmatter, deleteInvalidFile } from "../frontmatter/frontmatter-repair";
import {
	bodyAfterFrontmatter,
	createFileContentWithFrontmatter,
	parseFileContent,
} from "../frontmatter/frontmatter-serialization";
import { enforcePropertyOrder } from "../frontmatter/property-order";
import { Indexer, type IndexerConfig, type IndexerEvent } from "../indexer";
import type { SerializableSchema } from "./create-mapped-schema";
import { FrontmatterIntegrityGuard } from "./frontmatter-integrity-guard";
import { PersistentTableCache, type IdbFactory, type PersistenceConfig, type PersistentEntry } from "./persistence";
import { ReadableTableMixin } from "./readable-table";
import {
	HISTORY_MAX_SIZE,
	HISTORY_SHOW_NOTICES,
	type AnyVaultTableDef,
	type InsertVaultRow,
	type InvalidStrategy,
	type NodeType,
	type VaultRow,
	type VaultTableConfig,
	type VaultTableDef,
	type VaultTableDefMap,
	type VaultTableEvent,
	type VaultTableHistoryConfig,
	type VaultTableOperation,
	type VaultTableOperationNoticeConfig,
} from "./types";
import {
	CreateRowCommand,
	DeleteRowCommand,
	ReplaceRowCommand,
	UpdateContentRowCommand,
	UpdateRowCommand,
	UpsertRowCommand,
	type CommandWithResult,
	type VaultTableOps,
} from "./vault-table-commands";
import { VaultTableQuery } from "./vault-table-query";
import type { SortField } from "./zod-filter-sort";

const FRONTMATTER_BLOCK = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

type ResolveChildRelations<T extends VaultTableDefMap> = {
	[K in keyof T]: T[K] extends VaultTableDef<infer D, infer S, infer C> ? VaultTable<D, S, C> : never;
};

export type RowRelations<T extends VaultTableDefMap> = ResolveChildRelations<T>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the "no children declared" default; Record<string, never> would reject every concrete child map
export type VaultTableRow<TData, TChildren extends VaultTableDefMap = {}> = VaultRow<TData> & {
	relations: RowRelations<TChildren>;
};

/**
 * A table instance with its generics erased, for collections that hold
 * heterogeneous tables (child caches, relation maps). Erasing to `unknown` is
 * sound for the same reason as {@link AnyVaultTableDef}: the schema is
 * covariant, and every `TData`-contravariant member (CRUD signatures, ops) is
 * method-syntax and therefore bivariant. Callers recover the real type through
 * `RowRelations<TChildren>` when the relation is read.
 */
export type AnyVaultTable = VaultTable<unknown, SerializableSchema<unknown>, VaultTableDefMap>;

/**
 * Thrown by every mutating {@link VaultTable} entry point while the table's
 * scan has not settled. A write at that point would persist a decision made on
 * a partial view of the vault — the root of every startup duplicate-note
 * report — so it is refused rather than queued.
 */
export class VaultTableNotReadyError extends Error {
	constructor(
		readonly directory: string,
		readonly operation: string
	) {
		super(
			`VaultTable "${directory}" is not ready: refused ${operation}. Await table.waitUntilReady() (or ready$) before writing.`
		);
		this.name = "VaultTableNotReadyError";
	}
}

export class VaultTable<
	TData,
	TSchema extends SerializableSchema<TData> = SerializableSchema<TData>,
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the "no children declared" default; Record<string, never> would reject every concrete child map
	TChildren extends VaultTableDefMap = {},
> extends ReadableTableMixin<TData> {
	readonly app: App;
	readonly directory: string;
	private readonly schema: TSchema;
	private readonly invalidStrategy: InvalidStrategy;
	private readonly nodeType: NodeType;
	private readonly recursive: boolean;
	private readonly fileNameFilter?: (fileName: string) => boolean;
	private readonly filePathResolver: (directory: string, fileName: string) => string;
	private readonly childDefs: TChildren | undefined;
	private readonly emitCrudEvents: boolean;
	private readonly propertyOrder: (() => readonly string[]) | undefined;
	private readonly automaticRepair: () => boolean;
	private readonly onIndexFailure: ((filePath: string, error: unknown) => void) | undefined;
	private templatePath: string | undefined;
	private parentLink: { property: string; displayLink: string } | undefined;

	private readonly indexer: Indexer;
	private readonly indexerConfigStore: BehaviorSubject<IndexerConfig>;
	private indexerSub: Subscription | null = null;
	private readySub: Subscription | null = null;
	private integritySubs: Subscription[] = [];
	/** Unreadable notes the indexer met before `ready$` — repaired once the table may write. */
	private readonly pendingIntegrityRepairs = new Map<string, TFile>();
	private scanInFlight = false;

	private readonly rowByFileName = new Map<string, VaultRow<TData>>();
	private rows: VaultRow<TData>[] = [];
	private rowsDirty = false;

	private readonly persistenceConfig: PersistenceConfig | undefined;
	private readonly persistenceIdbFactory: IdbFactory | undefined;
	private persistentCache: PersistentTableCache<TData> | null = null;
	private hydratedByPath: Map<string, PersistentEntry<TData>> | null = null;
	// Keyed by path, holding heterogeneous child tables whose TData differs per key —
	// hence the erased `AnyVaultTable` element type.
	private readonly childCacheByPath = new Map<string, Map<string, AnyVaultTable>>();

	private readonly commandManager: CommandManager | null;
	private readonly operationNotices: { config: VaultTableOperationNoticeConfig; notify: OperationNotifier } | null;
	private readonly ops: VaultTableOps<TData>;
	/**
	 * Per-row write chains. Every mutation of one row runs after the previous
	 * mutation of that row has settled, so a second writer always observes the
	 * first writer's row (a concurrent `create` of the same key fails on the
	 * in-memory check instead of racing `vault.create`; a concurrent `update`
	 * merges onto the updated row instead of a stale snapshot). Different rows
	 * never wait on each other. Entries are dropped once a chain drains.
	 */
	private readonly rowWriteChains = new Map<string, Promise<unknown>>();
	/**
	 * Bumped on every delete of a path. A row build that started before the
	 * delete (its `cachedRead` still pending) compares generations after the
	 * await and drops itself instead of resurrecting the deleted row.
	 */
	private readonly deletionGeneration = new Map<string, number>();

	private readonly eventsSubject = new Subject<VaultTableEvent<TData>>();
	private readonly readySubject = new BehaviorSubject<boolean>(false);
	/**
	 * Tracks pending async work — both VaultTable's own row-build promises
	 * (one per indexer event) and any external async handlers registered via
	 * {@link subscribeAsync}. `ready$` holds its `true` signal until the barrier
	 * drains, so the index is only declared "ready" once every initial-scan
	 * row has been built AND propagated through every subscribed async handler.
	 */
	private readonly asyncWork = new AsyncBarrier();

	public readonly events$: Observable<VaultTableEvent<TData>>;
	public readonly ready$: Observable<boolean>;
	/** Duplicate-key repair for this table's notes, with its events and counters. See [[decision-vaulttable-frontmatter-integrity]]. */
	public readonly integrity: FrontmatterIntegrityGuard;

	constructor(config: VaultTableConfig<TData, TSchema, TChildren>) {
		super();
		this.app = config.app;
		this.directory = config.directory;
		this.schema = config.schema;
		this.invalidStrategy = config.invalidStrategy ?? "skip";
		this.nodeType = config.nodeType ?? "files";
		this.recursive = config.recursive ?? false;
		if (config.fileNameFilter !== undefined) this.fileNameFilter = config.fileNameFilter;
		this.filePathResolver = config.filePathResolver ?? ((dir, name) => `${dir}/${name}.md`);

		this.childDefs = config.children;
		this.emitCrudEvents = config.emitCrudEvents ?? false;
		this.propertyOrder = config.propertyOrder;
		this.automaticRepair = config.automaticRepair ?? (() => true);
		this.onIndexFailure = config.onIndexFailure;
		this.templatePath = config.templatePath;

		this.commandManager = this.buildCommandManager(config.history);
		this.operationNotices = this.buildOperationNotices(config.history);
		this.ops = {
			create: (insert) => this.doCreate(insert),
			update: (key, data) => this.doUpdate(key, data),
			replace: (key, data) => this.doReplace(key, data),
			updateContent: (key, content) => this.doUpdateContent(key, content),
			delete: (key) => this.doDelete(key),
			get: (key) => this.rowByFileName.get(key),
			has: (key) => this.rowByFileName.has(key),
			readFileContent: (key) => this.doReadFileContent(key),
			restoreFile: (filePath, rawContent, data, bodyContent) =>
				this.doRestoreFile(filePath, rawContent, data, bodyContent),
		};

		this.events$ = this.eventsSubject.asObservable();
		this.ready$ = this.readySubject.asObservable();

		const includeFile = this.buildIncludeFile();
		this.indexerConfigStore = new BehaviorSubject<IndexerConfig>({
			includeFile,
			...(config.debounceMs !== undefined ? { debounceMs: config.debounceMs } : {}),
			...(config.preloadedFiles !== undefined ? { preloadedFiles: config.preloadedFiles } : {}),
			directoryPrefix: config.directory,
		});

		this.indexer = new Indexer(this.app, this.indexerConfigStore);
		this.integrity = new FrontmatterIntegrityGuard(this.app, { propertyOrder: () => this.propertyOrder?.() });

		this.persistenceConfig = config.persistence;
		this.persistenceIdbFactory = config.persistenceIdbFactory;
	}

	// =========================================================================
	// ReadableTableMixin — abstract method implementations
	// =========================================================================

	protected getRowById(): ReadonlyMap<string, VaultRow<TData>> {
		return this.rowByFileName;
	}

	protected getRows(): ReadonlyArray<VaultRow<TData>> {
		if (this.rowsDirty) {
			this.rows = Array.from(this.rowByFileName.values());
			this.rowsDirty = false;
		}
		return this.rows;
	}

	private buildCommandManager(history: VaultTableHistoryConfig | undefined): CommandManager | null {
		if (!history) return null;
		if (history.commandManager) return history.commandManager;
		return new CommandManager({
			maxHistorySize: history.maxSize ?? HISTORY_MAX_SIZE,
			showNotices: history.showNotices ?? HISTORY_SHOW_NOTICES,
		});
	}

	private buildOperationNotices(
		history: VaultTableHistoryConfig | undefined
	): { config: VaultTableOperationNoticeConfig; notify: OperationNotifier } | null {
		const config = history?.operationNotices;
		if (!config) return null;
		const notify = createOperationNotifier({
			enabled: config.enabled ?? (() => true),
			show: config.show,
			openFile: config.openFile ?? ((filePath) => void this.app.workspace.openLinkText(filePath, "", "tab")),
			...(config.openHistory && { openHistory: config.openHistory }),
			...(config.labels && { labels: config.labels }),
		});
		return { config, notify };
	}

	private announce(operation: VaultTableOperation, filePath: string, entry: HistoryEntry): void {
		if (!this.operationNotices) return;
		const message = this.operationNotices.config.describe(operation, filePath);
		if (message === null) return;
		this.operationNotices.notify({ message, filePath: operation === "delete" ? null : filePath, entry });
	}

	setTemplatePath(path: string | undefined): void {
		this.templatePath = path;
	}

	// =========================================================================
	// Lifecycle
	// =========================================================================

	async start(): Promise<void> {
		await ensureDirectory(this.app, this.directory);

		if (this.persistenceConfig) {
			this.persistentCache = await PersistentTableCache.create<TData>({
				config: this.persistenceConfig,
				directoryPrefix: this.directory,
				...(this.persistenceIdbFactory ? { idbFactory: this.persistenceIdbFactory } : {}),
			});
			if (this.persistentCache) {
				this.hydratedByPath = await this.persistentCache.hydrate();
			}
		}

		this.indexerSub = this.indexer.events$.subscribe((event) => {
			this.handleIndexerEvent(event);
		});
		this.subscribeIntegrityRepairs();

		// Fire once when the initial scan completes: free the hydration snapshot
		// (never needed after scan — every later event either misses by mtime or
		// is a brand-new file) and signal ready.
		this.readySub = this.indexer.indexingComplete$.pipe(filter(Boolean), take(1)).subscribe(() => {
			this.hydratedByPath = null;
			void this.signalReadyWhenAsyncWorkSettles();
		});

		this.scanInFlight = true;
		await this.indexer.start();
		// `start()` resolves only once the table is a complete view of the vault —
		// Obsidian's cache drained, every in-scope file scanned, every async
		// subscriber settled. Callers can write the moment it returns; anything
		// that wants rows earlier subscribes to `events$` and gates on `ready$`.
		await this.waitUntilReady();
	}

	/**
	 * Waits for every tracked async work item to drain, then flips `ready$`
	 * to `true`.
	 *
	 * The Indexer fires its scan events synchronously, then signals
	 * `indexingComplete` in the same tick. At that point both VaultTable's
	 * own row-build promises AND any {@link subscribeAsync} handlers are
	 * still suspended on their first await. If `ready$` flipped immediately,
	 * downstream consumers would act on a partial view of the index.
	 *
	 * The {@link AsyncBarrier} re-checks after each wait to absorb work that
	 * arrives during the drain — handlers can themselves trigger background
	 * writes that round-trip through the indexer and produce more work.
	 */
	private async signalReadyWhenAsyncWorkSettles(): Promise<void> {
		await this.asyncWork.waitUntilSettled();
		// Cleared before `ready$` fires: a ready subscriber may resync on the spot.
		this.scanInFlight = false;
		this.readySubject.next(true);
	}

	/**
	 * Subscribe to {@link events$} with an async handler whose completion is
	 * tracked. Use this in preference to `events$.subscribe(async fn)` when
	 * the handler awaits — the latter is fire-and-forget and lets `ready$`
	 * fire while handlers are still suspended at their first await.
	 *
	 * The returned subscription unhooks the underlying RxJS subscription;
	 * any handler still in flight at unsubscribe time continues to settle
	 * normally, just without affecting future ready-gating.
	 */
	subscribeAsync(handler: (event: VaultTableEvent<TData>) => Promise<void>): Subscription {
		return this.events$.subscribe((event) => {
			const settled = handler(event).catch((error: unknown) => {
				console.error("[VaultTable] async event handler error:", error);
			});
			// eslint-disable-next-line @typescript-eslint/no-floating-promises -- barrier owns the promise
			this.asyncWork.track(settled);
		});
	}

	async waitUntilReady(): Promise<void> {
		if (this.readySubject.value) return;
		// A table destroyed before it ever became ready (plugin unloaded mid-scan)
		// completes `ready$` without a `true`; resolve rather than reject so the
		// awaiting startup path winds down quietly.
		await firstValueFrom(this.ready$.pipe(filter(Boolean)), { defaultValue: false });
	}

	/** True once the initial scan (or the scan after a `resync()`) has fully settled. */
	get isReady(): boolean {
		return this.readySubject.value;
	}

	/** True from `start()` or `resync()` until that scan settles; a `resync()` meanwhile joins it. */
	get isScanning(): boolean {
		return this.scanInFlight;
	}

	/**
	 * Index-path repair of duplicate-key notes. An automatic write, so it never
	 * runs before `ready$` ([[decision-vaulttable-write-gate]]): notes met during
	 * the scan are parked and repaired once the table is ready. The repair is a
	 * pure function of the note's bytes, so devices that each repair the same
	 * note converge ([[decision-deterministic-automatic-writes-across-synced-devices]]).
	 * The rewrite fires Obsidian's `changed`, which indexes the note as a normal row.
	 */
	private subscribeIntegrityRepairs(): void {
		this.integritySubs.push(
			this.indexer.unreadableFrontmatter$.subscribe((file) => {
				if (this.readySubject.value) {
					this.repairOnIndex(file);
				} else {
					this.pendingIntegrityRepairs.set(file.path, file);
				}
			}),
			this.readySubject.pipe(filter(Boolean)).subscribe(() => {
				const parked = Array.from(this.pendingIntegrityRepairs.values());
				this.pendingIntegrityRepairs.clear();
				for (const file of parked) this.repairOnIndex(file);
			})
		);
	}

	private repairOnIndex(file: TFile): void {
		if (!this.automaticRepair()) return;
		void this.integrity.repairFile(file, "index");
	}

	/**
	 * The write gate. Every mutating entry point calls this first, so a write
	 * issued while the table is still a partial view of the vault fails loudly
	 * instead of persisting a decision made on incomplete data — the failure
	 * mode behind every "startup duplicated my notes" report. Deliberately a
	 * throw, not a queue: a queued write would preserve the bad decision and
	 * only delay it. Callers that legitimately run early await
	 * {@link waitUntilReady} and decide *after* it resolves.
	 */
	assertWritable(operation: string): void {
		if (this.readySubject.value) return;
		throw new VaultTableNotReadyError(this.directory, operation);
	}

	stop(): void {
		this.indexerSub?.unsubscribe();
		this.indexerSub = null;
		for (const sub of this.integritySubs.splice(0)) sub.unsubscribe();
		this.pendingIntegrityRepairs.clear();
		this.readySub?.unsubscribe();
		this.readySub = null;
		this.scanInFlight = false;
		this.indexer.stop();
	}

	/**
	 * Rebuilds every row from a fresh scan. A call while a scan is still running
	 * joins it: that scan already took the file list, and the live pipeline
	 * carries anything written since, so a second one would only rebuild every
	 * row again — the cost a burst of refresh clicks used to multiply.
	 */
	resync(): void {
		if (this.scanInFlight) return;
		this.scanInFlight = true;
		for (const cache of this.childCacheByPath.values()) {
			for (const table of cache.values()) table.destroy();
		}
		this.childCacheByPath.clear();
		this.rowByFileName.clear();
		this.rows = [];
		this.rowsDirty = false;
		void this.commandManager?.clearHistory();
		this.readySubject.next(false);

		this.readySub?.unsubscribe();
		// Subscribe only once the indexer has closed `indexingComplete$`: before
		// that, the previous scan's `true` replays and reopens the gate at once.
		this.indexer.resync();
		this.readySub = this.indexer.indexingComplete$.pipe(filter(Boolean), take(1)).subscribe(() => {
			void this.signalReadyWhenAsyncWorkSettles();
		});
	}

	/**
	 * Await any pending persistent-cache writes and close the underlying
	 * IndexedDB connection. Prefer this over {@link destroy} when callers
	 * depend on cached data surviving a reload that happens immediately
	 * after the final write (e.g. plugin unload).
	 */
	async destroyAsync(): Promise<void> {
		await this.persistentCache?.flush();
		this.destroy();
	}

	destroy(): void {
		this.stop();
		this.integrity.dispose();
		this.persistentCache?.close();
		this.persistentCache = null;
		this.finalizeDestroy();
	}

	private finalizeDestroy(): void {
		this.hydratedByPath = null;
		void this.commandManager?.clearHistory();
		for (const cache of this.childCacheByPath.values()) {
			for (const table of cache.values()) {
				table.destroy();
			}
		}
		this.childCacheByPath.clear();
		this.rowByFileName.clear();
		this.rows = [];
		this.rowsDirty = false;
		this.deletionGeneration.clear();
		this.eventsSubject.complete();
		// Close the write gate before completing: a completed BehaviorSubject keeps
		// its last value, and a write issued after destroy must refuse, not reach
		// the vault through a table that no longer mirrors it.
		this.readySubject.next(false);
		this.readySubject.complete();
	}

	// =========================================================================
	// CRUD — eagerly updates in-memory state, events emitted by indexer only
	// =========================================================================

	async create(insert: InsertVaultRow<TData>): Promise<VaultRow<TData>> {
		this.assertWritable("create");
		return this.executeWithHistory(new CreateRowCommand(insert, this.ops), () => this.doCreate(insert));
	}

	async update(key: string, data: Partial<TData>): Promise<VaultRow<TData>> {
		this.assertWritable("update");
		return this.executeWithHistory(new UpdateRowCommand(key, data, this.ops), () => this.doUpdate(key, data));
	}

	/**
	 * Replaces the entire data object for a row without merging with existing data.
	 * Use this instead of update() when the updater may delete properties —
	 * update() merges partials and would resurrect deleted keys from existing data.
	 */
	async replace(key: string, data: TData): Promise<VaultRow<TData>> {
		this.assertWritable("replace");
		return this.executeWithHistory(new ReplaceRowCommand(key, data, this.ops), () => this.doReplace(key, data));
	}

	async updateContent(key: string, content: string): Promise<VaultRow<TData>> {
		this.assertWritable("updateContent");
		return this.executeWithHistory(new UpdateContentRowCommand(key, content, this.ops), () =>
			this.doUpdateContent(key, content)
		);
	}

	async upsert(insert: InsertVaultRow<TData>): Promise<VaultRow<TData>> {
		this.assertWritable("upsert");
		return this.executeWithHistory(new UpsertRowCommand(insert, this.ops), () => this.doUpsert(insert));
	}

	async delete(key: string): Promise<void> {
		this.assertWritable("delete");
		if (!this.commandManager) {
			await this.doDelete(key);
			return;
		}
		const filePath = this.get(key)?.filePath;
		const entry = await this.commandManager.executeCommand(new DeleteRowCommand(key, this.ops));
		if (filePath) this.announce("delete", filePath, entry);
	}

	private async executeWithHistory(
		cmd: CommandWithResult<VaultRow<TData>>,
		raw: () => Promise<VaultRow<TData>>
	): Promise<VaultRow<TData>> {
		if (!this.commandManager) return raw();
		const entry = await this.commandManager.executeCommand(cmd);
		const row = cmd.getResult();
		// Asked of the command after it ran, not of the call site: an upsert only
		// knows whether it created or updated once it has run.
		this.announce(cmd.getType() === "vault-table:create" ? "create" : "update", row.filePath, entry);
		return row;
	}

	// =========================================================================
	// History — undo/redo delegation to CommandManager
	// =========================================================================

	async undo(): Promise<boolean> {
		if (!this.commandManager) return false;
		return this.commandManager.undo();
	}

	async redo(): Promise<boolean> {
		if (!this.commandManager) return false;
		return this.commandManager.redo();
	}

	canUndo(): boolean {
		return this.commandManager?.canUndo() ?? false;
	}

	canRedo(): boolean {
		return this.commandManager?.canRedo() ?? false;
	}

	clearHistory(): Promise<void> {
		return this.commandManager?.clearHistory() ?? Promise.resolve();
	}

	peekUndo(): string | null {
		return this.commandManager?.peekUndo() ?? null;
	}

	peekRedo(): string | null {
		return this.commandManager?.peekRedo() ?? null;
	}

	// =========================================================================
	// Raw CRUD — no history tracking, used by commands internally
	// =========================================================================

	/**
	 * Runs `work` after every earlier write to the same row has settled. A
	 * rejected predecessor does not block the successor — the caller of the
	 * failed write sees its rejection; the next write starts from the row as
	 * it actually is.
	 */
	private serializeRowWrite<T>(key: string, work: () => Promise<T>): Promise<T> {
		const previous = this.rowWriteChains.get(key) ?? Promise.resolve();
		const result = previous.catch(() => undefined).then(work);
		const chain: Promise<unknown> = result
			.catch(() => undefined)
			.finally(() => {
				if (this.rowWriteChains.get(key) === chain) this.rowWriteChains.delete(key);
			});
		this.rowWriteChains.set(key, chain);
		return result;
	}

	private doCreate(insert: InsertVaultRow<TData>): Promise<VaultRow<TData>> {
		return this.serializeRowWrite(insert.fileName, () => this.createRow(insert));
	}

	private doReplace(key: string, data: TData): Promise<VaultRow<TData>> {
		return this.serializeRowWrite(key, () => this.replaceRow(key, data));
	}

	private doUpdate(key: string, data: Partial<TData>): Promise<VaultRow<TData>> {
		return this.serializeRowWrite(key, () => this.updateRow(key, data));
	}

	private doUpdateContent(key: string, content: string): Promise<VaultRow<TData>> {
		return this.serializeRowWrite(key, () => this.updateRowContent(key, content));
	}

	private doDelete(key: string): Promise<void> {
		return this.serializeRowWrite(key, () => this.deleteRow(key));
	}

	// The existence check runs inside the row's serialized section, so two
	// concurrent upserts of an absent row are one create then one update.
	private doUpsert(insert: InsertVaultRow<TData>): Promise<VaultRow<TData>> {
		return this.serializeRowWrite(insert.fileName, () =>
			this.rowByFileName.has(insert.fileName) ? this.updateRow(insert.fileName, insert.data) : this.createRow(insert)
		);
	}

	private doRestoreFile(filePath: string, rawContent: string, data: TData, bodyContent: string): Promise<void> {
		return this.serializeRowWrite(this.toRowKey(filePath), () =>
			this.restoreRowFile(filePath, rawContent, data, bodyContent)
		);
	}

	private async createRow(insert: InsertVaultRow<TData>): Promise<VaultRow<TData>> {
		const id = insert.fileName;
		if (this.rowByFileName.has(id)) {
			throw new Error(`VaultTable: row "${id}" already exists`);
		}

		if (this.fileNameFilter && !this.fileNameFilter(id)) {
			throw new Error(`VaultTable: file name "${id}" does not match the file name filter`);
		}

		const validated = this.schema.parse(insert.data) as TData;
		const filePath = this.filePathResolver(this.directory, id);
		const content = insert.content ?? "";

		const file = await this.persistNewFile(filePath, validated, content);
		const row = this.buildRow(id, file, filePath, validated, content, file.stat.mtime);
		this.insertRow(row);

		if (this.emitCrudEvents) {
			this.eventsSubject.next({ type: "row-created", id, filePath, row });
		}

		return row;
	}

	private async replaceRow(key: string, data: TData): Promise<VaultRow<TData>> {
		const existing = this.require(key);
		const validated = this.schema.parse(data) as TData;
		const serialized = this.serialize(validated);

		// Clear existing frontmatter and write the replacement — unlike doUpdate
		// which merges, this removes properties that exist in the old data but
		// not in the new data (e.g., when an updater deletes a property)
		await this.integrity.processFrontMatter(existing.file, (fm) => {
			for (const key of Object.keys(fm)) {
				if (!(key in serialized)) {
					Reflect.deleteProperty(fm, key);
				}
			}
			Object.assign(fm, serialized);
			this.applyPropertyOrder(fm);
		});

		const newRow = this.buildRow(
			existing.id,
			existing.file,
			existing.filePath,
			validated,
			existing.content,
			existing.file.stat.mtime
		);
		this.removeRow(existing.id);
		this.insertRow(newRow);

		if (this.emitCrudEvents) {
			this.eventsSubject.next({
				type: "row-updated",
				id: key,
				filePath: newRow.filePath,
				oldRow: { ...existing },
				newRow,
				contentChanged: false,
			});
		}

		return newRow;
	}

	private async updateRow(key: string, data: Partial<TData>): Promise<VaultRow<TData>> {
		const existing = this.require(key);
		const merged = { ...existing.data, ...data };
		const validated = this.schema.parse(merged) as TData;
		const serialized = this.serialize(validated);

		await this.integrity.processFrontMatter(existing.file, (fm) => {
			Object.assign(fm, serialized);
			this.applyPropertyOrder(fm);
		});

		const newRow = this.buildRow(
			existing.id,
			existing.file,
			existing.filePath,
			validated,
			existing.content,
			existing.file.stat.mtime
		);
		this.removeRow(existing.id);
		this.insertRow(newRow);

		if (this.emitCrudEvents) {
			this.eventsSubject.next({
				type: "row-updated",
				id: key,
				filePath: newRow.filePath,
				oldRow: { ...existing },
				newRow,
				contentChanged: false,
			});
		}

		return newRow;
	}

	private async updateRowContent(key: string, content: string): Promise<VaultRow<TData>> {
		const existing = this.require(key);
		// The on-disk frontmatter block is kept verbatim: a mapped schema only
		// serializes the keys it owns, so rebuilding the block from row data
		// would drop every key another plugin or the user put there.
		const raw = await this.app.vault.read(existing.file);
		const frontmatterBlock = FRONTMATTER_BLOCK.exec(raw)?.[0];
		let fileContent: string;
		if (frontmatterBlock === undefined) {
			const serialized = this.serialize(existing.data);
			this.applyPropertyOrder(serialized);
			fileContent = createFileContentWithFrontmatter(serialized, content);
		} else {
			const block = frontmatterBlock.endsWith("\n") ? frontmatterBlock : `${frontmatterBlock}\n`;
			fileContent = `${block}${bodyAfterFrontmatter(content)}`;
		}
		await this.app.vault.modify(existing.file, fileContent);

		const newRow = this.buildRow(
			existing.id,
			existing.file,
			existing.filePath,
			existing.data,
			content,
			existing.file.stat.mtime
		);
		this.removeRow(existing.id);
		this.insertRow(newRow);

		if (this.emitCrudEvents) {
			this.eventsSubject.next({
				type: "row-updated",
				id: key,
				filePath: newRow.filePath,
				oldRow: { ...existing },
				newRow,
				contentChanged: true,
			});
		}

		return newRow;
	}

	private async deleteRow(key: string): Promise<void> {
		const existing = this.require(key);
		await this.app.fileManager.trashFile(existing.file);
		this.removeRow(existing.id);

		if (this.emitCrudEvents) {
			this.eventsSubject.next({ type: "row-deleted", id: key, filePath: existing.filePath, oldRow: { ...existing } });
		}
	}

	private async doReadFileContent(key: string): Promise<string> {
		const row = this.require(key);
		return this.app.vault.read(row.file);
	}

	private async restoreRowFile(filePath: string, rawContent: string, data: TData, bodyContent: string): Promise<void> {
		const id = this.toRowKey(filePath);
		const existing = this.rowByFileName.get(id);

		if (existing) {
			guardFromTemplater(this.app, existing.file.path);
			await this.app.vault.modify(existing.file, rawContent);
			const row = this.buildRow(id, existing.file, filePath, data, bodyContent, existing.file.stat.mtime);
			this.removeRow(id);
			this.insertRow(row);
		} else {
			await ensureDirectory(this.app, getFolderPath(filePath));
			guardFromTemplater(this.app, filePath);
			const file = await this.app.vault.create(filePath, rawContent);
			const row = this.buildRow(id, file, filePath, data, bodyContent, file.stat.mtime);
			this.insertRow(row);
		}
	}

	// =========================================================================
	// Batch Operations
	// =========================================================================

	async createMany(inserts: InsertVaultRow<TData>[]): Promise<VaultRow<TData>[]> {
		return Promise.all(inserts.map((insert) => this.create(insert)));
	}

	async updateMany(updates: { key: string; data: Partial<TData> }[]): Promise<VaultRow<TData>[]> {
		return Promise.all(updates.map(({ key, data }) => this.update(key, data)));
	}

	async upsertMany(inserts: InsertVaultRow<TData>[]): Promise<VaultRow<TData>[]> {
		return Promise.all(inserts.map((insert) => this.upsert(insert)));
	}

	async deleteMany(keys: string[]): Promise<void> {
		await Promise.all(keys.map((key) => this.delete(key)));
	}

	// =========================================================================
	// Repository
	// =========================================================================

	asRepository(): Repository<TData> {
		return {
			get: (id) => this.rowByFileName.get(id)?.data,
			has: (id) => this.rowByFileName.has(id),
			getAll: () => this.getRows().map((r) => r.data),
			create: async (item) => {
				const fileName = this.deriveFileName(item);
				const row = await this.create({ fileName, data: item });
				return row.data;
			},
			update: async (id, patch) => {
				const row = await this.update(id, patch);
				return row.data;
			},
			delete: (id) => this.delete(id),
		};
	}

	private deriveFileName(data: TData): string {
		const record = data as Record<string, unknown>;
		const name = record["name"] ?? record["title"] ?? record["fileName"];
		if (typeof name === "string" && name.length > 0) return name;
		return `item-${Date.now()}`;
	}

	query(sortFields?: SortField[]): VaultTableQuery<TData> {
		return VaultTableQuery.from(this, sortFields);
	}

	// =========================================================================
	// Hydration — lazy child table initialization with sync access after
	// =========================================================================

	async hydrateRow(row: VaultRow<TData>): Promise<VaultTableRow<TData, TChildren>> {
		if (!this.childDefs) {
			return { ...row, relations: {} as RowRelations<TChildren> };
		}

		let cache = this.childCacheByPath.get(row.filePath);
		if (!cache) {
			cache = new Map();
			this.childCacheByPath.set(row.filePath, cache);
		}

		const rowDir = this.getRowDirectory(row.filePath);

		for (const key of Object.keys(this.childDefs) as Array<keyof TChildren & string>) {
			if (!cache.has(key)) {
				const childDef: AnyVaultTableDef = this.childDefs[key];
				const child = await this.startChildTable(rowDir, childDef, row.filePath);
				cache.set(key, child);
			}
		}

		const relations = {} as RowRelations<TChildren>;
		for (const key of Object.keys(this.childDefs) as Array<keyof TChildren & string>) {
			const child = cache.get(key);
			if (child === undefined) continue;
			(relations as Record<string, unknown>)[key] = child;
		}

		return { ...row, relations };
	}

	async getHydrated(key: string): Promise<VaultTableRow<TData, TChildren> | undefined> {
		const row = this.rowByFileName.get(key);
		if (!row) return undefined;
		return this.hydrateRow(row);
	}

	// =========================================================================
	// Row Resolution
	// =========================================================================

	private require(name: string): VaultRow<TData> {
		const row = this.rowByFileName.get(name);
		if (!row) {
			throw new Error(`VaultTable: row "${name}" not found`);
		}
		return row;
	}

	// =========================================================================
	// Indexer Event Handling — single source of truth for state and events
	// =========================================================================

	private handleIndexerEvent(event: IndexerEvent): void {
		if (event.type === "file-deleted") {
			this.handleFileDeleted(event.filePath, event.isRename);
			return;
		}

		if (!event.source) return;

		const parsed = this.resolveParsedData(event.filePath, event.source.mtime, event.source.frontmatter);
		if (parsed === null) return;

		void this.upsertParsedRow(event, event.source.mtime, parsed);
	}

	// =========================================================================
	// Note writes — by file, for what the row CRUD cannot express. Each indexes
	// what it wrote, so no caller ever refreshes the index itself.
	// =========================================================================

	/**
	 * Mutates a note's current frontmatter on disk: repaired if it is broken,
	 * converged to {@link VaultTableConfig.propertyOrder}, then indexed. Unlike
	 * {@link update}, the mutation sees the note as it is now, not the row.
	 */
	async editFrontmatter(file: TFile, update: (frontmatter: Record<string, unknown>) => void): Promise<void> {
		this.assertWritable(`edit ${file.path}`);
		await this.integrity.processFrontMatter(file, (frontmatter) => {
			update(frontmatter);
			this.applyPropertyOrder(frontmatter);
		});
		await this.indexWrittenFile(file);
	}

	/** Renames or moves a note, updating links to it. A move out of scope removes the row. */
	async rename(file: TFile, newPath: string): Promise<void> {
		this.assertWritable(`rename ${file.path}`);
		await this.app.fileManager.renameFile(file, newPath);
		await this.indexWrittenFile(file);
	}

	/**
	 * Runs a write only the caller can perform — a templated create, a copy, a raw
	 * restore — and indexes the note it returns. Not gated: creating a note under a
	 * name of its own does not depend on the index, and an automatic writer decides
	 * with {@link assertWritable} first.
	 */
	async writeNote(write: () => Promise<TFile>): Promise<TFile> {
		const file = await write();
		await this.indexWrittenFile(file);
		return file;
	}

	/**
	 * A note's frontmatter as it is on disk, which can be ahead of its row. A
	 * duplicated property is repaired first: such a block does not parse, and an
	 * undo snapshot taken from it would restore nothing.
	 */
	async readFrontmatter(file: TFile): Promise<Record<string, unknown>> {
		await this.integrity.repairFile(file, "write");
		return parseFileContent(await this.app.vault.read(file)).frontmatter;
	}

	/**
	 * Never throws: the write is already on disk, so a failed read must not report
	 * it as failed. Obsidian's metadata cache still indexes the note, only later.
	 */
	private async indexWrittenFile(file: TFile): Promise<void> {
		try {
			await this.indexFromDisk(file);
		} catch (error) {
			if (this.onIndexFailure) this.onIndexFailure(file.path, error);
			else console.error(`[VaultTable] could not index ${file.path} after writing it:`, error);
		}
	}

	/**
	 * Indexes a note from its bytes on disk instead of Obsidian's metadata cache.
	 * That cache parses on one queue shared by every plugin, so under another
	 * plugin's batch work a written note can stay stale for minutes. The cache's
	 * own `changed` later finds the row unchanged and is dropped, which is why the
	 * event emitted here has to carry the diff.
	 *
	 * Frontmatter that does not validate is left to the cache path rather than
	 * the invalid strategy: a file read mid-write must never be corrected or
	 * deleted on the strength of that read.
	 */
	private async indexFromDisk(file: TFile): Promise<void> {
		if (!this.indexerConfigStore.value.includeFile?.(file.path)) return;

		const fullContent = await this.app.vault.read(file);
		const { frontmatter } = parseFileContent(fullContent);
		// No frontmatter is no row on the indexer path either (`buildEvent`).
		if (Object.keys(frontmatter).length === 0) return;
		const result = this.schema.safeParse(frontmatter);
		if (!result.success) return;

		const event: IndexerEvent = {
			type: "file-changed",
			filePath: file.path,
			source: { file, filePath: file.path, mtime: file.stat.mtime, frontmatter, folder: file.parent?.path ?? "" },
		};
		await this.upsertParsedRow(event, file.stat.mtime, result.data, fullContent);
	}

	private upsertParsedRow(event: IndexerEvent, mtime: number, parsed: TData, fullContent?: string): Promise<void> {
		const filePath = event.filePath;
		const id = this.toRowKey(filePath);
		const existingRow = this.rowByFileName.get(id);

		// Suppress indexer events for self-initiated CRUD writes — they
		// eagerly updated the in-memory row to the new mtime/data, so the
		// indexer's follow-up event contributes no new state. Both mtime and
		// parsed data must match for dedup to fire:
		//
		// - mtime-only dedup was unsafe: same-second external writes (bulk
		//   category rename via processFrontMatter on 1s-granularity fs)
		//   share an mtime with the existing row but carry new frontmatter.
		// - data-only dedup was unsafe: content-only edits leave parsed data
		//   identical but change body text, which must still propagate.
		//
		// When emitCrudEvents is true, CRUD methods emit events directly because:
		// - Creates: row was eagerly inserted → indexer would see it as update, not create
		// - Deletes: row was eagerly removed → indexer finds nothing to emit
		// - The dedup here prevents double-emission from the indexer path.
		if (existingRow && existingRow.mtime === mtime && deepEqualJsonLike(existingRow.data, parsed)) {
			return Promise.resolve();
		}

		// Tracked rather than `void`-discarded so the initial-scan ready signal
		// waits for the build (and the row-created event it emits) before flipping.
		const build = this.buildAndUpsertRow(id, filePath, parsed, event, fullContent);
		// eslint-disable-next-line @typescript-eslint/no-floating-promises -- barrier owns the promise
		this.asyncWork.track(build);
		return build;
	}

	private async buildAndUpsertRow(
		id: string,
		filePath: string,
		data: TData,
		event: IndexerEvent,
		knownContent?: string
	): Promise<void> {
		const source = event.source;
		if (!source) return;
		const file = source.file;
		const generation = this.deletionGeneration.get(filePath) ?? 0;
		const fullContent = knownContent ?? (await this.app.vault.cachedRead(file));
		// A delete (or rename away) that landed during the read wins: inserting
		// now would resurrect a row for a file that is gone, and the row-created
		// it emits would follow the row-deleted the consumer already handled.
		if ((this.deletionGeneration.get(filePath) ?? 0) !== generation) return;
		const content = extractContentAfterFrontmatter(fullContent);
		const mtime = source.mtime;
		const raw = source.frontmatter;

		const oldRow = this.rowByFileName.get(id);
		const newRow = this.buildRow(id, file, filePath, data, content, mtime);

		this.persistentCache?.put(filePath, data, mtime, raw);

		if (oldRow) {
			this.removeRow(oldRow.id);
			this.insertRow(newRow);
			const contentChanged = oldRow.content !== content;
			// `dataChanged` covers a row the indexer never diffed against — one
			// ingested from disk, or created by the table's own CRUD — whose parse
			// Obsidian's cache then disagrees with; consumers must see the cache's view.
			const dataChanged = !deepEqualJsonLike(oldRow.data, data);
			// A caller that ingests right after renaming can insert the row first; the
			// rename must still reach consumers, who find the old note only by its oldPath.
			if (event.frontmatterDiff || contentChanged || dataChanged || event.oldPath !== undefined) {
				const diff =
					event.frontmatterDiff ??
					(knownContent === undefined
						? undefined
						: compareFrontmatter(this.serialize(oldRow.data), this.serialize(data)));
				this.eventsSubject.next({
					type: "row-updated",
					id,
					filePath,
					oldRow,
					newRow,
					...(diff !== undefined ? { diff } : {}),
					contentChanged,
					...(event.oldPath !== undefined ? { oldPath: event.oldPath } : {}),
				});
			}
		} else {
			this.insertRow(newRow);
			this.eventsSubject.next({
				type: "row-created",
				id,
				filePath,
				row: newRow,
				...(event.oldPath !== undefined ? { oldPath: event.oldPath } : {}),
			});
		}
	}

	private handleFileDeleted(filePath: string, isRename?: boolean): void {
		this.persistentCache?.delete(filePath);
		this.deletionGeneration.set(filePath, (this.deletionGeneration.get(filePath) ?? 0) + 1);

		const existing = this.rowByFileName.get(this.toRowKey(filePath));
		if (!existing) return;

		this.removeRow(existing.id);
		this.eventsSubject.next({
			type: "row-deleted",
			id: existing.id,
			filePath,
			oldRow: existing,
			...(isRename !== undefined ? { isRename } : {}),
		});
	}

	/**
	 * Fast path: reuse hydrated (already-parsed) data when mtime matches AND
	 * the current raw frontmatter structurally matches the raw we cached.
	 * Otherwise run the Zod parse. Returns `null` when the frontmatter is
	 * invalid — the invalid-frontmatter handling has already been dispatched
	 * in that case.
	 *
	 * Checking raw (not just mtime) closes the same-second-write hole: if a
	 * previous session's bulk rename updated content without bumping mtime,
	 * the cached entry may still be keyed by a now-matching mtime even though
	 * its parsed data is stale. Entries written before `raw` was stored are
	 * treated as cache misses (re-parse) — safe default.
	 */
	private resolveParsedData(filePath: string, mtime: number, raw: Record<string, unknown>): TData | null {
		const hydrated = this.hydratedByPath?.get(filePath);
		if (hydrated && hydrated.mtime === mtime && hydrated.raw !== undefined && deepEqualJsonLike(hydrated.raw, raw)) {
			return hydrated.data;
		}

		const result = this.schema.safeParse(raw);
		if (!result.success) {
			this.handleInvalidFrontmatter(filePath, raw);
			return null;
		}
		return result.data;
	}

	private handleInvalidFrontmatter(filePath: string, raw: Record<string, unknown>): void {
		switch (this.invalidStrategy) {
			case "skip": {
				this.persistentCache?.delete(filePath);
				const existing = this.rowByFileName.get(this.toRowKey(filePath));
				if (existing) {
					this.removeRow(existing.id);
				}
				break;
			}
			case "correct": {
				void correctFrontmatter(
					this.app,
					(file, update) => this.integrity.processFrontMatter(file, update),
					this.schema,
					filePath,
					raw,
					this.propertyOrder?.()
				);
				break;
			}
			case "delete": {
				void deleteInvalidFile(this.app, filePath);
				break;
			}
		}
	}

	// =========================================================================
	// Internal Helpers
	// =========================================================================

	/**
	 * Derive the row key from a full file path.
	 * - Non-recursive: filename without extension (e.g., "meeting")
	 * - Recursive: path relative to the directory without extension (e.g., "courses/CS101/hw1")
	 *
	 * This ensures uniqueness: non-recursive tables only have direct children
	 * so filename is unique; recursive tables may have identically-named files
	 * in different subdirectories, so the relative path disambiguates.
	 */
	toRowKey(filePath: string): string {
		return this.recursive ? extractRelativePath(filePath, this.directory) : extractFileName(filePath);
	}

	private buildRow(
		id: string,
		file: TFile,
		filePath: string,
		data: TData,
		content: string,
		mtime: number
	): VaultRow<TData> {
		return { id, file, filePath, data, content, mtime };
	}

	private insertRow(row: VaultRow<TData>): void {
		this.rowByFileName.set(row.id, row);
		this.rowsDirty = true;
	}

	private removeRow(id: string): void {
		const row = this.rowByFileName.get(id);
		if (!row) return;
		this.destroyRowChildren(row);
		this.rowByFileName.delete(id);
		this.rowsDirty = true;
	}

	private buildIncludeFile(): (path: string) => boolean {
		const nameFilter = this.fileNameFilter;
		return (path) => {
			const inScope = this.recursive
				? isFileInConfiguredDirectory(path, this.directory)
				: isDirectChildOrFolderNote(path, this.directory, this.nodeType);
			if (!inScope) return false;
			if (nameFilter) {
				return nameFilter(extractFileName(path));
			}
			return true;
		};
	}

	private async persistNewFile(filePath: string, data: TData, content: string): Promise<TFile> {
		await ensureDirectory(this.app, getFolderPath(filePath));
		const frontmatter = this.serializeWithParentLink(data);
		this.applyPropertyOrder(frontmatter);

		if (this.templatePath) {
			const propertyOrder = this.propertyOrder?.();
			return createFileAtPathAtomic(this.app, filePath, {
				content,
				frontmatter,
				templatePath: this.templatePath,
				...(propertyOrder ? { propertyOrder } : {}),
			});
		}

		const fileContent = createFileContentWithFrontmatter(frontmatter, content);
		guardFromTemplater(this.app, filePath);
		return this.app.vault.create(filePath, fileContent);
	}

	/** Converge owned keys to the configured deterministic order on every flush. */
	private applyPropertyOrder(fm: Record<string, unknown>): void {
		const order = this.propertyOrder?.();
		if (order && order.length > 0) enforcePropertyOrder(fm, order);
	}

	private serialize(data: TData): Record<string, unknown> {
		return this.schema.serialize(data);
	}

	private serializeWithParentLink(data: TData): Record<string, unknown> {
		const serialized = this.serialize(data);
		if (this.parentLink) {
			serialized[this.parentLink.property] = this.parentLink.displayLink;
		}
		return serialized;
	}

	private getRowDirectory(filePath: string): string {
		if (this.nodeType !== "folderNotes") {
			throw new Error("VaultTable: only folderNotes rows can own child relations");
		}
		return getFolderPath(filePath);
	}

	private async startChildTable<D, S extends SerializableSchema<D>, C extends VaultTableDefMap>(
		directory: string,
		def: VaultTableDef<D, S, C>,
		parentFilePath: string
	): Promise<VaultTable<D, S, C>> {
		const childPrefix = directory + "/";
		const descendantFiles = this.indexer.descendantFiles;
		const preloadedFiles =
			descendantFiles.length > 0 ? descendantFiles.filter((f) => f.path.startsWith(childPrefix)) : undefined;

		const child = new VaultTable<D, S, C>({
			app: this.app,
			directory,
			...def,
			...(preloadedFiles && { preloadedFiles }),
			...(this.commandManager && { history: { commandManager: this.commandManager } }),
		});

		if (def.parentProperty) {
			child.parentLink = { property: def.parentProperty, displayLink: toDisplayLink(parentFilePath) };
		}

		await child.start();
		await child.waitUntilReady();
		return child;
	}

	private destroyRowChildren(row: VaultRow<TData>): void {
		const cache = this.childCacheByPath.get(row.filePath);
		if (!cache) return;
		for (const table of cache.values()) {
			table.destroy();
		}
		this.childCacheByPath.delete(row.filePath);
	}
}
