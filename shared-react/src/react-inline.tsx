import type { App } from "obsidian";
import { StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { AppContext } from "./contexts/app-context";
import { SharedReactThemeProvider } from "./contexts/theme-context";

export interface RenderReactInlineOptions {
	/** CSS prefix shared by the rendered subtree. */
	cssPrefix?: string | undefined;
	/**
	 * TestId prefix shared by the rendered subtree. Defaults to `cssPrefix`
	 * when omitted (so passing only `cssPrefix: "prisma-"` automatically
	 * prefixes auto-stamped testids with `"prisma-"`). Pass `""` explicitly
	 * for the unprefixed-testids mode used by shared plugin-agnostic modals.
	 */
	testIdPrefix?: string | undefined;
}

export function renderReactInline(
	container: HTMLElement,
	content: ReactNode,
	app: App,
	options?: RenderReactInlineOptions
): () => void {
	const root: Root = createRoot(container);
	const testIdPrefix = options?.testIdPrefix ?? options?.cssPrefix;
	root.render(
		<StrictMode>
			<AppContext value={app}>
				<SharedReactThemeProvider
					cssPrefix={options?.cssPrefix}
					testIdPrefix={testIdPrefix}
					ownerDocument={container.ownerDocument}
				>
					{content}
				</SharedReactThemeProvider>
			</AppContext>
		</StrictMode>
	);

	return () => {
		root.unmount();
	};
}

export interface RenderReactInHostOptions extends RenderReactInlineOptions {
	/** Class stamped on the created host element. */
	hostClass?: string | undefined;
}

/**
 * Mounts `content` into a fresh child of `parent` and removes that child on teardown.
 * A dedicated host keeps two React roots from ever sharing one DOM container — two
 * roots unmounting over shared children throw `removeChild: not a child of this node`.
 */
export function renderReactInHost(
	parent: HTMLElement,
	content: ReactNode,
	app: App,
	options?: RenderReactInHostOptions
): () => void {
	const { hostClass, ...inlineOptions } = options ?? {};
	const host = hostClass ? parent.createDiv(hostClass) : parent.createDiv();
	const unmount = renderReactInline(host, content, app, inlineOptions);
	return () => {
		unmount();
		host.remove();
	};
}
