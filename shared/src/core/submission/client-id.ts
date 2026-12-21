import type { App } from "obsidian";
import { z } from "zod";

import { LocalKV, vaultStorage } from "../storage";

/**
 * Vault-wide anonymous id every plugin's submissions share. Deliberately NOT the
 * license device id: that one is per-plugin and joins to an activation record
 * server-side, which would make an "anonymous" review trivially attributable.
 * This id exists only so the server can collapse duplicate submissions.
 */
export const ANONYMOUS_CLIENT_ID_STORAGE_KEY = "mvp-anonymous-client-id";

const StoredIdSchema = z.string().min(1);

/** Read a stable id out of vault-local storage, generating and persisting one on first use. */
export function getOrCreateStoredId(app: App, storageKey: string): string {
	const ids = new LocalKV({ schema: StoredIdSchema, backend: vaultStorage(app) });
	return ids.getOrCreate(storageKey, () => crypto.randomUUID());
}

export function getOrCreateAnonymousClientId(app: App): string {
	return getOrCreateStoredId(app, ANONYMOUS_CLIENT_ID_STORAGE_KEY);
}
