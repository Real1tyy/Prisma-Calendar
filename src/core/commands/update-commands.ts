import {
	backupFrontmatter,
	extractContentAfterFrontmatter,
	getTFileOrThrow,
	restoreFrontmatter,
	toLocalISOString,
	type Command,
	type FrontmatterPatch,
} from "@real1ty/obsidian-plugins";
import { TFile, type App } from "obsidian";

import type { EventDateTime, Frontmatter, SingleCalendarConfig } from "../../types";
import { ensureFileHasZettelId } from "../../utils/events/file-naming";
import { extractCleanDisplayName } from "../../utils/events/naming";
import { extractZettelId, rebuildPhysicalInstanceWithNewDate } from "../../utils/events/zettel-id";
import { setEventBasics } from "../../utils/frontmatter/basics";
import { withOrderedFrontmatter } from "../../utils/frontmatter/ordering";
import { isPhysicalRecurringEvent } from "../../utils/frontmatter/predicates";
import type { CalendarBundle } from "../calendar-bundle";
import type { EventFileRepository } from "../event-file-repository";
import type { EventData } from "./lifecycle-commands";

export class EditEventCommand implements Command {
	private originalBodySnapshot: string | null = null;
	private inversePatch: FrontmatterPatch | null = null;

	constructor(
		private repo: EventFileRepository,
		private filePath: string,
		private newEventData: Pick<EventData, "title" | "content">,
		private patch: FrontmatterPatch
	) {}

	async execute(): Promise<void> {
		if (!this.inversePatch && this.newEventData.content !== undefined) {
			const snapshot = await this.repo.snapshotByPath(this.filePath);
			this.originalBodySnapshot = extractContentAfterFrontmatter(snapshot.content);
		}
		const inverse = await this.repo.applyFrontmatterPatch(this.filePath, this.patch);
		this.inversePatch ??= inverse;

		if (this.newEventData.content !== undefined)
			await this.repo.replaceBodyByPath(this.filePath, this.newEventData.content ?? "");
	}

	async undo(): Promise<void> {
		if (this.inversePatch) {
			await this.repo.applyFrontmatterPatch(this.filePath, this.inversePatch);
			if (this.originalBodySnapshot !== null)
				await this.repo.replaceBodyByPath(this.filePath, this.originalBodySnapshot);
		}
	}

	getType() {
		return "edit-event";
	}

	describe(): string {
		const title = this.newEventData.title || extractCleanDisplayName(this.filePath);
		return `Edit event: ${title}`;
	}

	canUndo(): boolean {
		return this.inversePatch !== null;
	}
}

const DROPPED_ALL_DAY_SLOTS = 5;

export class UpdateEventCommand implements Command {
	private originalFrontmatter?: Frontmatter;
	private originalFilePath: string;
	private renamedFilePath: string | null = null;

	constructor(
		private app: App,
		private bundle: CalendarBundle,
		filePath: string,
		private newDateTime: EventDateTime,
		private oldDateTime: EventDateTime
	) {
		this.originalFilePath = filePath;
	}

	async execute(): Promise<void> {
		const file = getTFileOrThrow(this.app, this.originalFilePath);
		if (!this.originalFrontmatter) {
			this.originalFrontmatter = await backupFrontmatter(this.app, file);
		}

		const settings = this.bundle.settingsStore.currentSettings;

		// FullCalendar clears the end when an all-day event is dropped into the time
		// grid. Size it to the zoom the user is looking at (five slots), so a fine
		// zoom gives a short block, capped at Default duration so a coarse zoom never
		// makes it longer than a newly created event.
		let endTime = this.newDateTime.end;
		if (!endTime && !this.newDateTime.allDay) {
			const startDate = new Date(this.newDateTime.start);
			const minutes = Math.min(DROPPED_ALL_DAY_SLOTS * settings.slotDurationMinutes, settings.defaultDurationMinutes);
			startDate.setMinutes(startDate.getMinutes() + minutes);
			endTime = toLocalISOString(startDate);
		}

		await withOrderedFrontmatter(this.app, file, settings, (fm: Frontmatter) => {
			setEventBasics(fm, settings, {
				start: this.newDateTime.start,
				end: endTime,
				allDay: this.newDateTime.allDay,
			});
		});

		await this.renameInstanceFileIfNeeded(file, settings);
		const currentFile = this.app.vault.getAbstractFileByPath(this.renamedFilePath ?? this.originalFilePath);
		if (currentFile instanceof TFile) {
			await this.bundle.fileRepository?.ingestFile?.(currentFile);
		}
	}

	private async renameInstanceFileIfNeeded(file: TFile, settings: SingleCalendarConfig): Promise<void> {
		if (
			!isPhysicalRecurringEvent(
				this.originalFrontmatter,
				settings.rruleIdProp,
				settings.rruleProp,
				settings.instanceDateProp
			)
		) {
			return;
		}

		const oldDateStr = this.oldDateTime.start.split("T")[0];
		const newDateStr = this.newDateTime.start.split("T")[0];
		if (oldDateStr === newDateStr) return;

		const newBasename = rebuildPhysicalInstanceWithNewDate(file.basename, newDateStr);
		if (!newBasename) return;

		const folderPath = file.parent?.path ? `${file.parent.path}/` : "";
		const newPath = `${folderPath}${newBasename}.md`;
		await this.app.fileManager.renameFile(file, newPath);
		this.renamedFilePath = newPath;
	}

