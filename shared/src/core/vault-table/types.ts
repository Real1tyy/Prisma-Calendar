import type { App, TFile } from "obsidian";

import type { ShowLinkNotice } from "../../utils/notice";
import type { CommandManager } from "../commands/command-manager";
import type { FrontmatterDiff } from "../frontmatter/frontmatter-diff";
import type { SerializableSchema } from "./create-mapped-schema";
import type { IdbFactory, PersistenceConfig } from "./persistence";

export type InvalidStrategy = "skip" | "correct" | "delete";

export type NodeType = "files" | "folderNotes";

interface VaultTableDefBase<TData, TSchema extends SerializableSchema<TData> = SerializableSchema<TData>> {
	schema: TSchema;
	fileNameFilter?: (fileName: string) => boolean;
	invalidStrategy?: InvalidStrategy;
	debounceMs?: number;
	filePathResolver?: (directory: string, fileName: string) => string;
	history?: VaultTableHistoryConfig;
	templatePath?: string;
	preloadedFiles?: TFile[];
	parentProperty?: string;
}

interface FileVaultTableDef<
	TData,
	TSchema extends SerializableSchema<TData> = SerializableSchema<TData>,
> extends VaultTableDefBase<TData, TSchema> {
	nodeType?: "files";
	children?: never;
	/**
	 * When true, all markdown files anywhere under the directory tree are indexed
	 * at any depth, not just direct children. Defaults to false (direct children only).
	 * Only available in "files" mode — incompatible with "folderNotes" because
	 * recursive scanning would overlap with per-folder-note child tables.
	 */
	recursive?: boolean;
}

interface FolderNoteVaultTableDef<
	TData,
	TSchema extends SerializableSchema<TData> = SerializableSchema<TData>,
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the "no children declared" default; Record<string, never> would reject every concrete child map
	TChildren extends VaultTableDefMap = {},
> extends VaultTableDefBase<TData, TSchema> {
	nodeType: "folderNotes";
	children?: TChildren;
	recursive?: never;
}

export type VaultTableDef<
	TData,
	TSchema extends SerializableSchema<TData> = SerializableSchema<TData>,
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the "no children declared" default; Record<string, never> would reject every concrete child map
	TChildren extends VaultTableDefMap = {},
> = FileVaultTableDef<TData, TSchema> | FolderNoteVaultTableDef<TData, TSchema, TChildren>;

/**
 * A table definition with its generics erased, for collections that hold
 * heterogeneous definitions (child maps, registries). Erasing to `unknown` is
 * sound because every `TData` occurrence in a def is covariant: the schema is
 * covariant thanks to zod v4's `out` variance and `SerializableSchema`'s
 * method-syntax `serialize`, and nothing else in the def mentions `TData`.
 */
export type AnyVaultTableDef = VaultTableDef<unknown, SerializableSchema<unknown>, VaultTableDefMap>;

// An interface (not a Record alias) so the AnyVaultTableDef ↔ VaultTableDefMap
// recursion is deferred through a member and stays legal (TS2456 otherwise).
export interface VaultTableDefMap {
	[key: string]: AnyVaultTableDef;
}

export function defineChildren<T extends VaultTableDefMap>(defs: T): T {
	return defs;
}

export const HISTORY_MAX_SIZE = 50;
export const HISTORY_SHOW_NOTICES = false;

export type VaultTableOperation = "create" | "update" | "delete";

/**
 * Opt-in success notices for history-recorded writes, each linking to the
 * row's note (**Open**, new tab) and its operation-history entry (**View in
 * history**). The table also serves automatic writers, so `describe` decides
 * per write: return `null` to stay silent.
 */
export interface VaultTableOperationNoticeConfig {
	/** Feature flag, read per write. Defaults to always on. */
	enabled?: () => boolean;
	show: ShowLinkNotice;
	describe: (operation: VaultTableOperation, filePath: string) => string | null;
	/** Absent ⇒ no **View in history** action. */
	openHistory?: (entryId: string) => void;
	/** Defaults to opening the note in a new tab. */
	openFile?: (filePath: string) => void;
	labels?: { open?: string; history?: string };
}

