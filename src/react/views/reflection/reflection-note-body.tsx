import { MarkdownNoteInput, useDebouncedCommit } from "@real1ty/obsidian-plugins-react";
import { Notice } from "obsidian";
import { memo, useCallback } from "react";

import { tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";

const SAVE_DEBOUNCE_MS = 600;

interface ReflectionNoteBodyProps {
	bundle: CalendarBundle;
	filePath: string;
	/** The body on disk — adopted whenever no edit is waiting to be saved. */
	body: string;
}

/**
 * The note body, editable in place and saved to the note as you type. A
 * pending edit is flushed when the card unmounts (stepping to another event)
 * and is never replaced by a reload from disk.
 */
export const ReflectionNoteBody = memo(function ReflectionNoteBody({
	bundle,
	filePath,
	body,
}: ReflectionNoteBodyProps) {
	const save = useCallback(
		(next: string) => {
			bundle.fileRepository.replaceBodyByPath(filePath, next).catch((error: unknown) => {
				console.error("[Reflection] Failed to save note content:", error);
				new Notice("Couldn't save the note — see the console for details.");
			});
		},
		[bundle, filePath]
	);
	const { draft, setDraft } = useDebouncedCommit({ value: body, onCommit: save, debounceMs: SAVE_DEBOUNCE_MS });

	return (
		<MarkdownNoteInput
			value={draft}
			onChange={setDraft}
			sourcePath={filePath}
			placeholder="What did you do, run into, learn?"
			testId={tid("reflection-note-body")}
			minHeight="12rem"
		/>
	);
});
