import { renderReactInline } from "@real1ty/obsidian-plugins-react";
import { MarkdownRenderChild, type App } from "obsidian";
import type { ReactNode } from "react";

import { CSS_PREFIX } from "../constants";

/** Mounts a React tree into a Markdown code-block processor's element for the block's lifetime. */
export class ReactCodeBlockChild extends MarkdownRenderChild {
	private unmount: (() => void) | null = null;

	constructor(
		containerEl: HTMLElement,
		private readonly app: App,
		private readonly content: ReactNode
	) {
		super(containerEl);
	}

	override onload(): void {
		this.unmount = renderReactInline(this.containerEl, this.content, this.app, { cssPrefix: CSS_PREFIX });
	}

	override onunload(): void {
		this.unmount?.();
		this.unmount = null;
	}
}
