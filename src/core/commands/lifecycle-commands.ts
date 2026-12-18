import {
	backupFrontmatter,
	createFileAtPath,
	ensureDirectory,
	extractContentAfterFrontmatter,
	getTFileOrThrow,
	getUniqueFilePathFromFull,
	restoreFrontmatter,
	sanitizeForFilename,
	type Command,
} from "@real1ty/obsidian-plugins";
import type { DurationLike } from "luxon";
import { getFrontMatterInfo, parseYaml, TFile, type App } from "obsidian";

import type { Frontmatter, SingleCalendarConfig } from "../../types";
import { computeMovePath, ensureFileHasZettelId, generateUniqueEventPath } from "../../utils/events/file-naming";
import { buildCalendarTitleLink, extractCleanDisplayName } from "../../utils/events/naming";
import { removeZettelId, toZettelIdFrontmatterValue } from "../../utils/events/zettel-id";
import { applyStartEndOffsets } from "../../utils/frontmatter/basics";
import { enforceEventPropertyOrder, getOrderedPropertyNames } from "../../utils/frontmatter/ordering";
import { removeNonCloneableProperties } from "../../utils/frontmatter/props";
import { translateFrontmatterToCalendar } from "../../utils/frontmatter/translate-calendar";
import type { CalendarBundle } from "../calendar-bundle";
import type { EventFileRepository, FrontmatterSnapshot } from "../event-file-repository";
import { MinimizedModalManager } from "../minimized-modal-manager";

export interface EventData {
	filePath: string | null;
	title: string;
	start: string;
	end?: string | undefined;
	allDay?: boolean | undefined;
	preservedFrontmatter: Frontmatter;
	content?: string | undefined;
}

export interface DeleteEventLifecycle {
	onDelete(snapshot: FrontmatterSnapshot): Promise<void>;
	onUndo(snapshot: FrontmatterSnapshot): Promise<void>;
}

/** Shared base for commands that create a new file and support undo by trashing it. */
abstract class CreatedFileCommand implements Command {
	protected createdFilePath: string | null = null;

	constructor(protected app: App) {}

	protected isAlreadyCreated(): boolean {
		if (!this.createdFilePath) return false;
		return this.app.vault.getAbstractFileByPath(this.createdFilePath) instanceof TFile;
	}

	async undo(): Promise<void> {
		if (!this.createdFilePath) return;
		const f = this.app.vault.getAbstractFileByPath(this.createdFilePath);
		if (f instanceof TFile) await this.app.fileManager.trashFile(f);
	}

	canUndo(): boolean {
		if (!this.createdFilePath) return false;
		return this.app.vault.getAbstractFileByPath(this.createdFilePath) instanceof TFile;
	}

	getCreatedFilePath(): string | null {
		return this.createdFilePath;
	}

	abstract execute(): Promise<void>;
	abstract getType(): string;
}

/** Reads a source file and returns the pieces needed to create a copy with a new zettel ID. */
async function prepareFileCopy(
	app: App,
	sourceFile: TFile,
	settings: SingleCalendarConfig
): Promise<{ fullPath: string; zettelId: string; frontmatter: Frontmatter; body: string }> {
	const content = await app.vault.read(sourceFile);
	const baseNameWithoutZettel = removeZettelId(sourceFile.basename);
	const directory = sourceFile.parent?.path || "";
	const { fullPath, zettelId } = generateUniqueEventPath(app, directory, baseNameWithoutZettel);

	// Parse frontmatter from the just-read file content rather than metadataCache —
	// the cache can be stale immediately after ensureFileHasZettelId rewrites the file.
	const fmInfo = getFrontMatterInfo(content);
	const frontmatter: Frontmatter = fmInfo.exists ? ((parseYaml(fmInfo.frontmatter) as Frontmatter | null) ?? {}) : {};
	const body = extractContentAfterFrontmatter(content);

	if (settings.zettelIdProp) {
		frontmatter[settings.zettelIdProp] = toZettelIdFrontmatterValue(zettelId);
	}

	return { fullPath, zettelId, frontmatter, body };
}

export class CreateEventCommand extends CreatedFileCommand {
	constructor(
		app: App,
		private bundle: CalendarBundle,
		private eventData: EventData,
		private targetDirectory: string
	) {
		super(app);
	}

	async execute(): Promise<void> {
		if (this.isAlreadyCreated()) return;

		const title = this.eventData.title;
		const sanitizedTitle = sanitizeForFilename(title, { style: "preserve" });
		const { filename, fullPath, zettelId } = generateUniqueEventPath(this.app, this.targetDirectory, sanitizedTitle);

		const settings = this.bundle.settingsStore.currentSettings;
		const frontmatter = { ...this.eventData.preservedFrontmatter };

		if (settings.zettelIdProp) {
			frontmatter[settings.zettelIdProp] = toZettelIdFrontmatterValue(zettelId);
		}
		// Written now so the background update finds nothing to add: a note
		// rewritten right after creation is what an editor or sync merge can
		// turn into a duplicated property. See [[decision-vaulttable-frontmatter-integrity]].
		if (settings.calendarTitleProp) {
			frontmatter[settings.calendarTitleProp] = buildCalendarTitleLink(fullPath);
		}

		enforceEventPropertyOrder(frontmatter, settings);

		const file = await this.bundle.templateService.createFileAtomic({
			title,
			targetDirectory: this.targetDirectory,
			filename,
			frontmatter,
			propertyOrder: getOrderedPropertyNames(settings),
			...(this.eventData.content !== undefined ? { content: this.eventData.content } : {}),
			...(settings.templatePath ? { templatePath: settings.templatePath, useTemplater: true } : {}),
		});

		this.createdFilePath = file.path;
		await this.bundle.fileRepository.ingestFile(file);
	}