	async undo(): Promise<void> {
		if (!this.originalFrontmatter) return;

		const currentFilePath = this.renamedFilePath || this.originalFilePath;
		const file = getTFileOrThrow(this.app, currentFilePath);
		const settings = this.bundle.settingsStore.currentSettings;

		await withOrderedFrontmatter(this.app, file, settings, (fm: Frontmatter) => {
			setEventBasics(fm, settings, {
				start: this.oldDateTime.start,
				end: this.oldDateTime.end,
				allDay: this.oldDateTime.allDay,
			});
		});

		if (this.renamedFilePath) {
			await this.app.fileManager.renameFile(file, this.originalFilePath);
			this.renamedFilePath = null;
		}
		const restoredFile = this.app.vault.getAbstractFileByPath(this.originalFilePath);
		if (restoredFile instanceof TFile) {
			await this.bundle.fileRepository?.ingestFile?.(restoredFile);
		}
	}

	getType(): string {
		return "update-event-time";
	}

	describe(): string {
		return `Update event time: ${extractCleanDisplayName(this.originalFilePath)}`;
	}

	canUndo(): boolean {
		return this.originalFrontmatter !== undefined;
	}
}

export class ConvertFileToEventCommand implements Command {
	private originalFrontmatter?: Frontmatter;
	private originalFilePath: string;
	private renamedFilePath: string | null = null;

	constructor(
		private app: App,
		private bundle: CalendarBundle,
		filePath: string,
		private newFrontmatter: Frontmatter
	) {
		this.originalFilePath = filePath;
	}

	async execute(): Promise<void> {
		let file = getTFileOrThrow(this.app, this.originalFilePath);
		if (!this.originalFrontmatter) this.originalFrontmatter = await backupFrontmatter(this.app, file);

		const settings = this.bundle.settingsStore.currentSettings;
		const hadZettelId = !!extractZettelId(file.basename);
		const ensured = await ensureFileHasZettelId(this.bundle.fileRepository, file, settings);
		file = ensured.file;

		if (!hadZettelId) {
			this.renamedFilePath = file.path;
		}

		await withOrderedFrontmatter(this.app, file, settings, (fm: Frontmatter) => Object.assign(fm, this.newFrontmatter));
	}

	async undo(): Promise<void> {
		if (!this.originalFrontmatter) return;

		const currentPath = this.renamedFilePath ?? this.originalFilePath;
		const file = getTFileOrThrow(this.app, currentPath);

		await restoreFrontmatter(this.app, file, this.originalFrontmatter);

		if (this.renamedFilePath) {
			await this.app.fileManager.renameFile(file, this.originalFilePath);
			this.renamedFilePath = null;
		}
		const restoredFile = this.app.vault.getAbstractFileByPath(this.originalFilePath);
		if (restoredFile instanceof TFile) {
			await this.bundle.fileRepository?.ingestFile?.(restoredFile);
		}
	}

	getType(): string {
		return "convert-file-to-event";
	}

	canUndo(): boolean {
		return this.originalFrontmatter !== undefined;
	}
}

export class AddZettelIdCommand implements Command {
	private originalFrontmatter?: Frontmatter;
	private originalFilePath: string;
	private renamedFilePath: string | null = null;

	constructor(
		private app: App,
		private bundle: CalendarBundle,
		filePath: string
	) {
		this.originalFilePath = filePath;
	}

	async execute(): Promise<void> {
		const file = getTFileOrThrow(this.app, this.originalFilePath);
		if (!this.originalFrontmatter) this.originalFrontmatter = await backupFrontmatter(this.app, file);

		const settings = this.bundle.settingsStore.currentSettings;
		const result = await ensureFileHasZettelId(this.bundle.fileRepository, file, settings);

		if (result.file.path !== this.originalFilePath) {
			this.renamedFilePath = result.file.path;
		}
	}

	async undo(): Promise<void> {
		if (!this.originalFrontmatter) return;

		const currentPath = this.renamedFilePath ?? this.originalFilePath;
		const file = getTFileOrThrow(this.app, currentPath);

		await restoreFrontmatter(this.app, file, this.originalFrontmatter);

		if (this.renamedFilePath) {
			await this.app.fileManager.renameFile(file, this.originalFilePath);
			this.renamedFilePath = null;
		}
		const restoredFile = this.app.vault.getAbstractFileByPath(this.originalFilePath);
		if (restoredFile instanceof TFile) {
			await this.bundle.fileRepository?.ingestFile?.(restoredFile);
		}
	}

	getType(): string {
		return "add-zettel-id";
	}

	canUndo(): boolean {
		return this.originalFrontmatter !== undefined;
	}

	getRenamedFilePath(): string | null {
		return this.renamedFilePath;
	}
}
