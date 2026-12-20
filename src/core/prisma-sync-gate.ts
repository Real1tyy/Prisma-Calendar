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
	const waitSpan = log.startSpan("sync-gate", "prisma.sync-gate.wait");
	plugin.register(() => waitSpan.end());
	waitSpan.info("Waiting for LiveSync before writing to notes");
	void gate.whenOpen().then(() => {
		if (gate.isOpen) {
			const waitedMs = Date.now() - startedAt;
			waitSpan.setAttribute("waitedMs", waitedMs);
			waitSpan.info("LiveSync has caught up", { waitedMs });
			waitSpan.end();
		}
	});
	const subscription = gate.open$.subscribe((isOpen) => {
		waitSpan.debug(isOpen ? "Automatic writes allowed" : "Automatic writes held");
	});
	plugin.register(() => subscription.unsubscribe());
	return gate;
}

/** Resolves when the session in Prisma.md may be followed: caught up, or waited long enough. */
export async function waitToFollowSession(gate: SyncGate): Promise<void> {
	if (gate.isOpen) return;
	return log.withSpan("sync-gate", "prisma.sync-gate.follow-session", async (span) => {
		let timer = 0;
		const expired = new Promise<void>((resolve) => {
			timer = window.setTimeout(() => {
				span.setAttribute("timedOut", true);
				span.warn("LiveSync has not caught up; following the session from this device's Prisma.md");
				resolve();
			}, SESSION_HOLD_MAX_MS);
		});
		await Promise.race([gate.whenOpen(), expired]);
		window.clearTimeout(timer);
	});
}
