import { setIcon } from "obsidian";

export interface GestureIsolatedButtonOptions {
	cls: string | string[];
	/** Accessible name; also the hover tooltip. */
	label: string;
	onActivate: () => void;
	text?: string;
	/** Lucide icon id; takes precedence over `text`. */
	icon?: string;
	testId?: string;
}

/**
 * Every gesture a host surface might start from a press. A drag engine (FullCalendar,
 * a sortable list) listens for at least one of them, so all must be stopped here.
 */
const PRESS_EVENTS = ["pointerdown", "mousedown", "touchstart"] as const;

function swallow(e: Event): void {
	e.preventDefault();
	e.stopPropagation();
}

/**
 * A button that lives inside a gesture-owning surface — an event tile, a draggable row —
 * and must act on its own click without the surface starting a drag, selection or open.
 *
 * Imperative on purpose: these hosts are engine-rendered DOM that is discarded without an
 * unmount hook, so a React root per button would leak.
 */
export function createGestureIsolatedButton(
	parent: HTMLElement,
	options: GestureIsolatedButtonOptions
): HTMLButtonElement {
	const button = parent.createEl("button", {
		cls: options.cls,
		attr: {
			type: "button",
			title: options.label,
			"aria-label": options.label,
			...(options.testId ? { "data-testid": options.testId } : {}),
		},
		...(options.text && !options.icon ? { text: options.text } : {}),
	});
	if (options.icon) setIcon(button, options.icon);

	for (const type of PRESS_EVENTS) button.addEventListener(type, swallow);
	button.addEventListener("click", (e) => {
		swallow(e);
		options.onActivate();
	});
	return button;
}
