/** Where a click belongs to a field or an editor, which must keep the focus it just took. */
const EDITING_SURFACES = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .cm-editor';

const NOTE_EDITOR = ".cm-editor";

/**
 * Whether a click inside the calendar view should move focus to the view root, so
 * its keyboard shortcuts work. Never for a click in a field or note editor: taking
 * focus from one closes the on-screen keyboard as soon as it opens.
 */
export function shouldCalendarTakeFocus(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	return target.closest(EDITING_SURFACES) === null;
}

/**
 * Focuses the view root when its leaf becomes active, unless a field or note editor
 * already holds focus: Obsidian also reports the leaf as activated while you tap
 * into one, and taking focus then closes the iOS keyboard the instant it opens.
 */
export function focusCalendarOnActivation(hostEl: HTMLElement): void {
	if (shouldCalendarTakeFocus(hostEl.ownerDocument.activeElement)) hostEl.focus();
}

/**
 * For the focus trace: where focus went when it left a note editor (`nothing` for a
 * plain blur), or null when the blur was not one — so a device log names the thief.
 */
export function describeEditorFocusLoss(blurred: EventTarget | null, next: EventTarget | null): string | null {
	if (!(blurred instanceof Element)) return null;
	const editor = blurred.closest(NOTE_EDITOR);
	if (!editor) return null;
	if (!(next instanceof Element)) return "nothing";
	if (editor.contains(next)) return null;
	return [next.tagName.toLowerCase(), ...Array.from(next.classList)].join(".");
}
