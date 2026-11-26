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
.${root}-editor {
	border: 1px solid var(--background-modifier-border);
	border-radius: var(--input-radius, var(--radius-s));
	padding: var(--size-4-2) var(--size-4-3);
	background: var(--background-primary);
	cursor: text;
}
.${root}-editor:focus-within {
	border-color: var(--interactive-accent);
}
.${root}-editor .cm-editor {
	min-height: inherit;
}
.${root}-editor .cm-scroller {
	padding: 0;
}
.${root}-editor .cm-content {
	padding: 0;
}
.${root} .${root}-raw {
	width: 100%;
	resize: vertical;
}
@media (pointer: coarse) {
	.${root} .${root}-mode {
		min-height: 32px;
		padding: var(--size-4-1) var(--size-4-3);
	}
}
`;
}
