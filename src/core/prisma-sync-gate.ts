import { createSyncGate, type SyncGate } from "@real1ty/obsidian-plugins";
import type { Plugin } from "obsidian";

import { log } from "./logging";

/**
 * A LiveSync that cannot connect keeps the gate closed, and then Prisma.md is
 * the best copy there is: a session running on this device must not stay
 * hidden. Following it writes nothing, so a wrong guess costs nothing either.
 */
export const SESSION_HOLD_MAX_MS = 5 * 60 * 1000;

/** The sync gate every automatic writer of this plugin waits for. */
export function createPrismaSyncGate(plugin: Plugin): SyncGate {
	const gate = createSyncGate(plugin.app);
	plugin.register(() => gate.destroy());
	if (gate.isOpen) return gate;

	const startedAt = Date.now();
	log.info("sync-gate", "Waiting for LiveSync before writing to notes");
	void gate.whenOpen().then(() => {
		if (gate.isOpen) log.info("sync-gate", "LiveSync has caught up", { waitedMs: Date.now() - startedAt });
	});
	const subscription = gate.open$.subscribe((isOpen) => {
		log.debug("sync-gate", isOpen ? "Automatic writes allowed" : "Automatic writes held");
	});
	plugin.register(() => subscription.unsubscribe());
	return gate;
}

/** Resolves when the session in Prisma.md may be followed: caught up, or waited long enough. */
export async function waitToFollowSession(gate: SyncGate): Promise<void> {
	if (gate.isOpen) return;
	let timer = 0;
	const expired = new Promise<void>((resolve) => {
		timer = window.setTimeout(() => {
			log.warn("sync-gate", "LiveSync has not caught up; following the session from this device's Prisma.md");
			resolve();
		}, SESSION_HOLD_MAX_MS);
	});
	await Promise.race([gate.whenOpen(), expired]);
	window.clearTimeout(timer);
}
