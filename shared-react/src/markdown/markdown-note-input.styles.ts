export function buildMarkdownNoteInputStyles(p: string): string {
	const root = `${p}markdown-note-input`;
	return `
.${root} {
	display: flex;
	flex-direction: column;
	gap: var(--size-4-1);
	width: 100%;
}
.${root}-modes {
	display: inline-flex;
	align-self: flex-end;
	border: 1px solid var(--background-modifier-border);
	border-radius: var(--radius-s);
	overflow: hidden;
}
.${root} .${root}-mode {
	padding: 2px var(--size-4-2);
	height: auto;
	border: none;
	border-radius: 0;
	box-shadow: none;
	background: transparent;
	color: var(--text-muted);
	font-size: var(--font-ui-smaller);
}
.${root} .${root}-mode[aria-pressed="true"] {
	background: var(--background-modifier-active-hover);
	color: var(--text-normal);
}
/* Obsidian's phone stylesheet pads every editor inside a workspace leaf below its
   floating header (--view-top-spacing-markdown), which is an empty band in an
   embedded input. Its mobile --input-radius is a 44px touch radius, too round for a box. */
.${root}-editor {
	--view-top-spacing: 0px;
	--view-top-spacing-markdown: 0px;
	border: 1px solid var(--background-modifier-border);
	border-radius: var(--radius-s);
	background: var(--background-primary);
	cursor: text;
}
.${root}-editor:focus-within {
	border-color: var(--interactive-accent);
}
.${root}-editor .cm-scroller {
	padding: 0;
}
/* The editable element fills the whole box and carries the padding. Obsidian
   sizes it to its text, and a touch keyboard opens only for a tap on it, so the
   padding and the space below the text were dead to a tap on iOS. Outranks
   Obsidian's .markdown-source-view.mod-cm6 .cm-content rule. */
.${root}-editor .markdown-source-view.mod-cm6 .cm-content {
	box-sizing: border-box;
	min-height: var(--${root}-min-height);
	padding: var(--size-4-2) var(--size-4-3);
}
.${root} .${root}-raw {
	width: 100%;
	resize: vertical;
}
/* A phone-width pane is a touch surface even when the pointer reports fine. */
@media (pointer: coarse), (max-width: 768px) {
	.${root} .${root}-mode {
		min-height: 44px;
		min-width: 64px;
		padding: var(--size-4-1) var(--size-4-3);
	}
}
`;
}
