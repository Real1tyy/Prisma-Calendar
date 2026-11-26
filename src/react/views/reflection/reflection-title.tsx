import { ObsidianIcon } from "@real1ty/obsidian-plugins-react";
import { Notice, type App } from "obsidian";
import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import { cls, tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import { applyEventTitle } from "../../../core/event-title";
import { validateEventTitle } from "../../../utils/events/title-validation";

interface ReflectionTitleProps {
	app: App;
	bundle: CalendarBundle;
	filePath: string;
	/** Title as shown, ZettelID already removed. */
	title: string;
	icon?: string | undefined;
}

/**
 * The card's heading. Clicking it does nothing on purpose — reading is the
 * default; the pencil turns it into an input and the open icon opens the note.
 */
export const ReflectionTitle = memo(function ReflectionTitle({
	app,
	bundle,
	filePath,
	title,
	icon,
}: ReflectionTitleProps) {
	const [draft, setDraft] = useState<string | null>(null);
	const savingRef = useRef(false);
	// The title prop changes only once the store re-indexes the renamed note; until
	// then the card shows what was just saved rather than the old name.
	const [saved, setSaved] = useState<{ from: string; to: string } | null>(null);
	const shownTitle = saved?.from === title ? saved.to : title;
	const inputRef = useRef<HTMLInputElement>(null);
	const editing = draft !== null;

	// Focused a frame later, not with autoFocus: the click on the pencil makes the
	// workspace leaf take focus back, which would blur — and so save and close —
	// an input focused straight away.
	useEffect(() => {
		if (!editing) return;
		const id = window.requestAnimationFrame(() => {
			inputRef.current?.focus();
			inputRef.current?.select();
		});
		return () => window.cancelAnimationFrame(id);
	}, [editing]);

	const save = useCallback(async () => {
		if (draft === null || savingRef.current) return;
		const next = draft.trim();
		if (!next || next === shownTitle) {
			setDraft(null);
			return;
		}
		const check = validateEventTitle(next);
		if (!check.ok) {
			new Notice(check.message);
			return;
		}
		savingRef.current = true;
		try {
			await applyEventTitle(app, bundle, filePath, next);
			setSaved({ from: title, to: next });
			setDraft(null);
		} catch (error) {
			console.error("[Reflection] Failed to rename event:", error);
			new Notice("Couldn't rename the event — see the console for details.");
		} finally {
			savingRef.current = false;
		}
	}, [app, bundle, filePath, draft, title, shownTitle]);

	const onKeyDown = useCallback(
		(e: KeyboardEvent<HTMLInputElement>) => {
			if (e.key === "Enter") {
				e.preventDefault();
				void save();
			} else if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				setDraft(null);
			}
		},
		[save]
	);

	const openNote = useCallback(() => {
		void app.workspace.openLinkText(filePath, "", false);
	}, [app, filePath]);

	return (
		<div className={cls("reflection-title-row")}>
			{draft === null ? (
				<h2 className={cls("reflection-title")} data-testid={tid("reflection-title")}>
					{icon ? `${icon} ` : ""}
					{shownTitle || "Untitled Event"}
				</h2>
			) : (
				<input
					type="text"
					ref={inputRef}
					className={cls("reflection-title-input")}
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
					onKeyDown={onKeyDown}
					onBlur={() => void save()}
					aria-label="Event title"
					data-testid={tid("reflection-title-input")}
				/>
			)}
			{draft === null && (
				<button
					type="button"
					className={`clickable-icon ${cls("reflection-title-action")}`}
					aria-label="Rename event"
					title="Rename event"
					onClick={() => setDraft(shownTitle)}
					data-testid={tid("reflection-title-edit")}
				>
					<ObsidianIcon icon="pencil" />
				</button>
			)}
			<button
				type="button"
				className={`clickable-icon ${cls("reflection-title-action")}`}
				aria-label="Open note"
				title="Open note"
				onClick={openNote}
				data-testid={tid("reflection-open-note")}
			>
				<ObsidianIcon icon="external-link" />
			</button>
		</div>
	);
});
