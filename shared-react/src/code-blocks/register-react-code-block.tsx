import { MarkdownRenderChild, type App, type Plugin } from "obsidian";
import { useEffect, useState, type ReactNode } from "react";
import type { z } from "zod";

import { renderReactInline, type RenderReactInlineOptions } from "../react-inline";
import { CodeBlockError } from "./code-block-error";
import { parseJsonCodeBlock, type CodeBlockFailure, type CodeBlockRead } from "./parse-json-code-block";

export interface ReactCodeBlockContext {
	sourcePath: string;
}

interface CodeBlockPresentation<T> {
	fence: string;
	render: (data: T, context: ReactCodeBlockContext) => ReactNode | Promise<ReactNode>;
	cssPrefix?: string | undefined;
	testIdPrefix?: string | undefined;
	renderInvalid?: ((failure: CodeBlockFailure, context: ReactCodeBlockContext) => ReactNode) | undefined;
	renderLoading?: ((context: ReactCodeBlockContext) => ReactNode) | undefined;
	/** Subscribe only while mounted; return the disposer for the subscription. */
	subscribe?: ((refresh: () => void, context: ReactCodeBlockContext) => () => void) | undefined;
}

export type ReactCodeBlockOptions<T> = CodeBlockPresentation<T> &
	(
		| { schema: z.ZodType<T>; emptyValue?: T | undefined; parse?: undefined }
		| { parse: (source: string) => CodeBlockRead<T>; schema?: undefined; emptyValue?: undefined }
	);

// Obsidian can run a processor again for the same element before retiring its old child.
const mountedChildren = new WeakMap<HTMLElement, () => void>();

export function createReactCodeBlockChild(
	containerEl: HTMLElement,
	app: App,
	content: ReactNode,
	mountOptions: RenderReactInlineOptions = {}
): MarkdownRenderChild {
	const child = new MarkdownRenderChild(containerEl);
	let unmount: (() => void) | null = null;
	let retired = false;
	const dispose = (): void => {
		retired = true;
		unmount?.();
		unmount = null;
		if (mountedChildren.get(containerEl) === dispose) mountedChildren.delete(containerEl);
	};
	mountedChildren.get(containerEl)?.();
	mountedChildren.set(containerEl, dispose);
	child.onload = () => {
		if (retired || unmount) return;
		unmount = renderReactInline(containerEl, content, app, mountOptions);
	};
	child.onunload = dispose;
	return child;
}

function CodeBlockContent<T>({
	options,
	read,
	context,
}: {
	options: ReactCodeBlockOptions<T>;
	read: CodeBlockRead<T>;
	context: ReactCodeBlockContext;
}) {
	const [content, setContent] = useState<ReactNode>(() => options.renderLoading?.(context) ?? null);
	useEffect(() => {
		const invalid = (failure: CodeBlockFailure): ReactNode =>
			options.renderInvalid?.(failure, context) ?? <CodeBlockError fence={options.fence} failure={failure} />;

		let generation = 0;
		const refresh = (): void => {
			const current = ++generation;
			try {
				const result = read.kind === "ok" ? options.render(read.value, context) : invalid(read);
				if (result instanceof Promise) {
					void result.then(
						(node) => {
							if (current === generation) setContent(node);
						},
						(error: unknown) => {
							if (current === generation) setContent(invalid({ raw: "", error: String(error) }));
						}
					);
				} else setContent(result);
			} catch (error) {
				setContent(invalid({ raw: "", error: String(error) }));
			}
		};
		refresh();
		const unsubscribe = read.kind === "ok" ? options.subscribe?.(refresh, context) : undefined;
		return () => {
			++generation;
			unsubscribe?.();
		};
	}, [options, read, context]);
	return content;
}

export function registerReactCodeBlock<T>(plugin: Plugin, options: ReactCodeBlockOptions<T>): void {
	plugin.registerMarkdownCodeBlockProcessor(options.fence, (source, el, ctx) => {
		const context: ReactCodeBlockContext = { sourcePath: ctx.sourcePath };
		let read: CodeBlockRead<T>;
		try {
			read = options.parse ? options.parse(source) : parseJsonCodeBlock(source, options.schema, options.emptyValue);
		} catch (error) {
			read = { kind: "invalid", raw: source, error: String(error) };
		}
		ctx.addChild(
			createReactCodeBlockChild(el, plugin.app, <CodeBlockContent options={options} read={read} context={context} />, {
				cssPrefix: options.cssPrefix,
				testIdPrefix: options.testIdPrefix,
			})
		);
	});
}
