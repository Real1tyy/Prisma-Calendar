import { createModalButtons as createModalButtonsBase } from "@real1ty/obsidian-plugins";

import { CSS_PREFIX } from "../constants";

export function createTextDiv(parent: HTMLElement, text: string, cls: string): HTMLDivElement {
	return parent.createDiv({ text, cls });
}

export function toggleEventHighlight(
	eventId: string,
	className: string,
	add: boolean,
	scope: ParentNode = activeDocument
): void {
	const elements = scope.querySelectorAll<HTMLElement>(`[data-event-id="${eventId}"]`);
	for (let i = 0; i < elements.length; i++) {
		elements[i].classList.toggle(className, add);
	}
}

export function isPointInsideElement(x: number, y: number, el: Element | null | undefined): boolean {
	if (!el) return false;
	const rect = el.getBoundingClientRect();
	return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * `isPointInsideElement`, but a zero-size element never reports a hit.
 *
 * Obsidian keeps a collapsed sidebar's leaf mounted at zero size, and a
 * degenerate rect still "contains" the points on its own edge — enough for an
 * ordinary calendar drag that happens to end on that coordinate to silently
 * unschedule the event. Use this whenever the target may be collapsed.
 */
export function isPointInsideVisibleElement(x: number, y: number, el: Element | null | undefined): boolean {
	if (!el) return false;
	const rect = el.getBoundingClientRect();
	if (rect.width <= 0 || rect.height <= 0) return false;
	return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

// ─── Modal Helpers ──────────────────────────────────────────

interface ModalButtonOptions {
	submitText: string;
	submitCls?: string;
	submitTestId?: string;
	cancelTestId?: string;
	onSubmit: () => void;
	onCancel: () => void;
}

export function createModalButtons(
	container: HTMLElement,
	options: ModalButtonOptions
): { submitButton: HTMLButtonElement; cancelButton: HTMLButtonElement } {
	return createModalButtonsBase(container, { ...options, prefix: CSS_PREFIX });
}