export interface VaultTableHistoryConfig {
	maxSize?: number;
	showNotices?: boolean;
	commandManager?: CommandManager;
	operationNotices?: VaultTableOperationNoticeConfig;
}

export type VaultTableConfig<
	TData,
	TSchema extends SerializableSchema<TData> = SerializableSchema<TData>,
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the "no children declared" default; Record<string, never> would reject every concrete child map
	TChildren extends VaultTableDefMap = {},
> = VaultTableDef<TData, TSchema, TChildren> & {
	app: App;
	directory: string;
	/**
	 * When true, CRUD methods (create/update/delete) emit events$ immediately
	 * instead of relying on the indexer to detect the change on disk.
	 * By default, VaultTable suppresses events for self-initiated writes
	 * (mtime dedup) so only external file changes produce events.
	 * Enable this when consumers subscribe to events$ for reactivity.
	 */
	emitCrudEvents?: boolean;
	/**
	 * When provided, the table hydrates parsed rows from IndexedDB on start
	 * and writes them through on every indexer event. On cold start the Zod
	 * parse is skipped for files whose mtime matches the cached entry.
	 * One IDB database per `namespace`, isolated across plugins.
	 */
	persistence?: PersistenceConfig;
	/**
	 * Test-only IDB factory override. Leave unset in production — it defaults
	 * to the browser's `indexedDB`.
	 */
	persistenceIdbFactory?: IdbFactory;
	/**
	 * Ordered frontmatter property names this table owns. When provided, every
	 * frontmatter flush rewrites the owned keys as one contiguous block in this
	 * order (foreign keys untouched), so replicas synced across devices converge
	 * to identical bytes instead of conflicting on append-history key order.
	 * A thunk so it can track live settings. See [[decision-deterministic-property-ordering]].
	 */
	propertyOrder?: () => readonly string[];
	/**
	 * Whether the table may repair a duplicate-key note it finds while indexing —
	 * an automatic write, so a read-only device answers `false`. A repair one of
	 * the table's own writes triggers is unaffected: that write is happening anyway.
	 * Defaults to always. See [[decision-vaulttable-frontmatter-integrity]].
	 */
	automaticRepair?: () => boolean;
	/**
	 * A note was written but could not be read back to index it; Obsidian's own
	 * cache will catch up. Defaults to a console error, so a plugin with its own
	 * log passes this.
	 */
	onIndexFailure?: (filePath: string, error: unknown) => void;
};

/**
 * Minimal row interface — only requires an ID and typed data.
 * Used by the reactive primitives (ReadableTable, views, group-by, live queries)
 * so they work with both VaultTable (file-backed) and CodeBlockRepository (JSON-backed).
 */
export interface DataRow<TData> {
	id: string;
	data: TData;
}

export interface VaultRow<TData> extends DataRow<TData> {
	file: TFile;
	filePath: string;
	content: string;
	mtime: number;
}

export interface InsertVaultRow<TData> {
	fileName: string;
	data: TData;
	content?: string;
}

export type VaultTableEvent<TData, TRow = VaultRow<TData>> =
	| { type: "row-created"; id: string; filePath: string; row: TRow; oldPath?: string }
	| {
			type: "row-updated";
			id: string;
			filePath: string;
			oldRow: TRow;
			newRow: TRow;
			diff?: FrontmatterDiff;
			contentChanged: boolean;
			oldPath?: string;
	  }
	// `isRename` marks a deletion that is the old-path half of a rename, so
	// consumers tracking the file by path can rebind instead of treating it as
	// a genuine delete. The matching new-path half arrives as a create/update
	// carrying `oldPath`.
	| { type: "row-deleted"; id: string; filePath: string; oldRow: TRow; isRename?: boolean };
