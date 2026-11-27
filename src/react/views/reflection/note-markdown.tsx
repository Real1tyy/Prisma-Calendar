import { Component, MarkdownRenderer, type App } from "obsidian";
import { memo, useCallback, useEffect, useRef, type MouseEvent } from "react";

import { cls, tid } from "../../../constants";

interface NoteMarkdownProps {
	app: App;
	markdown: string;
	sourcePath: string;
}

/**
 * Renders a note body through Obsidian's own renderer so callouts, embeds and
 * links look exactly as they do in reading view.
 */
export const NoteMarkdown = memo(function NoteMarkdown({ app, markdown, sourcePath }: NoteMarkdownProps) {
	const hostRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		// A fresh target per render: a render still resolving after the next body
		// arrives appends into a detached node instead of doubling the content.
		const target = document.createElement("div");
		host.appendChild(target);
		// Scoped to this body so embeds and their listeners tear down when the
		// card moves on — the long-lived plugin would leak them.
		const component = new Component();
		component.load();
		void MarkdownRenderer.render(app, markdown, target, sourcePath, component);
		return () => {
			component.unload();
			target.remove();
		};
	}, [app, markdown, sourcePath]);

	// Rendered internal links are plain anchors outside a MarkdownView, so the
	// workspace never sees the click unless it is forwarded.
	const handleClick = useCallback(
		(e: MouseEvent<HTMLDivElement>) => {
			const link = (e.target as HTMLElement).closest("a.internal-link");
			const href = link?.getAttribute("data-href") ?? link?.getAttribute("href");
			if (!href) return;
			e.preventDefault();
			void app.workspace.openLinkText(href, sourcePath, e.metaKey || e.ctrlKey);
		},
		[app, sourcePath]
	);

	return (
		<div
			ref={hostRef}
			className={`markdown-rendered ${cls("reflection-note-body")}`}
			data-testid={tid("reflection-note-body")}
			onClick={handleClick}
		/>
	);
});
