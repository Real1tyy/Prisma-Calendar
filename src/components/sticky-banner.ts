import { renderReactInHost } from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";
import { createElement } from "react";

import { cls, CSS_PREFIX } from "../constants";
import { StickyBanner } from "../react/views/sticky-banner";

export interface StickyBannerHandle {
	destroy(): void;
}

export function createStickyBanner(
	container: HTMLElement,
	app: App,
	message: string,
	onCancel: () => void
): StickyBannerHandle {
	const destroy = renderReactInHost(container, createElement(StickyBanner, { message, onCancel }), app, {
		cssPrefix: CSS_PREFIX,
		hostClass: cls("sticky-banner-mount"),
	});
	return { destroy };
}
