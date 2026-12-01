// The one definition of the plugin bundle-size budget, read by both the Vite build
// gate (vite-plugin-config.ts) and the `bundle-size.mjs` CLI so the two can never
// disagree. Plain ESM rather than TS: the Node script imports it without a loader.
//
// Why 5 MiB matters: Obsidian Sync Standard refuses to sync a single file above
// 5 MiB, and `main.js` is one file — a plugin past the cap silently stops reaching
// the user's other devices. See [[spec-add-plugin-bundle-size-breakdown-and-5-mb-budget-gate]].

import { readFileSync } from "node:fs";
import path from "node:path";

const MIB = 1024 * 1024;

export const OBSIDIAN_SYNC_FILE_CAP_BYTES = 5 * MIB;

export const DEFAULT_BUNDLE_BUDGET = Object.freeze({
	warnBytes: Math.round(4.5 * MIB),
	failBytes: Math.round(4.9 * MIB),
});

// A plugin may tighten (or, up to the Sync cap, loosen) its budget with a
// `"bundleBudget": { "warnBytes": n, "failBytes": n }` field in its package.json.
export const BUDGET_PACKAGE_FIELD = "bundleBudget";

export function resolveBundleBudget(override) {
	if (override === undefined || override === null) return { ...DEFAULT_BUNDLE_BUDGET };
	if (typeof override !== "object" || Array.isArray(override)) {
		throw new Error(`${BUDGET_PACKAGE_FIELD} must be an object of { warnBytes, failBytes }`);
	}
	const budget = { ...DEFAULT_BUNDLE_BUDGET, ...override };
	for (const key of ["warnBytes", "failBytes"]) {
		if (!Number.isInteger(budget[key]) || budget[key] <= 0) {
			throw new Error(`${BUDGET_PACKAGE_FIELD}.${key} must be a positive integer byte count`);
		}
	}
	if (budget.failBytes > OBSIDIAN_SYNC_FILE_CAP_BYTES) {
		throw new Error(
			`${BUDGET_PACKAGE_FIELD}.failBytes (${budget.failBytes}) exceeds the Obsidian Sync per-file cap ` +
				`(${OBSIDIAN_SYNC_FILE_CAP_BYTES}) — a bundle that large cannot sync`
		);
	}
	if (budget.warnBytes > budget.failBytes) {
		throw new Error(`${BUDGET_PACKAGE_FIELD}.warnBytes must not exceed failBytes`);
	}
	return budget;
}

// Written by sourcemap builds (vite-plugin-config.ts) and read by `bundle:analyze`:
// Rolldown's per-module rendered (pre-minify) lengths, which name the modules a
// sourcemap cannot — e.g. JSON from Vite's native JSON plugin, which emits no map.
export const MODULE_SIZES_PATH = "node_modules/.cache/bundle-size/modules.json";

export function readPluginBundleBudget(pluginDir) {
	const pkg = JSON.parse(readFileSync(path.join(pluginDir, "package.json"), "utf8"));
	return resolveBundleBudget(pkg[BUDGET_PACKAGE_FIELD]);
}

/** @returns {"pass" | "warn" | "fail"} */
export function evaluateBundleBudget(bytes, budget = DEFAULT_BUNDLE_BUDGET) {
	if (bytes >= budget.failBytes) return "fail";
	if (bytes >= budget.warnBytes) return "warn";
	return "pass";
}

// pnpm resolves packages into a global virtual store, so raw module ids are long
// `…/store/v11/links/@/<pkg>/<ver>/<hash>/node_modules/<pkg>/…` paths. Everything
// before the last `node_modules/` is install-location noise.
export function shortModuleId(id, pluginDir) {
	const normalized = id.replaceAll("\\", "/");
	const marker = normalized.lastIndexOf("node_modules/");
	if (marker !== -1) return normalized.slice(marker);
	return path.relative(pluginDir, id).replaceAll("\\", "/");
}

export function formatBytes(bytes) {
	const grouped = bytes.toLocaleString("en-US");
	if (bytes >= MIB) return `${grouped} B (${(bytes / MIB).toFixed(2)} MiB)`;
	if (bytes >= 1024) return `${grouped} B (${(bytes / 1024).toFixed(1)} KiB)`;
	return `${grouped} B`;
}

export function describeBudget(budget) {
	return (
		`warn ≥ ${formatBytes(budget.warnBytes)} · fail ≥ ${formatBytes(budget.failBytes)} · ` +
		`Obsidian Sync cap ${formatBytes(OBSIDIAN_SYNC_FILE_CAP_BYTES)}`
	);
}
