import { Scope } from "obsidian";
import {
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type FocusEvent,
	type RefObject,
} from "react";

import { useApp } from "../contexts/app-context";
import { useModalScope } from "../contexts/modal-scope-context";
import { useScopedStyles } from "../hooks/styles/use-styles";
import { testIdAttr } from "../utils/test-id";
import { buildMarkdownNoteInputStyles } from "./markdown-note-input.styles";
import {
	createNativeMarkdownEditor,
	isNativeMarkdownEditorAvailable,
	type NativeMarkdownEditor,
} from "./native-markdown-editor";

export type MarkdownNoteInputMode = "markdown" | "raw";

export interface MarkdownNoteInputProps {
	value: string;
	onChange: (value: string) => void;
	/** The note being edited — resolves links and embeds in Markdown mode. */
	sourcePath?: string | undefined;
	placeholder?: string | undefined;
	/** Lands on the element that takes keystrokes in either mode; tabs get `-mode-<mode>`. */
	testId?: string | undefined;
	/** Filled with the element that takes keystrokes, for focus management. */
	inputRef?: RefObject<HTMLElement | null> | undefined;
	/** Height of the editing area before it grows with its content. */
	minHeight?: string | undefined;
}

const MODE_LABELS: Record<MarkdownNoteInputMode, string> = { markdown: "Markdown", raw: "Raw" };
const MODES: readonly MarkdownNoteInputMode[] = ["markdown", "raw"];

/**
 * A note body editor: Obsidian's own live-preview editor in Markdown mode (the
 * default), a plain textarea in Raw mode. The mode is per instance and never
 * persisted. Without the native editor only Raw is offered. See
 * [[decision-markdown-content-renders-and-edits-natively-through-shared-primitives]].
 */
export const MarkdownNoteInput = memo(function MarkdownNoteInput({
	value,
	onChange,
	sourcePath,
	placeholder,
	testId,
	inputRef,
	minHeight = "8em",
}: MarkdownNoteInputProps) {
	const app = useApp();
	const modalScope = useModalScope();
	const { cls } = useScopedStyles("markdown-note-input", buildMarkdownNoteInputStyles);
	const detected = useMemo(() => isNativeMarkdownEditorAvailable(app), [app]);
	// Detection can pass and construction still fail on an Obsidian change; the
	// input then stays on Raw for its lifetime rather than showing an empty box.
	const [nativeFailed, setNativeFailed] = useState(false);
	const nativeAvailable = detected && !nativeFailed;
	const [selectedMode, setSelectedMode] = useState<MarkdownNoteInputMode>("markdown");
	const mode: MarkdownNoteInputMode = nativeAvailable ? selectedMode : "raw";

	const onChangeRef = useRef(onChange);
	const valueRef = useRef(value);
	useLayoutEffect(() => {
		onChangeRef.current = onChange;
		valueRef.current = value;
	});

	const editorHostRef = useRef<HTMLDivElement>(null);
	const editorRef = useRef<NativeMarkdownEditor | null>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		if (mode !== "markdown") return;
		const host = editorHostRef.current;
		if (!host) return;
		const editor = createNativeMarkdownEditor({
			app,
			container: host,
			value: valueRef.current,
			sourcePath,
			onChange: (next) => {
				valueRef.current = next;
				onChangeRef.current(next);
			},
		});
		if (!editor) {
			setNativeFailed(true);
			return;
		}
		editorRef.current = editor;
		const contentEl = editor.contentEl;
		if (contentEl && testId) contentEl.setAttribute("data-testid", testId);
		if (inputRef) inputRef.current = contentEl;
		return () => {
			editor.destroy();
			editorRef.current = null;
			if (inputRef) inputRef.current = null;
		};
	}, [app, mode, sourcePath, testId, inputRef]);

	// An outside change (a reload from disk, a reset) reaches the live editor
	// without being reported back as the user's edit.
	useEffect(() => {
		editorRef.current?.setValue(value);
	}, [value]);

	useLayoutEffect(() => {
		if (mode === "raw" && inputRef) inputRef.current = textareaRef.current;
	}, [mode, inputRef]);

	// Inside a workspace leaf, Obsidian moves focus back to the leaf after a click,
	// so a click into the editor would leave it unfocused. Hand focus back once the
	// click settles; the editor keeps the selection the click placed. Also makes a
	// click on the empty area below the text start typing.
	const reclaimFocus = useCallback(() => {
		const host = editorHostRef.current;
		if (!host) return;
		const win = host.ownerDocument.defaultView ?? window;
		win.requestAnimationFrame(() => {
			if (!host.contains(host.ownerDocument.activeElement)) editorRef.current?.focus();
		});
	}, []);

	// With Obsidian's Vim key bindings, Escape leaves insert or visual mode. Obsidian's
	// keymap hands Escape to the surrounding modal before the editor sees it, so while
	// Vim is in one of those modes a scope claims Escape without preventing it — the
	// editor still receives the key. Back in normal mode the scope is released and
	// Escape closes the modal as usual.
	const vimScopeRef = useRef<Scope | null>(null);
	const releaseVimEscape = useCallback(() => {
		const scope = vimScopeRef.current;
		if (!scope) return;
		vimScopeRef.current = null;
		app.keymap.popScope(scope);
	}, [app]);
	const syncVimEscape = useCallback(() => {
		if (!editorRef.current?.isInVimEditingMode()) {
			releaseVimEscape();
			return;
		}
		if (vimScopeRef.current) return;
		// Chained to the modal's scope, so its hotkeys (Ctrl/Cmd+Enter to save)
		// still fire while this scope sits on top in insert mode.
		const scope = new Scope(modalScope ?? app.scope);
		scope.register(null, "Escape", () => true);
		app.keymap.pushScope(scope);
		vimScopeRef.current = scope;
	}, [app, modalScope, releaseVimEscape]);
	const onEditorBlur = useCallback(
		(e: FocusEvent<HTMLDivElement>) => {
			if (!e.currentTarget.contains(e.relatedTarget)) releaseVimEscape();
		},
		[releaseVimEscape]
	);
	useEffect(() => releaseVimEscape, [mode, releaseVimEscape]);

	return (
		<div className={cls("")}>
			{nativeAvailable && (
				<div className={cls("modes")} role="group" aria-label="Editor mode">
					{MODES.map((option) => (
						<button
							key={option}
							type="button"
							className={cls("mode")}
							aria-pressed={mode === option}
							onClick={() => setSelectedMode(option)}
							{...testIdAttr(testId ? `${testId}-mode-${option}` : undefined)}
						>
							{MODE_LABELS[option]}
						</button>
					))}
				</div>
			)}
			{mode === "markdown" ? (
				<div
					ref={editorHostRef}
					className={cls("editor")}
					// The editable element inside sizes itself from this; see the styles.
					style={{ [`--${cls("")}-min-height`]: minHeight }}
					onPointerUp={reclaimFocus}
					onKeyUp={syncVimEscape}
					onFocus={syncVimEscape}
					onBlur={onEditorBlur}
				/>
			) : (
				<textarea
					ref={textareaRef}
					className={`setting-input ${cls("raw")}`}
					style={{ minHeight }}
					placeholder={placeholder}
					value={value}
					onChange={(e) => {
						valueRef.current = e.target.value;
						onChange(e.target.value);
					}}
					{...testIdAttr(testId)}
				/>
			)}
		</div>
	);
});