	getType() {
		return "create-event";
	}

	describe(): string {
		return `Create event: ${this.eventData.title}`;
	}
}

export class DeleteEventCommand implements Command {
	private snapshot: FrontmatterSnapshot | null = null;

	constructor(
		private repo: EventFileRepository,
		private filePath: string,
		private lifecycle?: DeleteEventLifecycle
	) {}

	async execute(): Promise<void> {
		// `??=` so redo reuses the snapshot captured on first execute. Re-
		// snapshotting after an undo restored the file is racy: the file is on
		// disk (vault.create resolved) but the indexer hasn't ingested it yet
		// (VaultTable debounceMs window), so `snapshotByPath` throws "Event
		// file not found", redo silently drops the command, and the file is
		// not re-deleted. The original snapshot is what we want to be able to
		// restore back to anyway.
		this.snapshot ??= await this.repo.snapshotByPath(this.filePath);
		await this.lifecycle?.onDelete(this.snapshot);
		try {
			await this.repo.deleteByPath(this.filePath);
		} catch (error) {
			await this.lifecycle?.onUndo(this.snapshot);
			throw error;
		}
		MinimizedModalManager.endSessionForDeletedNote(this.filePath);
	}

	async undo(): Promise<void> {
		if (!this.snapshot) throw new Error("Cannot undo: no snapshot stored");
		await this.repo.restoreSnapshot(this.snapshot);
		await this.lifecycle?.onUndo(this.snapshot);
	}

	getType() {
		return "delete-event";
	}

	describe(): string {
		return `Delete event: ${extractCleanDisplayName(this.filePath)}`;
	}

	canUndo(): boolean {
		return this.snapshot !== null;
	}
}

/** One side of a move: the calendar's settings and the repository that indexes its directory. */
export interface MoveEndpoint {
	settings: SingleCalendarConfig;
	repository: Pick<EventFileRepository, "ingestFile">;
}

export class MoveEventToCalendarCommand implements Command {
	private originalFrontmatter: Frontmatter | null = null;
	private originalFilePath: string;
	private newFilePath: string | null = null;

	constructor(
		private app: App,
		private from: MoveEndpoint,
		private to: MoveEndpoint,
		filePath: string
	) {
		this.originalFilePath = filePath;
	}

	async execute(): Promise<void> {
		const file = getTFileOrThrow(this.app, this.originalFilePath);
		this.originalFrontmatter ??= await backupFrontmatter(this.app, file);

		await ensureDirectory(this.app, this.to.settings.directory);
		const targetPath = computeMovePath(this.app, file, this.to.settings.directory);
		await this.app.fileManager.renameFile(file, targetPath);
		this.newFilePath = targetPath;

		const movedFile = getTFileOrThrow(this.app, targetPath);
		const translated = translateFrontmatterToCalendar(this.originalFrontmatter, this.from.settings, this.to.settings);
		await restoreFrontmatter(this.app, movedFile, translated);
		// The rename reaches the target table at once, but with the untranslated
		// frontmatter until Obsidian re-parses the note — index the final bytes now.
		await this.to.repository.ingestFile(movedFile);
	}

	async undo(): Promise<void> {
		if (!this.originalFrontmatter || !this.newFilePath) return;

		const movedFile = getTFileOrThrow(this.app, this.newFilePath);
		await restoreFrontmatter(this.app, movedFile, this.originalFrontmatter);
		await this.app.fileManager.renameFile(movedFile, this.originalFilePath);
		this.newFilePath = null;
		await this.from.repository.ingestFile(getTFileOrThrow(this.app, this.originalFilePath));
	}

	getType(): string {
		return "move-event-to-calendar";
	}

	describe(): string {
		return `Move event: ${extractCleanDisplayName(this.originalFilePath)}`;
	}

	canUndo(): boolean {
		return this.originalFrontmatter !== null && this.newFilePath !== null;
	}

	getMovedFilePath(): string | null {
		return this.newFilePath;
	}
}

export class CloneEventCommand extends CreatedFileCommand {
	constructor(
		app: App,
		private bundle: CalendarBundle,
		private sourceFilePath: string,
		private startOffset?: DurationLike,
		private endOffset?: DurationLike
	) {
		super(app);
	}

	async execute(): Promise<void> {
		if (this.isAlreadyCreated()) return;

		let src = getTFileOrThrow(this.app, this.sourceFilePath);
		const settings = this.bundle.settingsStore.currentSettings;

		const sourceResult = await ensureFileHasZettelId(this.bundle.fileRepository, src, settings);
		src = sourceResult.file;

		const { fullPath, frontmatter, body } = await prepareFileCopy(this.app, src, settings);

		applyStartEndOffsets(frontmatter, settings, this.startOffset, this.endOffset);
		removeNonCloneableProperties(frontmatter, settings);
		enforceEventPropertyOrder(frontmatter, settings);

		const uniquePath = getUniqueFilePathFromFull(this.app, fullPath);
		const file = await createFileAtPath(this.app, uniquePath, body, frontmatter);
		this.createdFilePath = file.path;
		await this.bundle.fileRepository.ingestFile(file);
	}

	getType() {
		return "clone-event";
	}

	describe(): string {
		return `Clone event: ${extractCleanDisplayName(this.sourceFilePath)}`;
	}
}
