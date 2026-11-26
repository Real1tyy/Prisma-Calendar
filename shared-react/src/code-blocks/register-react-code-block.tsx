import { MarkdownRenderChild, type App, type Plugin } from "obsidian";
import type { ReactNode } from "react";
import type { z } from "zod";

import { renderReactInline, type RenderReactInlineOptions } from "../react-inline";
import { CodeBlockError } from "./code-block-error";
import { parseJsonCodeBlock, type CodeBlockFailure } from "./parse-json-code-block";

export interface ReactCodeBlockContext {
	/** Path of the note the block lives in — how a plugin finds which of its stores owns it. */
	sourcePath: string;
}

export interface ReactCodeBlockOptions<T> {
	fence: string;
	schema: z.ZodType<T>;
	/** Receives the parsed, schema-validated body. Never called for an invalid block. */
	render: (data: T, context: ReactCodeBlockContext) => ReactNode;
	cssPrefix?: string | undefined;
	testIdPrefix?: string | undefined;
	/** Treat a blank body as this value; without it a blank body is invalid. */
	emptyValue?: T | undefined;
	/** Replaces the default `CodeBlockError` for malformed or schema-invalid bodies. */
	renderInvalid?: ((failure: CodeBlockFailure, context: ReactCodeBlockContext) => ReactNode) | undefined;
}

/**
 * A `MarkdownRenderChild` that mounts `content` for the block's lifetime. A factory, not a
 * subclass: `class … extends MarkdownRenderChild` would run at import time and break every
 * plugin test suite whose `obsidian` mock lacks that class, just for importing this package.
 */
export function createReactCodeBlockChild(
	containerEl: HTMLElement,
	app: App,
	content: ReactNode,
	mountOptions: RenderReactInlineOptions = {}
): MarkdownRenderChild {
	const child = new MarkdownRenderChild(containerEl);
	let unmount: (() => void) | null = null;
	child.onload = () => {
		unmount = renderReactInline(containerEl, content, app, mountOptions);
	};
	child.onunload = () => {
		unmount?.();
		unmount = null;
	};
	return child;
}

/**
 * The plugin-side DSL for data code fences: name the fence, give the schema, render the
 * data. Registration, mounting/unmounting, JSON parsing, validation and the invalid state
 * all live here, so every fence in every plugin behaves the same.
 */
export function registerReactCodeBlock<T>(plugin: Plugin, options: ReactCodeBlockOptions<T>): void {
	const { fence, schema, render, emptyValue, renderInvalid, cssPrefix, testIdPrefix } = options;
	plugin.registerMarkdownCodeBlockProcessor(fence, (source, el, ctx) => {
		const context: ReactCodeBlockContext = { sourcePath: ctx.sourcePath };
		const read = parseJsonCodeBlock(source, schema, emptyValue);
		const content =
			read.kind === "ok"
				? render(read.value, context)
				: (renderInvalid?.(read, context) ?? <CodeBlockError fence={fence} failure={read} />);
		ctx.addChild(createReactCodeBlockChild(el, plugin.app, content, { cssPrefix, testIdPrefix }));
	});
}
