import {
	ensureISOSuffix,
	extractContentAfterFrontmatter,
	formatMsToHHMMSS,
	toLocalISOString,
} from "@real1ty/obsidian-plugins";
import {
	MarkdownNoteInput,
	ObsidianIcon,
	showReactModal,
	useApp,
	useEnterToSubmit,
	useFocusOnMount,
	useHandleKeyDown,
	useObservable,
} from "@real1ty/obsidian-plugins-react";
import { Notice, TFile, type App } from "obsidian";
import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { cls, CSS_PREFIX, tid } from "../../../constants";
import { autoCategoriesForTitle, fillEmptyCategories } from "../../../core/auto-categories";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import { DeleteEventCommand } from "../../../core/commands";
import { applyEventTitle } from "../../../core/event-title";
import { createIntegrationDeletionLifecycle } from "../../../core/integrations/deleted-event-tombstones";
import { MinimizedModalManager } from "../../../core/minimized-modal-manager";
import type { Frontmatter } from "../../../types";
import { validateEventTitle } from "../../../utils/events/title-validation";
import { useTitleInputSuggest } from "../../hooks/use-title-input-suggest";

export interface ActiveSessionModalContentProps {
	bundle: CalendarBundle;
	onClose: () => void;
	focusOnOpen?: boolean;
}

