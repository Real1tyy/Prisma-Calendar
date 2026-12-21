import type { ZodType } from "zod";

import { deviceStorage, type KVBackend } from "./kv-backend";

/** Anything JSON can hold except `null`, which means "no entry". */
export type KVValue = string | number | boolean | object;

export interface LocalKVOptions<T> {
	/**
	 * Prefix of every key: `"<plugin-id>:<feature>:<purpose>"`. All plugins share one
	 * storage, so it must be unique. Omit it only when each scope already is a full key.
	 */
	namespace?: string | undefined;
	/** Decides what is readable *and* writable; anything else counts as absent. */
	schema: ZodType<T>;
	/** `vaultStorage(app)` for per-vault state. Default: shared by every vault on the device. */
	backend?: KVBackend | undefined;
}

/** Fields to change on a stored object; an explicit `undefined` removes the field. */
export type MergePatch<T> = T extends object ? { [K in keyof T]?: T[K] | undefined } : never;

interface BackendState {
	/** Changes the backend refused, kept for this session. `null` marks a failed delete. */
	readonly unsaved: Map<string, string | null>;
	readonly listeners: Map<string, Set<() => void>>;
}

// Keyed by backend rather than held per store, so two stores over the same key agree
// on its value and hear each other's changes.
const backendStates = new WeakMap<KVBackend, BackendState>();

function stateOf(backend: KVBackend): BackendState {
	let state = backendStates.get(backend);
	if (!state) {
		state = { unsaved: new Map(), listeners: new Map() };
		backendStates.set(backend, state);
	}
	return state;
}

/**
 * The repository for small, device-local state: typed CRUD over one namespace, one
 * entry per `scope`. For what must *not* travel with the vault (UI memory, caches,
 * device ids, sync cursors); settings and user data belong in the settings store.
 *
 * It never throws because of storage or stored data. A corrupt or outdated entry reads
 * as `null`; when storage is blocked or full, values last for the session instead.
 * Usage and rules: [[knowledge-local-kv-device-local-repository]].
 */
export class LocalKV<T extends KVValue> {
	private readonly namespace: string | undefined;
	private readonly schema: ZodType<T>;
	private readonly backend: KVBackend;
	private readonly state: BackendState;

	constructor({ namespace, schema, backend = deviceStorage }: LocalKVOptions<T>) {
		this.namespace = namespace;
		this.schema = schema;
		this.backend = backend;
		this.state = stateOf(backend);
	}

	/** The stored value, or `null` when absent or not valid for the schema. */
	get(scope: string): T | null {
		const text = this.readText(this.keyFor(scope));
		return text === null ? null : this.decode(text);
	}

	getOrDefault(scope: string, fallback: T): T {
		return this.get(scope) ?? fallback;
	}

	/** The stored value, or the result of `create`, stored for next time. */
	getOrCreate(scope: string, create: () => T): T {
		const existing = this.get(scope);
		if (existing !== null) return existing;
		const created = create();
		this.set(scope, created);
		return created;
	}

	has(scope: string): boolean {
		return this.get(scope) !== null;
	}

	/**
	 * Stores `value` and returns whether it will survive a restart. `false` means storage
	 * refused it (the value still reads back this session) or the schema rejects it (the
	 * previous value is kept, since this one could never be read).
	 */
	set(scope: string, value: T): boolean {
		const text = this.encode(value);
		if (text === null) {
			console.warn(`[LocalKV] Not stored: the value does not match the schema of "${this.namespace ?? scope}"`);
			return false;
		}
		const key = this.keyFor(scope);
		const saved = this.commit(key, text, () => this.backend.setItem(key, text));
		this.notify(key);
		return saved;
	}

	/** Stores and returns `updater(current)`; `current` is `null` when absent. */
	update(scope: string, updater: (current: T | null) => T): T {
		const next = updater(this.get(scope));
		this.set(scope, next);
		return next;
	}

	/** Shallow-merges `patch` over the stored object, or over `{}`. Returns as {@link set} does. */
	merge(scope: string, patch: MergePatch<T>): boolean {
		// JSON drops `undefined` fields, which is what makes them deletions.
		return this.set(scope, Object.assign({}, this.get(scope), patch));
	}

	/** Removes the entry. Returns `false` when storage refused; it stays gone this session. */
	delete(scope: string): boolean {
		const key = this.keyFor(scope);
		const removed = this.commit(key, null, () => this.backend.removeItem(key));
		this.notify(key);
		return removed;
	}

	/**
	 * Calls `listener` with the new value (`null` once deleted) after each change made in
	 * this plugin, through any store over the same key. Returns the unsubscribe function.
	 */
	subscribe(scope: string, listener: (value: T | null) => void): () => void {
		const key = this.keyFor(scope);
		const { listeners } = this.state;
		const onChange = (): void => listener(this.get(scope));
		const forKey = listeners.get(key) ?? new Set();
		forKey.add(onChange);
		listeners.set(key, forKey);
		return () => {
			forKey.delete(onChange);
			if (forKey.size === 0 && listeners.get(key) === forKey) listeners.delete(key);
		};
	}

	private keyFor(scope: string): string {
		return this.namespace === undefined ? scope : `${this.namespace}:${scope}`;
	}

	private readText(key: string): string | null {
		const unsaved = this.state.unsaved.get(key);
		if (unsaved !== undefined) return unsaved;
		try {
			return this.backend.getItem(key);
		} catch {
			return null;
		}
	}

	private commit(key: string, text: string | null, write: () => void): boolean {
		try {
			write();
			this.state.unsaved.delete(key);
			return true;
		} catch {
			this.state.unsaved.set(key, text);
			return false;
		}
	}

	private notify(key: string): void {
		// A copy: a listener may unsubscribe while being called.
		for (const listener of [...(this.state.listeners.get(key) ?? [])]) listener();
	}

	private decode(text: string): T | null {
		try {
			const result = this.schema.safeParse(JSON.parse(text));
			return result.success ? result.data : null;
		} catch {
			return null;
		}
	}

	private encode(value: T): string | null {
		try {
			const text = JSON.stringify(value) as string | undefined;
			return text !== undefined && this.decode(text) !== null ? text : null;
		} catch {
			return null;
		}
	}
}
