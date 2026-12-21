//! The one module allowed to reach into Obsidian internals for an editor. Obsidian
//! builds its live-preview editor only from a MarkdownView inside a leaf; the embed
//! registry's Markdown embed carries the same editor class, which is how it is
//! recovered here (the technique the community Kanban plugin uses). Everything is
//! feature-detected: when the internals are missing this returns null and callers
//! fall back to a plain textarea. See
//! [[decision-markdown-content-renders-and-edits-natively-through-shared-primitives]].

import { TFile, type App } from "obsidian";

export interface NativeMarkdownEditor {
	getValue(): string;
	/** Replaces the content without reporting it through `onChange`. */
	setValue(value: string): void;
	focus(): void;
	/** True while Obsidian's Vim key bindings hold the editor in insert or visual mode. */
	isInVimEditingMode(): boolean;
	/** Puts Vim in insert mode at the cursor; a no-op without Vim key bindings. */
	enterVimInsertMode(): void;
	/** The element that receives keystrokes — where a test id belongs. */
	readonly contentEl: HTMLElement | null;
	destroy(): void;
}

export interface NativeMarkdownEditorOptions {
	app: App;
	container: HTMLElement;
	value: string;
	onChange: (value: string) => void;
	sourcePath?: string | undefined;
}

// The editor calls back into its owner (a MarkdownView in the app); these are
// the hooks it needs outside one. Scroll sync has nothing to sync with here.
interface InternalEditorOwner {
	app: App;
	file?: TFile;
	onMarkdownScroll: () => void;
	syncScroll: () => void;
	getMode: () => "source";
	editMode?: unknown;
	editor?: unknown;
}

interface VimState {
	insertMode?: boolean;
	visualMode?: boolean;
}

interface VimAdapter {
	state?: { vim?: VimState };
}

// Obsidian publishes its CodeMirror Vim adapter as a global (the Vimrc plugin relies on it).
interface WindowWithVim {
	CodeMirrorAdapter?: { Vim?: { enterInsertMode?(adapter: VimAdapter): void } };
}

interface InternalMarkdownEditor {
	set(value: string, clear?: boolean): void;
	get?(): string;
	// `cm` is the CodeMirror view; with Vim on, its `cm` adapter carries the Vim state.
	editor?: { getValue(): string; focus(): void; cm?: { cm?: VimAdapter } };
	containerEl?: HTMLElement;
	owner?: InternalEditorOwner;
	unload?(): void;
	destroy?(): void;
	onUpdate?(update: { docChanged: boolean }, changed: boolean): void;
}

type InternalMarkdownEditorClass = new (
	app: App,
	container: HTMLElement,
	owner: InternalEditorOwner
) => InternalMarkdownEditor;

interface InternalEmbed {
	editable: boolean;
	editMode?: object;
	showEditor(): void;
	load?(): void;
	unload(): void;
}

interface AppWithEmbedRegistry {
	embedRegistry?: {
		embedByExtension?: {
			md?: (ctx: { app: App; containerEl: HTMLElement; state: object }, file: null, subpath: string) => InternalEmbed;
		};
	};
}

const editorClassCache = new WeakMap<App, InternalMarkdownEditorClass | null>();

function resolveEditorClass(app: App): InternalMarkdownEditorClass | null {
	if (editorClassCache.has(app)) return editorClassCache.get(app) ?? null;
	let resolved: InternalMarkdownEditorClass | null = null;
	try {
		const factory = (app as unknown as AppWithEmbedRegistry).embedRegistry?.embedByExtension?.md;
		if (factory) {
			const embed = factory({ app, containerEl: document.createElement("div"), state: {} }, null, "");
			embed.load?.();
			embed.editable = true;
			embed.showEditor();
			// editMode is a subclass of the reusable editor; its parent prototype is the class.
			const parent = embed.editMode ? (Object.getPrototypeOf(Object.getPrototypeOf(embed.editMode)) as object) : null;
			embed.unload();
			const ctor = parent ? (parent as { constructor?: unknown }).constructor : undefined;
			if (typeof ctor === "function") resolved = ctor as InternalMarkdownEditorClass;
		}
	} catch {
		resolved = null;
	}
	editorClassCache.set(app, resolved);
	return resolved;
}

export function isNativeMarkdownEditorAvailable(app: App): boolean {
	return resolveEditorClass(app) !== null;
}

export function createNativeMarkdownEditor(options: NativeMarkdownEditorOptions): NativeMarkdownEditor | null {
	const EditorClass = resolveEditorClass(options.app);
	if (!EditorClass) return null;

	let suppressChange = false;
	let instance: InternalMarkdownEditor;
	try {
		const owner: InternalEditorOwner = {
			app: options.app,
			onMarkdownScroll: () => {},
			syncScroll: () => {},
			getMode: () => "source",
		};
		const file = options.sourcePath ? options.app.vault.getAbstractFileByPath(options.sourcePath) : null;
		if (file instanceof TFile) owner.file = file;

		instance = new EditorClass(options.app, options.container, owner);
		owner.editMode = instance;
		owner.editor = instance.editor;

		const baseOnUpdate = instance.onUpdate?.bind(instance);
		instance.onUpdate = (update, changed) => {
			baseOnUpdate?.(update, changed);
			if (!update.docChanged || suppressChange) return;
			options.onChange(readValue(instance));
		};

		suppressChange = true;
		instance.set(options.value, true);
		suppressChange = false;
	} catch {
		options.container.replaceChildren();
		return null;
	}

	return {
		getValue: () => readValue(instance),
		setValue(value) {
			if (readValue(instance) === value) return;
			suppressChange = true;
			try {
				instance.set(value, false);
			} finally {
				suppressChange = false;
			}
		},
		focus: () => instance.editor?.focus(),
		isInVimEditingMode() {
			const vim = instance.editor?.cm?.cm?.state?.vim;
			return Boolean(vim?.insertMode || vim?.visualMode);
		},
		enterVimInsertMode() {
			const adapter = instance.editor?.cm?.cm;
			if (!adapter?.state?.vim || adapter.state.vim.insertMode) return;
			try {
				// Called directly rather than by sending `i`, which a user may have remapped.
				(window as WindowWithVim).CodeMirrorAdapter?.Vim?.enterInsertMode?.(adapter);
			} catch {
				// The internals moved: Vim stays in normal mode and the editor still works.
			}
		},
		get contentEl() {
			return options.container.querySelector<HTMLElement>(".cm-content");
		},
		destroy() {
			try {
				instance.unload?.();
				instance.destroy?.();
			} finally {
				options.container.replaceChildren();
			}
		},
	};
}

function readValue(instance: InternalMarkdownEditor): string {
	return instance.editor?.getValue() ?? instance.get?.() ?? "";
}