export const ActiveSessionModalContent = memo(function ActiveSessionModalContent({
	bundle,
	onClose,
	focusOnOpen = false,
}: ActiveSessionModalContentProps) {
	const app = useApp();
	const session = useObservable(MinimizedModalManager.state$, MinimizedModalManager.getState());
	const ownership$ = useMemo(() => MinimizedModalManager.sessionOwnership$, []);
	const ownsSession = useObservable(ownership$, true);
	const [, forceTick] = useReducer((n: number) => n + 1, 0);

	const [titleDraft, setTitleDraft] = useState<string>(() => session?.formState.title || session?.title || "");
	const [contentDraft, setContentDraft] = useState<string>(() => session?.formState.content || "");
	const [contentDirty, setContentDirty] = useState<boolean>(() => Boolean(session?.contentDirty));

	const titleInputRef = useRef<HTMLInputElement | null>(null);
	const notesInputRef = useRef<HTMLElement | null>(null);
	const titleDraftRef = useRef(titleDraft);
	titleDraftRef.current = titleDraft;
	const contentDraftRef = useRef(contentDraft);
	contentDraftRef.current = contentDraft;
	const contentDirtyRef = useRef(contentDirty);
	contentDirtyRef.current = contentDirty;

	// An unnamed session (just started) needs a title before anything else;
	// once its note exists, what you type while tracking is notes.
	const [focusTitleOnOpen] = useState(() => !session?.filePath);
	const focusPolicy = focusOnOpen ? "always" : "desktop";
	useFocusOnMount(titleInputRef, { policy: focusPolicy, retryMs: 300, enabled: focusTitleOnOpen });
	useFocusOnMount(notesInputRef, { policy: focusPolicy, retryMs: 300, enabled: !focusTitleOnOpen });

	useTitleInputSuggest(bundle, titleInputRef, (title) => {
		setTitleDraft(title);
		MinimizedModalManager.updateSessionDetails({ title });
	});

	// Keep titleDraft and contentDraft synced if external update populates them while user hasn't diverged
	useEffect(() => {
		if (!session) return;
		const incomingTitle = session.formState.title || session.title || "";
		if (incomingTitle && !titleDraftRef.current) {
			setTitleDraft(incomingTitle);
		}
		const incomingContent = session.formState.content || "";
		if (incomingContent && !contentDraftRef.current && !contentDirtyRef.current) {
			setContentDraft(incomingContent);
		}
	}, [session]);

	// An untouched note field follows the note: it loads on open and re-reads
	// whenever the note changes on disk (the watcher swaps in a new frontmatter
	// snapshot on every change). Once you type, your draft is kept instead.
	const filePath = session?.filePath ?? null;
	const noteVersion = session?.originalFrontmatter;
	useEffect(() => {
		if (!filePath || contentDirtyRef.current) return;
		const file = app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) return;
		let cancelled = false;
		void app.vault.read(file).then((raw) => {
			if (cancelled || contentDirtyRef.current) return;
			const body = extractContentAfterFrontmatter(raw);
			setContentDraft(body);
			MinimizedModalManager.updateSessionDetails({ content: body });
		});
		return () => {
			cancelled = true;
		};
	}, [app, filePath, noteVersion]);

	const isTicking = session?.stopwatch.state === "running" || session?.stopwatch.state === "paused";
	useEffect(() => {
		if (!isTicking) return;
		const id = window.setInterval(() => forceTick(), 1000);
		return () => window.clearInterval(id);
	}, [isTicking]);

	const persistPendingEdits = useCallback(async (): Promise<boolean> => {
		const current = MinimizedModalManager.getState();
		if (!current) return true;

		const nextTitle = titleDraftRef.current.trim();
		const nextContent = contentDraftRef.current;
		const isDirtyContent = contentDirtyRef.current;

		if (nextTitle) {
			const check = validateEventTitle(nextTitle);
			if (!check.ok) {
				new Notice(check.message);
				titleInputRef.current?.focus();
				return false;
			}
		}

		const finalTitle = nextTitle || current.formState.title || current.title || "";
		let resolvedPath = current.filePath;

		if (!resolvedPath) {
			// Pending create session: materialize the file on disk now if the user gave it a name
			// or if we have a fallback title, so it becomes a real event on disk and rebinds to edit mode.
			if (nextTitle) {
				const settings = bundle.settingsStore.currentSettings;
				const now = new Date(current.stopwatch.startTime ?? Date.now());
				const end = new Date(now.getTime() + 5 * 60 * 1000);
				const startIso = current.startDate || toLocalISOString(now);
				const endIso = current.endDate || toLocalISOString(end);
				const preservedFrontmatter: Frontmatter = {
					...current.originalFrontmatter,
					[settings.startDateProp]: ensureISOSuffix(startIso),
					[settings.endDateProp]: ensureISOSuffix(endIso),
					...(settings.allDayProp ? { [settings.allDayProp]: false } : {}),
					...(settings.titleProp ? { [settings.titleProp]: finalTitle } : {}),
				};
				fillEmptyCategories(preservedFrontmatter, settings.categoryProp, autoCategoriesForTitle(bundle, finalTitle));
				const createdPath = await bundle.createEvent({
					title: finalTitle,
					start: ensureISOSuffix(startIso),
					end: ensureISOSuffix(endIso),
					allDay: false,
					virtual: false,
					preservedFrontmatter,
					...(isDirtyContent && nextContent ? { content: nextContent } : {}),
				});
				if (createdPath) {
					resolvedPath = createdPath;
					MinimizedModalManager.upgradeCreateToEdit(createdPath, { frontmatter: preservedFrontmatter });
				}
			}
		} else {
			const file = app.vault.getAbstractFileByPath(resolvedPath);
			// An empty name renames nothing: the note keeps the title it has, which
			// may have been given elsewhere (Edit Event) without reaching this draft.
			if (file instanceof TFile && finalTitle) {
				const { titleProp, categoryProp } = bundle.settingsStore.currentSettings;
				// Compare against the frontmatter the session loaded, not `current.title`:
				// every keystroke already mirrors the draft into the session state.
				// With a title property the title lives in frontmatter; without one a new
				// title renames the file, so a changed path is the signal.
				resolvedPath = await applyEventTitle(app, bundle, file.path, finalTitle, current.originalFrontmatter);
				const titleChanged = titleProp
					? finalTitle !== current.originalFrontmatter[titleProp]
					: resolvedPath !== file.path;
				// A renamed session earns the same categories a renamed event would —
				// but only into an empty field, never over the user's own pick.
				const autoCategories = titleChanged ? autoCategoriesForTitle(bundle, finalTitle) : [];
				if (autoCategories.length > 0) {
					await bundle.fileRepository.writeFrontmatter(resolvedPath, (fm: Frontmatter) => {
						fillEmptyCategories(fm, categoryProp, autoCategories);
					});
				}
			}
			if (file instanceof TFile && isDirtyContent) {
				await bundle.fileRepository.replaceBodyByPath(resolvedPath, nextContent);
			}
		}

		// Once the note holds the content it is no longer a draft, so the field
		// follows the note again; without a note there is nowhere it was saved.
		const stillDraft = isDirtyContent && !resolvedPath;
		setContentDirty(stillDraft);
		MinimizedModalManager.updateSessionDetails({
			title: finalTitle,
			content: nextContent,
			contentDirty: stillDraft,
			...(resolvedPath ? { filePath: resolvedPath } : {}),
		});
		return true;
	}, [app, bundle]);

	// Leaving the modal (Escape, click outside, the close button) writes nothing:
	// every edit is already mirrored into the session as it is typed, so the next
	// opening picks it up. Only Done / Ctrl+Enter and the explicit actions save.

	const handleAssignCategories = useCallback(async () => {
		const ok = await persistPendingEdits();
		if (!ok) return;
		MinimizedModalManager.assignCategories(app, bundle.plugin.calendarBundles, "session");
	}, [app, bundle, persistPendingEdits]);
	// Same shortcut as the event form's Assign categories, so the habit carries over.
	useHandleKeyDown({ key: "c", shift: true, mod: true }, () => void handleAssignCategories());

	const handleSaveAndClose = useCallback(async () => {
		const ok = await persistPendingEdits();
		if (!ok) return;
		onClose();
	}, [persistPendingEdits, onClose]);
	// Enter in the name saves; Ctrl/Cmd+Enter saves from the notes too.
	const handleKeyDown = useEnterToSubmit(() => void handleSaveAndClose());

	const handleOpenNote = useCallback(async () => {
		const ok = await persistPendingEdits();
		if (!ok) return;
		const notePath = MinimizedModalManager.getState()?.filePath;
		if (!notePath) {
			new Notice("Name the event first — its note is created when you do.");
			titleInputRef.current?.focus();
			return;
		}
		onClose();
		void app.workspace.openLinkText(notePath, "", "tab");
	}, [app, persistPendingEdits, onClose]);

	if (!session) {
		return (
			<div className={cls("active-session-modal-content")} data-testid={tid("active-session-modal")}>
				<div className={cls("active-session-empty")}>No active time-tracking session.</div>
			</div>
		);
	}

	const sw = session.stopwatch;
	const isPaused = sw.state === "paused";
	const elapsedMs = MinimizedModalManager.getElapsedMs();
	const currentBreakMs = MinimizedModalManager.getBreakMs();

	const showSessionTimer = sw.state === "running" && sw.sessionStartTime !== null;
	const showBreakTimer = sw.state === "paused" && sw.breakStartTime !== null;
	const showMid = showSessionTimer || showBreakTimer;
	let midLabel = "Session:";
	let midMs = 0;
	if (showSessionTimer && sw.sessionStartTime) {
		midMs = Date.now() - sw.sessionStartTime;
	} else if (showBreakTimer && sw.breakStartTime) {
		midLabel = "Current break:";
		midMs = Date.now() - sw.breakStartTime;
	}

	const handleTogglePause = () => {
		MinimizedModalManager.togglePauseSession();
	};

	const handleStop = async () => {
		const ok = await persistPendingEdits();
		if (!ok) return;
		MinimizedModalManager.stopAndSaveCurrentEvent(app, bundle.plugin.calendarBundles);
		onClose();
	};

	const handleEditEvent = async () => {
		const ok = await persistPendingEdits();
		if (!ok) return;
		onClose();
		MinimizedModalManager.openFullEditForActiveSession(app, bundle.plugin.calendarBundles);
	};

	const handleDelete = async () => {
		const targetPath = MinimizedModalManager.getState()?.filePath;
		MinimizedModalManager.clearSession();
		onClose();
		if (targetPath) {
			try {
				const cmd = new DeleteEventCommand(
					bundle.fileRepository,
					targetPath,
					createIntegrationDeletionLifecycle(bundle)
				);
				await bundle.commandManager.executeCommand(cmd);
				new Notice("Tracked event deleted");
			} catch (error) {
				console.error("[ActiveSessionModal] Failed to delete tracked event:", error);
				new Notice("Failed to delete tracked event");
			}
		}
	};

	return (
		<div
			className={cls("active-session-modal-content")}
			data-testid={tid("active-session-modal")}
			onKeyDown={handleKeyDown}
		>
			<div className={cls("active-session-header")}>
				<div className={cls("active-session-title-row")}>
					<span className={cls("active-session-status-dot", isPaused ? "paused" : "running")} />
					<h2>{isPaused ? "Session on Break" : "Active Session"}</h2>
					<button
						type="button"
						className={`clickable-icon ${cls("active-session-open-note-btn")}`}
						onClick={() => void handleOpenNote()}
						aria-label="Open note in new tab"
						title="Open note in new tab"
						data-testid={tid("active-session-btn-open-note")}
					>
						<ObsidianIcon icon="external-link" />
					</button>
				</div>
				<div className={cls("active-session-quick-actions")}>
					<button
						type="button"
						className={cls("active-session-action-btn")}
						onClick={() => void handleAssignCategories()}
						title="Assign categories"
						data-testid={tid("active-session-btn-categories")}
					>
						<ObsidianIcon icon="tag" />
						<span>Categories</span>
					</button>
					<button
						type="button"
						className={cls("active-session-action-btn")}
						onClick={() => void handleEditEvent()}
						title="Open full Edit Event modal"
						data-testid={tid("active-session-btn-edit-event")}
					>
						<ObsidianIcon icon="pencil" />
						<span>Edit Event</span>
					</button>
					<button
						type="button"
						className={`${cls("active-session-action-btn")} ${cls("active-session-delete-btn")}`}
						onClick={() => void handleDelete()}
						title="Delete tracked event"
						data-testid={tid("active-session-btn-delete")}
					>
						<ObsidianIcon icon="trash-2" />
						<span>Delete</span>
					</button>
				</div>
			</div>

			{!ownsSession && (
				<div className={cls("active-session-owner-notice")} data-testid={tid("active-session-owner-notice")}>
					<span>Another device is updating this event's End Date.</span>
					<button
						type="button"
						onClick={() => MinimizedModalManager.takeOwnership(session.calendarId)}
						data-testid={tid("active-session-btn-take-over")}
					>
						Take over
					</button>
				</div>
			)}

			<div className={cls("stopwatch-container")}>
				<div className={cls("stopwatch-display-section")}>
					<div className={cls("stopwatch-main-display")}>
						<span className={cls("stopwatch-label")}>Total:</span>
						<span className={cls("stopwatch-time")} data-testid={tid("stopwatch-time")}>
							{formatMsToHHMMSS(elapsedMs)}
						</span>
					</div>
					<div className={cls("stopwatch-break-display")}>
						<span className={cls("stopwatch-label")}>Total Break:</span>
						<span className={cls("stopwatch-break-time")} data-testid={tid("stopwatch-break-time")}>
							{formatMsToHHMMSS(currentBreakMs)}
						</span>
					</div>
				</div>

				<div className={cls("stopwatch-controls")}>
					<button
						type="button"
						className={`${cls("stopwatch-btn")} ${cls(`stopwatch-${isPaused ? "resume" : "pause"}-btn`)}`}
						onClick={handleTogglePause}
						data-testid={tid("stopwatch-btn-pause")}
					>
						{isPaused ? "▶ continue" : "⏸ break"}
					</button>
					<button
						type="button"
						className={`${cls("stopwatch-btn")} ${cls("stopwatch-stop-btn")}`}
						onClick={() => void handleStop()}
						data-testid={tid("stopwatch-btn-stop")}
					>
						⏹ stop
					</button>
				</div>

				<div className={cls("stopwatch-mid-display-section")}>
					<div className={`${cls("stopwatch-mid-display")}${showMid ? "" : " prisma-hidden"}`}>
						<span className={cls("stopwatch-label")}>{midLabel}</span>
						<span className={cls("stopwatch-mid-time")}>{formatMsToHHMMSS(midMs)}</span>
					</div>
				</div>
			</div>

			<div className={cls("active-session-fields")}>
				<div className={cls("active-session-field")}>
					<label className={cls("active-session-field-label")} htmlFor="prisma-active-session-title-input">
						Event name
					</label>
					<div className={cls("title-input-wrapper")}>
						<input
							ref={titleInputRef}
							id="prisma-active-session-title-input"
							type="text"
							placeholder="Event title..."
							value={titleDraft}
							onChange={(e) => {
								setTitleDraft(e.target.value);
								MinimizedModalManager.updateSessionDetails({ title: e.target.value });
							}}
							data-testid={tid("event-control-title")}
						/>
					</div>
				</div>

				<div className={cls("active-session-field")}>
					<span className={cls("active-session-field-label")}>Note content</span>
					<div className={cls("active-session-notes")}>
						<MarkdownNoteInput
							inputRef={notesInputRef}
							value={contentDraft}
							sourcePath={filePath ?? undefined}
							placeholder="Session notes..."
							minHeight="0"
							onChange={(next) => {
								setContentDirty(true);
								setContentDraft(next);
								MinimizedModalManager.updateSessionDetails({ content: next, contentDirty: true });
							}}
							testId={tid("event-control-content")}
						/>
					</div>
				</div>
			</div>

			<div className={cls("active-session-footer")}>
				<button
					type="button"
					className="mod-cta"
					onClick={() => void handleSaveAndClose()}
					data-testid={tid("event-btn-save")}
				>
					Done
				</button>
			</div>
		</div>
	);
});

export function openActiveSessionModal(
	app: App,
	bundle: CalendarBundle,
	options: { focusOnOpen?: boolean } = {}
): void {
	showReactModal({
		app,
		cls: "prisma-event-modal prisma-active-session-modal",
		enlargeable: true,
		cssPrefix: CSS_PREFIX,
		render: (close) => (
			<ActiveSessionModalContent bundle={bundle} onClose={close} focusOnOpen={options.focusOnOpen ?? false} />
		),
	});
}
