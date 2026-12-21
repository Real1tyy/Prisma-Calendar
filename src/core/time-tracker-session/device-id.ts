import { LocalKV, type KVBackend } from "@real1ty/obsidian-plugins";
import { z } from "zod";

const NAMESPACE = "prisma-calendar:time-tracker";
const SCOPE = "device-id";

/**
 * A stable, device-local id naming which device last changed a synced session.
 * Random by design and never part of a note: it is only shown in Prisma.md as
 * "Last changed on", and it is written to the session file solely on
 * a user gesture — so it cannot make two devices' automatic writes diverge
 * ([[decision-deterministic-automatic-writes-across-synced-devices]]).
 */
export function loadTimeTrackerDeviceId(backend?: KVBackend): string {
	const ids = new LocalKV({ namespace: NAMESPACE, schema: z.string().min(1), backend });
	return ids.getOrCreate(SCOPE, () => crypto.randomUUID());
}
