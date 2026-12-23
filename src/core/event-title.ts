import { frontmatterFields } from "@real1ty/obsidian-plugins";
import { TFile, type App } from "obsidian";

import type { Frontmatter } from "../types";
import { basenameForRetitle, generateUniqueEventPath } from "../utils/events/file-naming";
import type { CalendarBundle } from "./calendar-bundle";

/**
 * Gives an existing event a new title, the way the calendar names events: the
 * title property when the calendar configures one, otherwise the file name
 * (keeping its ZettelID and, on a recurring instance, its date). Returns the
 * event's path afterwards — it changes when
 * the file is renamed. A title equal to the current one writes nothing.
 */
export async function applyEventTitle(
	app: App,
	bundle: CalendarBundle,
	filePath: string,
	title: string,
	currentFrontmatter?: Frontmatter
): Promise<string> {
	const file = app.vault.getAbstractFileByPath(filePath);
	if (!(file instanceof TFile)) return filePath;

	const { titleProp } = bundle.settingsStore.currentSettings;
	if (titleProp) {
		const onDisk = currentFrontmatter ?? app.metadataCache.getFileCache(file)?.frontmatter ?? {};
		if (title !== onDisk[titleProp]) {
			await bundle.fileRepository.applyFrontmatterPatch(file.path, frontmatterFields({ [titleProp]: title }));
		}
		return file.path;
	}

	const newBasename = basenameForRetitle(file.basename, title);
	if (!newBasename) return file.path;

	const { fullPath } = generateUniqueEventPath(app, file.parent?.path || "", newBasename);
	await bundle.fileRepository.renameByPath(file.path, fullPath);
	return fullPath;
}
