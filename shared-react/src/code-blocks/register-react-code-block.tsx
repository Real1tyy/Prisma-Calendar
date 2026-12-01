import { MarkdownRenderChild, type App, type Plugin } from "obsidian";
import { Suspense, useCallback, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import type { z } from "zod";

import { LoadingStatus } from "../primitives/atoms/loading-status";
import { ErrorBoundary, type ErrorBoundaryFallbackProps } from "../primitives/layout/error-boundary";
import { renderReactInline, type RenderReactInlineOptions } from "../react-inline";
import { CodeBlockError, CodeBlockRuntimeError } from "./code-block-error";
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
	/** Called when a descendant throws during render, lifecycle, or constructor. */
	onError?: ((error: unknown, errorInfo: ErrorInfo, context: ReactCodeBlockContext) => void) | undefined;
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

type ContentState = { kind: "idle" } | { kind: "loading" } | { kind: "ready"; node: ReactNode };

function CodeBlockLoadingFallback({ renderLoading }: { renderLoading: () => ReactNode }) {
	return <>{renderLoading()}</>;
}

function CodeBlockContent<T>({
	options,
	read,
	context,
	renderLoading,
}: {
	options: ReactCodeBlockOptions<T>;
	read: CodeBlockRead<T>;
	context: ReactCodeBlockContext;
	renderLoading: () => ReactNode;
}) {
	const [state, setState] = useState<ContentState>({ kind: "idle" });
	useEffect(() => {
		const invalid = (failure: CodeBlockFailure): ReactNode =>
			options.renderInvalid?.(failure, context) ?? <CodeBlockError fence={options.fence} failure={failure} />;

		let generation = 0;
		let hasResolved = false;
		const refresh = (): void => {
			const current = ++generation;
			try {
				const result = read.kind === "ok" ? options.render(read.value, context) : invalid(read);
				if (result instanceof Promise) {
					if (!hasResolved) setState({ kind: "loading" });
					void result.then(
						(node) => {
							if (current === generation) {
								hasResolved = true;
								setState({ kind: "ready", node });
							}
						},
						(error: unknown) => {
							if (current === generation) {
								hasResolved = true;
								setState({ kind: "ready", node: invalid({ raw: "", error: String(error) }) });
							}
						}
					);
				} else {
					hasResolved = true;
					setState({ kind: "ready", node: result });
				}
			} catch (error) {
				hasResolved = true;
				setState({ kind: "ready", node: invalid({ raw: "", error: String(error) }) });
			}
		};
		refresh();
		const unsubscribe = read.kind === "ok" ? options.subscribe?.(refresh, context) : undefined;
		return () => {
			++generation;
			unsubscribe?.();
		};
	}, [options, read, context]);

	if (state.kind === "idle") return null;
	if (state.kind === "loading") return <>{renderLoading()}</>;
	return state.node;
}

function CodeBlockBoundary<T>({
	options,
	read,
	context,
}: {
	options: ReactCodeBlockOptions<T>;
	read: CodeBlockRead<T>;
	context: ReactCodeBlockContext;
}) {
	const renderLoading = useCallback(
		(): ReactNode => options.renderLoading?.(context) ?? <LoadingStatus label={`Loading ${options.fence} block…`} />,
		[options, context]
	);
	const renderErrorFallback = useCallback(
		({ error, reset }: ErrorBoundaryFallbackProps): ReactNode => (
			<CodeBlockRuntimeError fence={options.fence} error={error} onRetry={reset} />
		),
		[options.fence]
	);

	const handleError = useCallback(
		(error: unknown, errorInfo: ErrorInfo): void => {
			options.onError?.(error, errorInfo, context);
		},
		[options, context]
	);

	return (
		<ErrorBoundary resetKeys={[options, read, context]} fallback={renderErrorFallback} onError={handleError}>
			<Suspense fallback={<CodeBlockLoadingFallback renderLoading={renderLoading} />}>
				<CodeBlockContent options={options} read={read} context={context} renderLoading={renderLoading} />
			</Suspense>
		</ErrorBoundary>
	);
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
			createReactCodeBlockChild(el, plugin.app, <CodeBlockBoundary options={options} read={read} context={context} />, {
				cssPrefix: options.cssPrefix,
				testIdPrefix: options.testIdPrefix,
			})
		);
	});
}
