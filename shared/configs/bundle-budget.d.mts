export interface BundleBudget {
	warnBytes: number;
	failBytes: number;
}

export type BundleBudgetLevel = "pass" | "warn" | "fail";

export const OBSIDIAN_SYNC_FILE_CAP_BYTES: number;
export const DEFAULT_BUNDLE_BUDGET: Readonly<BundleBudget>;
export const BUDGET_PACKAGE_FIELD: "bundleBudget";
export function resolveBundleBudget(override?: unknown): BundleBudget;
export const MODULE_SIZES_PATH: string;
export function readPluginBundleBudget(pluginDir: string): BundleBudget;
export function evaluateBundleBudget(bytes: number, budget?: BundleBudget): BundleBudgetLevel;
export function shortModuleId(id: string, pluginDir: string): string;
export function formatBytes(bytes: number): string;
export function describeBudget(budget: BundleBudget): string;
