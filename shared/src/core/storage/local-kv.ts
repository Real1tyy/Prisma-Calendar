import type { ZodType } from "zod";

/**
 * Tiny synchronous key-value interface — both `window.localStorage` and an
 * in-memory stand-in for tests satisfy it. Narrower than the DOM `Storage`
 * interface on purpose: we only need these three operations, so anything
 * matching the shape works without pulling in lib.dom for non-browser test
 * harnesses.
 */
export interface KVBackend {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface LocalKVOptions<T> {
	/**
	 * Prefix applied to every key. Pick something unique-per-purpose so
	 * entries from one feature can't collide with another and so the
	 * adapter's entries stand out when inspecting devtools. Convention:
	 * `"<plugin-id>:<feature>:<purpose>"`.
	 */
	namespace: string;
	/**
	 * Zod schema used to validate values on read. A corrupt or schema-
	 * incompatible entry is treated as "absent" — the caller sees `null`
	 * and is expected to fall back to a default. This tolerates entries
	 * written by older builds without wedging sync on unrecognised shapes.
	 */
	schema: ZodType<T>;
	/**
	 * Back-end override. Omit in production (falls through to
	 * `window.localStorage`); tests inject an in-memory stand-in.
	 */
	backend?: KVBackend;
}

/**
 * Patch shape accepted by {@link LocalKV.merge}. Unlike `Partial<T>` — which
 * under `exactOptionalPropertyTypes` only means "key may be omitted" — every
 * key here may be set to an explicit `undefined`, which `merge` treats as a
 * delete signal for that field. The `| undefined` is load-bearing: without it
 * `merge(scope, { foo: undefined })` would not type-check.
 */
export type MergePatch<T> = {
	[K in keyof T]?: T[K] | undefined;
};

/**
 * Returns `window.localStorage` when present, or `undefined` under SSR,
 * non-DOM test environments, or renderers whose `localStorage` getter throws.
 */
export function getLocalStorage(): Storage | undefined {
	if (typeof window === "undefined") return undefined;
	try {
		const win = window as { localStorage?: Storage };
		return win.localStorage;
	} catch {
		return undefined;
	}
}

/**
 * Default browser `localStorage` backend. Resolves `window.localStorage` lazily
 * per operation (safe at module top level and under tests that swap storage)
 * and swallows storage exceptions from private-mode or quota-full renderers.
 */
export const browserLocalStorageBackend: KVBackend = {
	getItem: (key) => {
		try {
			return getLocalStorage()?.getItem(key) ?? null;
		} catch {
			return null;
		}
	},
	setItem: (key, value) => {
		try {
			getLocalStorage()?.setItem(key, value);
		} catch {
			// Private-mode or quota-full renderers must degrade to in-memory state.
		}
	},
	removeItem: (key) => {
		try {
			getLocalStorage()?.removeItem(key);
		} catch {
			// See setItem.
		}
	},
};

/**
 * Device-local, schema-validated key-value store.
 *
 * Intended for small bits of per-device state the vault shouldn't replicate —
 * server cursors (e.g. CalDAV sync-tokens), UI-view preferences a user might
 * want to diverge per machine, one-off analytics toggles. Do NOT use for
 * anything that should roam with the vault (settings, user data) — that is
 * what `data.json` / the settings store is for.
 *
 * The Zod schema is the source of truth for the stored shape: on read, a
 * value that fails validation is returned as `null` so the caller can choose
 * how to recover (usually by re-initialising from scratch).
 */
export class LocalKV<T> {
	private readonly backend: KVBackend;

	constructor(private readonly options: LocalKVOptions<T>) {
		this.backend = options.backend ?? browserLocalStorageBackend;
	}

	private keyFor(scope: string): string {
		return `${this.options.namespace}:${scope}`;
	}

	get(scope: string): T | null {
		const raw = this.backend.getItem(this.keyFor(scope));
		if (raw === null) return null;
		let parsed: unknown;
		try {
			parsed = JSON.parse(raw);
		} catch {
			return null;
		}
		const result = this.options.schema.safeParse(parsed);
		return result.success ? result.data : null;
	}

	getOrDefault(scope: string, fallback: T): T {
		return this.get(scope) ?? fallback;
	}

	has(scope: string): boolean {
		return this.get(scope) !== null;
	}

	set(scope: string, value: T): void {
		this.backend.setItem(this.keyFor(scope), JSON.stringify(value));
	}

	update(scope: string, updater: (current: T | null) => T): T {
		const next = updater(this.get(scope));
		this.set(scope, next);
		return next;
	}

	delete(scope: string): void {
		this.backend.removeItem(this.keyFor(scope));
	}

	/**
	 * Shallow-merge a partial patch onto the current value, preserving any
	 * prior fields the patch doesn't mention. An explicit `undefined` in the
	 * patch deletes that field (JSON would otherwise drop `undefined` and
	 * leave the prior value intact, which is the opposite of call-site
	 * intent). If nothing is stored yet, the patch is applied on top of an
	 * empty object and written as the initial value.
	 */
	merge(scope: string, patch: MergePatch<T>): void {
		const current = this.get(scope) ?? ({} as T);
		const merged: T = { ...current, ...patch };
		for (const key of Object.keys(patch) as Array<keyof T>) {
			if (patch[key] === undefined) {
				Reflect.deleteProperty(merged as Record<string, unknown>, key);
			}
		}
		this.set(scope, merged);
	}
}
