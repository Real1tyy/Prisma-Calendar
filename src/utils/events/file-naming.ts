import { generateZettelId, getUniqueFilePathFromFull, isFolderNote } from "@real1ty/obsidian-plugins";
import { getFrontMatterInfo, parseYaml, TFile, type App } from "obsidian";

import { log } from "../../core/logging";
import type { Frontmatter } from "../../types";
import type { CalendarEventSource } from "../../types/event-source";
import type { SingleCalendarConfig } from "../../types/settings";
import {
	extractZettelId,
	hasTimestamp,
	parseValidZettelId,
	removeZettelId,
	toZettelIdFrontmatterValue,
} from "./zettel-id";

const normalizeBasePath = (directory: string): string => (directory ? `${directory.replace(/\/+$/, "")}/` : "");

/**
 * Generates a unique ZettelID by checking if the resulting path already exists.
 * If it does, increments the ID until an unused one is found.
 */
export const generateUniqueZettelId = (app: App, basePath: string, baseNameWithoutZettel: string): string => {
	let zettelIdStr = String(generateZettelId());
	let attempts = 0;
	const maxAttempts = 1000;

	while (attempts < maxAttempts) {
		const testPath = `${basePath}${baseNameWithoutZettel}-${zettelIdStr}.md`;
		const existing = app.vault.getAbstractFileByPath(testPath);

		if (!existing) {
			return zettelIdStr;
		}

		const numericId = Number.parseInt(zettelIdStr, 10);
		const incrementedId = numericId + 1;
		zettelIdStr = incrementedId.toString().padStart(14, "0");
		attempts++;
	}

	return `${String(generateZettelId())}${Math.floor(Math.random() * 1000)}`;
};

/**
 * Generates a unique file path with ZettelID for event files.
 * If the basename already contains a Prisma ZettelID, uses it as-is without adding a new one.
 * Returns both the filename and full path with a guaranteed unique ZettelID.
 */
export const generateUniqueEventPath = (
	app: App,
	directory: string,
	baseName: string
): { filename: string; fullPath: string; zettelId: string } => {
	const basePath = normalizeBasePath(directory);

	if (hasTimestamp(baseName)) {
		const existingZettelId = extractZettelId(baseName);
		if (!existingZettelId) {
			throw new Error(
				"Prisma ZettelID not found in basename, but hasTimestamp returned true, this should never happen. Please create an issue."
			);
		}
		const fullPath = `${basePath}${baseName}.md`;
		if (!app.vault.getAbstractFileByPath(fullPath)) {
			return { filename: baseName, fullPath, zettelId: existingZettelId };
		}
		const strippedName = removeZettelId(baseName);
		const zettelId = generateUniqueZettelId(app, basePath, strippedName);
		const filename = `${strippedName}-${zettelId}`;
		return { filename, fullPath: `${basePath}${filename}.md`, zettelId };
	}

	const zettelId = generateUniqueZettelId(app, basePath, baseName);
	const filename = `${baseName}-${zettelId}`;
	const fullPath = `${basePath}${filename}.md`;

	return { filename, fullPath, zettelId };
};

/**
 * Computes the destination path for moving a file into another directory while
 * preserving its basename. If the desired path collides with an existing file,
 * a numeric suffix is appended. Returns the current path unchanged if the file
 * is already at the desired location.
 */
export const computeMovePath = (app: App, file: TFile, targetDirectory: string): string => {
	const folder = targetDirectory.replace(/\/+$/, "");
	const desiredPath = `${folder ? `${folder}/` : ""}${file.basename}.md`;
	if (desiredPath === file.path) return file.path;
	return getUniqueFilePathFromFull(app, desiredPath);
};

const readExistingZettelId = async (app: App, target: unknown, zettelIdProp: string): Promise<string | null> => {
	if (!(target instanceof TFile)) return null;
	const cached = app.metadataCache.getFileCache(target)?.frontmatter;
	if (cached) return parseValidZettelId(cached[zettelIdProp]);

	const content = await app.vault.cachedRead(target);
	if (typeof content !== "string") return null;
	const fmInfo = getFrontMatterInfo(content);
	if (!fmInfo.exists) return null;
	const parsed = parseYaml(fmInfo.frontmatter) as Frontmatter | null;
	return parseValidZettelId(parsed?.[zettelIdProp]);
};

/**
 * Ensures a file has a ZettelID embedded in both its filename and frontmatter.
 * When the filename lacks a ZettelID, prefers a valid 14-digit ID already present
 * in `settings.zettelIdProp` (leaving frontmatter untouched) before minting `<now>`.
 * If the preferred `<name>-<id>.md` target already exists and carries the same
 * `zettelIdProp`, leaves the duplicate incoming file unrenamed instead of minting `<now>`.
 */
export const ensureFileHasZettelId = async (
	repo: ZettelIdWriter,
	file: TFile,
	settings: SingleCalendarConfig,
	frontmatter?: Frontmatter
): Promise<{ zettelId: string; file: TFile }> => {
	const zettelIdProp = settings.zettelIdProp;
	const existingZettelId = extractZettelId(file.basename);

	if (existingZettelId) {
		if (zettelIdProp) {
			await repo.writeFrontmatter(file.path, (fm) => {
				if (!fm[zettelIdProp]) {
					fm[zettelIdProp] = toZettelIdFrontmatterValue(existingZettelId);
				}
			});
		}
		return { zettelId: existingZettelId, file };
	}

	// Folder notes must not be renamed — it would break the folder structure
	if (isFolderNote(file.path)) return { zettelId: "", file };

	const baseNameWithoutZettel = file.basename;
	const directory = file.parent?.path || "";
	const sourceFrontmatter = frontmatter ?? repo.app.metadataCache.getFileCache(file)?.frontmatter;
	const existingPropZettelId = zettelIdProp ? parseValidZettelId(sourceFrontmatter?.[zettelIdProp]) : null;

	if (existingPropZettelId && zettelIdProp) {
		const preferredPath = `${normalizeBasePath(directory)}${baseNameWithoutZettel}-${existingPropZettelId}.md`;
		const existingAtPreferred = repo.app.vault.getAbstractFileByPath(preferredPath);
		if (!existingAtPreferred) {
			// Reuse the note's own 14-digit property ID without rewriting frontmatter
			// so creation identity stays intact and concurrent devices converge identically.
			await repo.renameByPath(file.path, preferredPath);
			return { zettelId: existingPropZettelId, file };
		}
		const targetZettelId = await readExistingZettelId(repo.app, existingAtPreferred, zettelIdProp);
		if (targetZettelId === existingPropZettelId) {
			log.warn("indexing", "Skipping ZettelID rename because target already carries the same ZettelID", {
				filePath: file.path,
				existingPath: preferredPath,
				zettelId: existingPropZettelId,
			});
			return { zettelId: existingPropZettelId, file };
		}
	}

	const { fullPath, zettelId } = generateUniqueEventPath(repo.app, directory, baseNameWithoutZettel);

	// Both writes go through the repository: the rename refuses while the index
	// is not ready, and the frontmatter write queues behind any write already
	// pending on this note (the TFile stays the same object through the rename).
	await repo.renameByPath(file.path, fullPath);

	if (zettelIdProp) {
		await repo.writeFrontmatter(file.path, (fm) => {
			fm[zettelIdProp] = toZettelIdFrontmatterValue(zettelId);
		});
	}

	return { zettelId, file };
};

/** The repository surface a ZettelID assignment needs: the gated rename and the queued frontmatter write. */
export type ZettelIdWriter = Pick<CalendarEventSource, "renameByPath" | "writeFrontmatter"> & { readonly app: App };
