import { MarkdownView, TFile, type App, type Vault } from "obsidian";
import type { z } from "zod";

import { isFolderNote } from "../file/file";
import { ensureDirectory } from "../file/file-utils";

export interface CodeBlockFileConfig<T> {
	codeFence: string;
	itemSchema: z.ZodType<T>;
}

/**
 * File I/O primitives for a fenced code block containing a JSON array of items.
 * Pure wrapper around Obsidian vault operations — no state beyond config.
 * CodeBlockRepository composes this to handle its disk interactions.
 */
export class CodeBlockFile<T> {
	private readonly codeFence: string;
	private readonly itemSchema: z.ZodType<T>;
	private cachedRaw: string | undefined;
	private cachedItems: T[] = [];

	constructor(config: CodeBlockFileConfig<T>) {
		this.codeFence = config.codeFence;
		this.itemSchema = config.itemSchema;
	}

	// =========================================================================
	// File resolution / creation
	// =========================================================================

	resolveFile(app: App, filePath: string): TFile | null {
		const file = app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) return null;
		return file;
	}

	async createBackingFile(app: App, filePath: string): Promise<TFile> {
		const existing = app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) return existing;

		const lastSlash = filePath.lastIndexOf("/");
		if (lastSlash > 0) {
			await ensureDirectory(app, filePath.substring(0, lastSlash));
		}
		const content = `\n\`\`\`${this.codeFence}\n[]\n\`\`\`\n`;
		try {
			return await app.vault.create(filePath, content);
		} catch {
			// TOCTOU: another caller created the file between the check and vault.create
			const retry = app.vault.getAbstractFileByPath(filePath);
			if (retry instanceof TFile) return retry;
			throw new Error(`Failed to create or resolve backing file at ${filePath}`);
		}
	}

	// =========================================================================
	// Parse / serialize
	// =========================================================================

	parse(raw: string): T[] {
		if (raw === this.cachedRaw) return this.cachedItems;
		const items = this.parseItems(raw);
		this.cachedRaw = raw;
		this.cachedItems = items;
		return items;
	}

	private parseItems(raw: string): T[] {
		try {
			const parsed: unknown = JSON.parse(raw);
			if (!Array.isArray(parsed)) return [];
			return (parsed as unknown[]).filter((item): item is T => this.itemSchema.safeParse(item).success);
		} catch {
			return [];
		}
	}

	serialize(entries: T[]): string {
		if (entries.length === 0) return "[]";
		const lines = entries.map((entry) => `  ${JSON.stringify(entry)}`);
		return `[\n${lines.join(",\n")}\n]`;
	}

	// =========================================================================
	// Read
	// =========================================================================

	async extractRaw(vault: Vault, file: TFile): Promise<string | null> {
		try {
			const content = await vault.read(file);
			const regex = new RegExp(
				`^\`\`\`${this.codeFence}[^\\S\\r\\n]*\\r?\\n([\\s\\S]*?)^\`\`\`[^\\S\\r\\n]*(?=\\r?$)`,
				"m"
			);
			const match = content.match(regex);
			return match?.[1] ?? null;
		} catch (error) {
			console.debug(`Error reading file ${file.path}:`, error);
			return null;
		}
	}

	async read(vault: Vault, file: TFile): Promise<T[]> {
		const raw = await this.extractRaw(vault, file);
		if (raw === null) return [];
		return this.parse(raw);
	}

	// =========================================================================
	// Write
	// =========================================================================

	/**
	 * Writes serialized entries to the bound code block.
	 * @param onBeforeWrite fired just before the file changes (not when the block is
	 *   already identical) — the repository records the block so it can recognise
	 *   the modify event as its own echo.
	 */
	async write(app: App, file: TFile, entries: T[], onBeforeWrite?: () => void): Promise<void> {
		const newContent = this.serialize(entries);
		await this.writeRaw(app, file, newContent, onBeforeWrite);
	}

	async writeRaw(app: App, file: TFile, raw: string, onBeforeWrite?: () => void): Promise<void> {
		const activeView = app.workspace.getActiveViewOfType(MarkdownView);
		const shouldPreserveEditorState = activeView?.file?.path === file.path;

		const cursor = shouldPreserveEditorState ? activeView.editor.getCursor() : null;
		const scrollInfo = shouldPreserveEditorState ? activeView.editor.getScrollInfo() : null;

		const regex = new RegExp(`\`\`\`${this.codeFence}[^\\S\\r\\n]*\\r?\\n[\\s\\S]*?\`\`\``, "");
		const block = `\`\`\`${this.codeFence}\n${raw}\n\`\`\``;
		// One atomic read-modify-write: another fence in the same data file can be written
		// between a separate read and modify, and this write would then restore its stale copy.
		await app.vault.process(file, (content) => {
			const updated = regex.test(content) ? content.replace(regex, () => block) : `${content.trimEnd()}\n\n${block}\n`;
			if (updated !== content) onBeforeWrite?.();
			return updated;
		});

		if (shouldPreserveEditorState && cursor && scrollInfo) {
			await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
			window.requestAnimationFrame(() => {
				const viewAfter = app.workspace.getActiveViewOfType(MarkdownView);
				if (!viewAfter || viewAfter.file?.path !== file.path) return;

				viewAfter.editor.setCursor(cursor);
				viewAfter.editor.scrollTo(scrollInfo.left, scrollInfo.top);
			});
		}
	}

	// =========================================================================
	// Ensure block exists in host file
	// =========================================================================

	async ensureBlock(app: App, file: TFile, defaultEntries?: T[]): Promise<void> {
		if (isFolderNote(file.path)) return;

		const content = await app.vault.read(file);
		if (content.includes(`\`\`\`${this.codeFence}`)) return;

		const serialized = defaultEntries ? this.serialize(defaultEntries) : "[]";
		const codeBlock = `\`\`\`${this.codeFence}\n${serialized}\n\`\`\`\n\n`;

		const frontmatterMatch = content.match(/^---\n[\s\S]*?\n---\n?/);
		let updatedContent: string;
		if (frontmatterMatch) {
			const frontmatter = frontmatterMatch[0];
			const rest = content.slice(frontmatter.length);
			updatedContent = `${frontmatter}\n${codeBlock}${rest}`;
		} else {
			updatedContent = `${codeBlock}${content}`;
		}

		await app.vault.modify(file, updatedContent);
	}
}
