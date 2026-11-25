import { sanitizeForFilename } from "@real1ty/obsidian-plugins";
import { TFile, type App } from "obsidian";

import type { Frontmatter } from "../types";
import { generateUniqueEventPath } from "../utils/events/file-naming";
import { extractZettelId, removeZettelId } from "../utils/events/zettel-id";
import type { CalendarBundle } from "./calendar-bundle";

/**
 * Gives an existing event a new title, the way the calendar names events: the
 * title property when the calendar configures one, otherwise the file name
 * (keeping its ZettelID). Returns the event's path afterwards — it changes when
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
			await bundle.fileRepository.writeFrontmatter(file.path, (fm: Frontmatter) => {
				fm[titleProp] = title;
			});
		}
		return file.path;
	}

	const cleanNew = sanitizeForFilename(removeZettelId(title), { style: "preserve" });
	const cleanOld = removeZettelId(file.basename);
	if (!cleanNew || cleanNew === cleanOld) return file.path;

	const zettel = extractZettelId(file.basename);
	const newBasename = zettel ? `${cleanNew}-${zettel}` : cleanNew;
	const { fullPath } = generateUniqueEventPath(app, file.parent?.path || "", newBasename);
	await app.fileManager.renameFile(file, fullPath);
	return fullPath;
}
