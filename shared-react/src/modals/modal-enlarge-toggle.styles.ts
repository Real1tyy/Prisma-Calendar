// Sizing lives here; how a modal's own body uses the extra room (a textarea
// that grows, a scroll region that lengthens) is the consuming plugin's CSS,
// keyed off the `${p}modal-enlarged` class on the modal element.
export function buildModalEnlargeStyles(p: string): string {
	return `
body .modal-container.mod-dim .modal.${p}modal-enlarged {
	width: 96vw; max-width: 96vw; min-width: 0;
	height: 92vh; max-height: 92vh; min-height: 0;
}
.modal.${p}modal-enlarged > .modal-content {
	flex: 1; min-height: 0;
}
.${p}modal-enlarge-toggle {
	position: absolute;
	top: var(--size-2-3);
	right: calc(var(--size-2-3) + var(--icon-size, 18px) + var(--size-4-5));
	z-index: 1;
}
.is-phone .${p}modal-enlarge-toggle { display: none; }
body:not(.is-phone) .modal:has(.${p}modal-enlarge-toggle) .${p}preserved-form-window-actions,
body:not(.is-phone) .modal:has(.${p}modal-enlarge-toggle) .${p}feedback-window-actions {
	right: calc(2.9rem + var(--icon-size, 18px) + var(--size-4-5));
}
`;
}
