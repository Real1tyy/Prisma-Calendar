/** Where a click belongs to a field or an editor, which must keep the focus it just took. */
const EDITING_SURFACES = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .cm-editor';

/**
 * Whether a click inside the calendar view should move focus to the view root, so
 * its keyboard shortcuts work. Never for a click in a field or note editor: taking
 * focus from one closes the on-screen keyboard as soon as it opens.
 */
export function shouldCalendarTakeFocus(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	return target.closest(EDITING_SURFACES) === null;
}
