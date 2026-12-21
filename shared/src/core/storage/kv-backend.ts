//! Where a {@link LocalKV} keeps its text. The only module that may touch
//! `window.localStorage` or Obsidian's `loadLocalStorage` / `saveLocalStorage`;
//! lint bans them everywhere else. See [[knowledge-local-kv-device-local-repository]].

import type { App } from "obsidian";

/**
 * Synchronous text storage, one entry per key. A method may throw (blocked or
 * full storage): `LocalKV` absorbs it, so a backend never needs its own guard.
 */
export interface KVBackend {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/**
 * Storage shared by **every vault** on this device. Resolved per call, so a
 * module-level `LocalKV` is safe to build before a `window` exists.
 */
export const deviceStorage: KVBackend = {
	getItem: (key) => window.localStorage.getItem(key),
	setItem: (key, value) => window.localStorage.setItem(key, value),
	removeItem: (key) => window.localStorage.removeItem(key),
};

const vaultBackends = new WeakMap<App, KVBackend>();

/**
 * Storage private to **this vault** on this device: Obsidian prefixes each key
 * with the vault's id. One backend per app, so every store over it shares state.
 */
export function vaultStorage(app: App): KVBackend {
	let backend = vaultBackends.get(app);
	if (!backend) {
		backend = createVaultBackend(app);
		vaultBackends.set(app, backend);
	}
	return backend;
}

// Obsidian JSON-encodes what it is given and drops falsy values, so the JSON text
// itself is handed over: "false" survives where `false` would be deleted. Plain
// strings are the exception. They are kept bare, the format released plugins write
// and read for ids they share with each other (`mvp-anonymous-client-id`).
function createVaultBackend(app: App): KVBackend {
	return {
		getItem(key) {
			const stored: unknown = app.loadLocalStorage(key);
			if (stored === null || stored === undefined) return null;
			return typeof stored === "string" && isJson(stored) ? stored : JSON.stringify(stored);
		},
		setItem(key, text) {
			const value: unknown = JSON.parse(text);
			const stored = typeof value === "string" && value !== "" && !isJson(value) ? value : text;
			app.saveLocalStorage(key, stored);
			// Obsidian swallows a failed write, so the only way to notice one is to look.
			if (app.loadLocalStorage(key) !== stored) throw new Error("Obsidian did not store the value");
		},
		removeItem: (key) => app.saveLocalStorage(key, null),
	};
}

function isJson(text: string): boolean {
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}
