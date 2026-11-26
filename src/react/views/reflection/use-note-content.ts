import { extractContentAfterFrontmatter } from "@real1ty/obsidian-plugins";
import { TFile, type App } from "obsidian";
import { useEffect, useState } from "react";

import type { Frontmatter } from "../../../types";

export interface NoteContent {
	filePath: string;
	frontmatter: Frontmatter;
	body: string;
}

/**
 * Live frontmatter + body of one note. Re-reads on the metadata cache's
 * `changed` event, which fires for body-only edits too — the event store does
 * not, since a body edit changes no event field.
 */
export function useNoteContent(app: App, filePath: string): NoteContent | null {
	const [content, setContent] = useState<NoteContent | null>(null);

	useEffect(() => {
		let cancelled = false;

		const load = async (): Promise<void> => {
			const file = app.vault.getAbstractFileByPath(filePath);
			if (!(file instanceof TFile)) {
				if (!cancelled) setContent({ filePath, frontmatter: {}, body: "" });
				return;
			}
			const raw = await app.vault.cachedRead(file);
			if (cancelled) return;
			const cached = app.metadataCache.getFileCache(file)?.frontmatter;
			setContent({
				filePath,
				frontmatter: cached ? { ...cached } : {},
				body: extractContentAfterFrontmatter(raw),
			});
		};

		void load();
		const ref = app.metadataCache.on("changed", (file) => {
			if (file.path === filePath) void load();
		});
		return () => {
			cancelled = true;
			app.metadataCache.offref(ref);
		};
	}, [app, filePath]);

	// A stale result for the previous note must never render under the new title.
	return content?.filePath === filePath ? content : null;
}
