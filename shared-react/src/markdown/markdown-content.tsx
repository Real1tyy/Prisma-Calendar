import { Component, MarkdownRenderer } from "obsidian";
import { memo, useCallback, useEffect, useRef, type MouseEvent } from "react";

import { useApp } from "../contexts/app-context";
import { cx } from "../utils/cx";
import { testIdAttr } from "../utils/test-id";

export interface MarkdownContentProps {
	markdown: string;
	/** The note the Markdown belongs to — resolves relative links and embeds. */
	sourcePath: string;
	className?: string | undefined;
	testId?: string | undefined;
}

/**
 * Read-only Markdown, rendered by Obsidian exactly as in reading view. See
 * [[decision-markdown-content-renders-and-edits-natively-through-shared-primitives]].
 */
export const MarkdownContent = memo(function MarkdownContent({
	markdown,
	sourcePath,
	className,
	testId,
}: MarkdownContentProps) {
	const app = useApp();
	const hostRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		// A fresh target per render: a render still resolving when the next one
		// starts appends into a detached node instead of doubling the content.
		const target = host.ownerDocument.createElement("div");
		host.appendChild(target);
		// Scoped to this render so embeds and their listeners tear down with it.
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
		<div ref={hostRef} className={cx("markdown-rendered", className)} onClick={handleClick} {...testIdAttr(testId)} />
	);
});
