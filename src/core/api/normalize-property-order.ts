import { getUserFrontmatter } from "@real1ty/obsidian-plugins";
import { openConfirmation, openProgressModal } from "@real1ty/obsidian-plugins-react";
import { Notice, TFile, type App } from "obsidian";
import { createElement } from "react";

import { CSS_PREFIX, tid } from "../../constants";
import type CustomCalendarPlugin from "../../main";
import type { SingleCalendarConfig } from "../../types/settings";
import { enforceEventPropertyOrder } from "../../utils/frontmatter/ordering";
import { batchedPromiseAll } from "../../utils/obsidian";
import type { EventFileRepository } from "../event-file-repository";
import { log } from "../logging";

const MAX_LISTED_DEVIATIONS = 20;

export interface PropertyOrderDeviation {
	filePath: string;
	settings: SingleCalendarConfig;
	repository: Pick<EventFileRepository, "editFrontmatter">;
}

/**
 * Dry run: every indexed event file whose Prisma-owned key order deviates from the
 * configured order. Reads the metadata cache only — nothing is written — so the
 * caller can show the user exactly what a normalize pass would touch before it runs.
 */
export function detectPropertyOrderDeviations(plugin: CustomCalendarPlugin): PropertyOrderDeviation[] {
	const deviations: PropertyOrderDeviation[] = [];
	for (const bundle of plugin.calendarBundles) {
		const settings = bundle.settingsStore.currentSettings;
		for (const row of bundle.fileRepository.getTable().toArray()) {
			const file = plugin.app.vault.getAbstractFileByPath(row.filePath);
			if (!(file instanceof TFile)) continue;
			const probe = getUserFrontmatter(plugin.app, file);
			if (enforceEventPropertyOrder(probe, settings)) {
				deviations.push({ filePath: row.filePath, settings, repository: bundle.fileRepository });
			}
		}
	}
	return deviations;
}

/**
 * Rewrites each deviating file into the configured order (an empty edit, which the
 * table converges to that order). `onProgress` fires after every file so a progress UI can
 * track it; a file that vanished mid-run is skipped, not counted as failure.
 */
export async function applyPropertyOrder(
	app: App,
	deviations: readonly PropertyOrderDeviation[],
	onProgress?: (done: number, filePath: string) => void
): Promise<{ updated: number; failed: number }> {
	let updated = 0;
	let failed = 0;
	let done = 0;
	const concurrency = deviations[0]?.settings.fileConcurrencyLimit ?? 10;

	await batchedPromiseAll(
		deviations,
		async ({ filePath, repository }) => {
			if (app.vault.getAbstractFileByPath(filePath) instanceof TFile) {
				try {
					await repository.editFrontmatter(filePath, () => {});
					updated++;
				} catch (error) {
					failed++;
					log.error("api", "Failed to normalize property order", { filePath, error });
				}
			}
			done++;
			onProgress?.(done, filePath);
		},
		concurrency
	);

	return { updated, failed };
}

/**
 * The scripted normalize: the same detect → rewrite as the confirmation flow below, minus
 * the windows, for the `normalizePropertyOrder` API action. `dryRun` only reports.
 */
export async function normalizePropertyOrder(
	plugin: CustomCalendarPlugin,
	dryRun = false
): Promise<{ filePaths: string[]; updated: number; failed: number }> {
	const deviations = detectPropertyOrderDeviations(plugin);
	const filePaths = deviations.map((d) => d.filePath);
	if (dryRun || deviations.length === 0) return { filePaths, updated: 0, failed: 0 };

	const { updated, failed } = await applyPropertyOrder(plugin.app, deviations);
	log.info("api", "Normalized property order", { updated, failed });
	// Shown, not only returned: a run started from an `obsidian://` link has no other way to report it.
	if (failed > 0) new Notice(`Prisma Calendar: normalize property order failed on ${failed} file(s) — see the console`);
	return { filePaths, updated, failed };
}

/**
 * The user-facing normalize flow (settings button + palette command): detect
 * deviations → show them for confirmation → rewrite with a progress bar → report.
 * Ongoing writes keep files canonical on their own (eventual consistency); this is the
 * explicit one-shot convergence for an already-divergent vault — run on ONE device and
 * let sync propagate. See [[decision-deterministic-property-ordering]].
 */
export async function runNormalizePropertyOrder(plugin: CustomCalendarPlugin): Promise<void> {
	const deviations = detectPropertyOrderDeviations(plugin);
	if (deviations.length === 0) {
		new Notice("Prisma Calendar: every event file already uses the configured property order");
		return;
	}

	const confirmed = await openConfirmation<string[]>(plugin.app, {
		title: "Normalize property order?",
		message: `${deviations.length} event file(s) have Prisma properties out of the configured order. Rewriting them reorders only Prisma's own properties — your own keys keep their values and their order relative to each other. Run this on one device and let sync propagate.`,
		confirmLabel: `Normalize ${deviations.length} file(s)`,
		cancelLabel: "Cancel",
		testIdPrefix: tid("normalize-order-"),
		initialExtras: deviations.map((d) => d.filePath),
		// A vault can have thousands of deviating files — show a sample, not a wall.
		renderExtras: (paths) =>
			createElement(
				"ul",
				{ className: `${CSS_PREFIX}normalize-order-list`, "data-testid": tid("normalize-order-list") },
				[
					...paths.slice(0, MAX_LISTED_DEVIATIONS).map((path) => createElement("li", { key: path }, path)),
					...(paths.length > MAX_LISTED_DEVIATIONS
						? [
								createElement(
									"li",
									{ key: "__more", "data-testid": tid("normalize-order-list-more") },
									`…and ${paths.length - MAX_LISTED_DEVIATIONS} more`
								),
							]
						: []),
				]
			),
	});
	if (!confirmed) return;

	const progress = openProgressModal(plugin.app, {
		app: plugin.app,
		cssPrefix: CSS_PREFIX,
		total: deviations.length,
		title: "Normalizing property order...",
		statusTemplate: "Rewriting {current} of {total} files...",
	});

	const { updated, failed } = await applyPropertyOrder(plugin.app, deviations, (done, filePath) =>
		progress.updateProgress(done, filePath)
	);

	progress.showComplete([`${updated} file(s) normalized`, ...(failed > 0 ? [`${failed} failed (see console)`] : [])]);
	new Notice(
		failed > 0
			? `Prisma Calendar: normalized ${updated} file(s), ${failed} failed — see the console`
			: `Prisma Calendar: normalized property order on ${updated} file(s)`
	);
}
