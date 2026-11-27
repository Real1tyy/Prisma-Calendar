/** Where a click belongs to a field or an editor, which must keep the focus it just took. */
const EDITING_SURFACES = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .cm-editor';

const NOTE_EDITOR = ".cm-editor";

function isEditing(el: Element | null): boolean {
	return el?.closest(EDITING_SURFACES) != null;
}

/**
 * Whether a click inside the calendar view should move focus to the view root, so
 * its keyboard shortcuts work. Never for a click in a field or note editor, nor
 * while one holds focus: taking focus from one closes the on-screen keyboard as
 * soon as it opens. The focus check matters because the target alone can lie —
 * live preview redraws the tapped line as the editor takes focus, so the click's
 * target is often detached and no longer inside `.cm-editor`.
 */
export function shouldCalendarTakeFocus(target: EventTarget | null): boolean {
	if (!(target instanceof Element) || !target.isConnected) return false;
	return !isEditing(target) && !isEditing(target.ownerDocument.activeElement);
}

/**
 * Focuses the view root when its leaf becomes active, unless a field or note editor
 * already holds focus, for the same keyboard reason as a click.
 */
export function focusCalendarOnActivation(hostEl: HTMLElement): void {
	if (!isEditing(hostEl.ownerDocument.activeElement)) hostEl.focus();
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
