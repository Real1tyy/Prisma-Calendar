import { renderReactInline } from "@real1ty/obsidian-plugins-react";
import type { App } from "obsidian";
import { createElement } from "react";
import { distinctUntilChanged, filter, map } from "rxjs";

import { cls, CSS_PREFIX } from "../../constants";
import { EventLoadProgress } from "../../react/views/event-load-progress";
import type { EventFeed } from "./event-feed";

/**
 * Shows a feed's progress over the calendar inside `parent`. The host goes ahead
 * of the calendar, so it can stick under the toolbar while a long year scrolls,
 * and beside its element, whose children FullCalendar owns.
 */
export function mountEventLoadProgress(parent: HTMLElement, feed: EventFeed, app: App): () => void {
	const host = createDiv(cls("event-load-progress-mount"));
	parent.prepend(host);

	const positioning = feed.progress$
		.pipe(
			map((progress) => progress !== null),
			distinctUntilChanged(),
			filter((isLoading) => isLoading)
		)
		.subscribe(() => {
			const toolbar = parent.querySelector(".fc-header-toolbar");
			host.style.top = `${Math.round(toolbar?.getBoundingClientRect().height ?? 0)}px`;
		});
	const unmount = renderReactInline(host, createElement(EventLoadProgress, { progress$: feed.progress$ }), app, {
		cssPrefix: CSS_PREFIX,
	});

	return () => {
		positioning.unsubscribe();
		unmount();
		host.remove();
	};
}
