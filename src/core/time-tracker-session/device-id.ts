import { LocalKV, type KVBackend } from "@real1ty/obsidian-plugins";
import { z } from "zod";

const NAMESPACE = "prisma-calendar:time-tracker";
const SCOPE = "device-id";

/**
 * A stable, device-local id naming who owns a synced time-tracker session.
 * Random by design and never part of a note: it only decides which device runs
 * the periodic end-time write, and it is written to the session file solely on
 * a user gesture — so it cannot make two devices' automatic writes diverge
 * ([[decision-deterministic-automatic-writes-across-synced-devices]]).
 */
export function loadTimeTrackerDeviceId(backend?: KVBackend): string {
	const kv = new LocalKV<string>({
		namespace: NAMESPACE,
		schema: z.string().min(1),
		...(backend ? { backend } : {}),
	});
	const existing = kv.get(SCOPE);
	if (existing) return existing;
	const created = crypto.randomUUID();
	kv.set(SCOPE, created);
	return created;
}
