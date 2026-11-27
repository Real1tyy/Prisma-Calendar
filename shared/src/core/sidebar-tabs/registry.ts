import { ItemView, TFile, type EventRef, type Plugin, type WorkspaceLeaf } from "obsidian";
import { BehaviorSubject, isObservable, type Observable, type Subscription } from "rxjs";

import { applyClsTokens } from "../../utils/css-utils";
import { planSidebarTab } from "./plan";
import type {
	LeafLocation,
	Reactive,
	SidebarSide,
	SidebarTabContext,
	SidebarTabDefinition,
	SidebarTabHandle,
	SidebarTabRenderContext,
} from "./types";

interface Entry {
	def: SidebarTabDefinition;
	viewType: string;
	side: SidebarSide;
	enabled: boolean;
	title: string;
	dismissed: boolean;
	context$: BehaviorSubject<SidebarTabContext>;
	subscriptions: Subscription[];
}

/**
 * Contextual sidebar tabs: each registered tab lives in the left or right
 * sidebar exactly while its rule matches what the main area shows, and follows
 * its side/enabled/title streams live. One registry per plugin; it tears itself
 * down with the plugin. Full model: [[knowledge-contextual-sidebar-tabs]].
 */
export class SidebarTabRegistry {
	private readonly entries = new Map<string, Entry>();
	/** View types handed to Obsidian — `registerView` can't be undone before plugin unload. */
	private readonly obsidianViewTypes = new Set<string>();
	/** Leaves the registry is detaching itself, so their `onClose` isn't read as a dismissal. */
	private readonly closingLeaves = new WeakSet<WorkspaceLeaf>();
	private readonly eventRefs: Array<{ source: { offref(ref: EventRef): void }; ref: EventRef }> = [];
	private layoutReady = false;
	private destroyed = false;
	private running: Promise<void> | null = null;
	private pending = false;
	private scheduled = false;

	constructor(private readonly plugin: Plugin) {
		const { workspace, vault } = plugin.app;
		const schedule = () => this.schedule();
		this.listen(workspace, workspace.on("active-leaf-change", schedule));
		this.listen(workspace, workspace.on("file-open", schedule));
		this.listen(workspace, workspace.on("layout-change", schedule));
		this.listen(vault, vault.on("rename", schedule));
		workspace.onLayoutReady(() => {
			this.layoutReady = true;
			this.schedule();
		});
		plugin.register(() => this.destroy());
	}

	register(def: SidebarTabDefinition): SidebarTabHandle {
		if (this.destroyed) throw new Error("SidebarTabRegistry: register() after destroy()");
		if (this.entries.has(def.id)) throw new Error(`SidebarTabRegistry: tab "${def.id}" is already registered`);

		const viewType = `${this.plugin.manifest.id}-${def.id}`;
		const entry: Entry = {
			def,
			viewType,
			side: "right",
			enabled: true,
			title: "",
			dismissed: false,
			context$: new BehaviorSubject(this.computeContext()),
			subscriptions: [],
		};
		this.bind(entry, def.side, (side) => (entry.side = side));
		this.bind(entry, def.enabled ?? true, (enabled) => (entry.enabled = enabled));
		this.bind(entry, def.title, (title) => {
			entry.title = title;
			this.refreshHeaders(entry);
		});
		if (def.refresh$) entry.subscriptions.push(def.refresh$.subscribe(() => this.schedule()));
		this.entries.set(def.id, entry);

		if (!this.obsidianViewTypes.has(viewType)) {
			this.obsidianViewTypes.add(viewType);
			// The factory resolves the definition by id on every open, so a
			// re-registered id renders through its new closure, never a stale one.
			this.plugin.registerView(viewType, (leaf) => new SidebarTabView(leaf, this, def.id, viewType));
		}
		this.schedule();

		return {
			viewType,
			refresh: () => this.schedule(),
			reveal: async () => {
				this.schedule();
				await this.whenIdle();
				const [leaf] = this.plugin.app.workspace.getLeavesOfType(viewType);
				if (leaf && this.entries.has(def.id)) await this.plugin.app.workspace.revealLeaf(leaf);
			},
			unregister: () => this.unregister(def.id),
		};
	}

	/** Resolves once every queued reconcile pass has finished. */
	async whenIdle(): Promise<void> {
		while (this.scheduled || this.running) {
			if (this.running) await this.running;
			else await Promise.resolve();
		}
	}

	/**
	 * Stop managing every tab **without detaching its leaf**: Obsidian's plugin
	 * guidelines forbid detaching in `onunload`, because a plugin update would
	 * otherwise reset the leaf's position. After a reload the restored leaf is
	 * adopted or removed by the first pass. Later `unregister()` calls are no-ops.
	 */
	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		for (const { source, ref } of this.eventRefs) source.offref(ref);
		this.eventRefs.length = 0;
		for (const entry of this.entries.values()) {
			for (const sub of entry.subscriptions) sub.unsubscribe();
			entry.context$.complete();
		}
		this.entries.clear();
	}

	/** @internal — read by the view. */
	getEntry(id: string): Entry | undefined {
		return this.entries.get(id);
	}

	/** @internal — the view reports a close the registry didn't cause. */
	handleLeafClosed(id: string, leaf: WorkspaceLeaf): void {
		if (this.closingLeaves.has(leaf)) return;
		const entry = this.entries.get(id);
		if (!entry || this.destroyed) return;
		entry.dismissed = true;
	}

	/** @internal — an opened leaf with no live definition is detached on the next pass. */
	schedule(): void {
		if (this.destroyed || !this.layoutReady || this.scheduled) return;
		this.scheduled = true;
		queueMicrotask(() => {
			this.scheduled = false;
			if (this.running) {
				this.pending = true;
				return;
			}
			this.running = this.drain().finally(() => (this.running = null));
		});
	}

	private async drain(): Promise<void> {
		do {
			this.pending = false;
			await this.reconcile();
		} while (this.pending && !this.destroyed);
	}

	private unregister(id: string): void {
		const entry = this.entries.get(id);
		if (!entry) return;
		this.entries.delete(id);
		for (const sub of entry.subscriptions) sub.unsubscribe();
		entry.context$.complete();
		for (const leaf of this.plugin.app.workspace.getLeavesOfType(entry.viewType)) this.detach(leaf);
	}

	private async reconcile(): Promise<void> {
		const workspace = this.plugin.app.workspace;
		const context = this.computeContext();

		for (const viewType of this.obsidianViewTypes) {
			if ([...this.entries.values()].some((e) => e.viewType === viewType)) continue;
			for (const leaf of workspace.getLeavesOfType(viewType)) this.detach(leaf);
		}

		for (const entry of [...this.entries.values()]) {
			if (this.destroyed || !this.entries.has(entry.def.id)) continue;
			const matched = entry.enabled && this.safeMatch(entry, context);
			if (!matched) entry.dismissed = false;
			if (matched && !sameContext(entry.context$.value, context)) entry.context$.next(context);

			const [leaf, ...extras] = workspace.getLeavesOfType(entry.viewType);
			for (const extra of extras) this.detach(extra);
			const existing = leaf ? this.locate(leaf) : null;
			const action = planSidebarTab({ matched, side: entry.side, existing, dismissed: entry.dismissed });

			if (action === "keep" && entry.dismissed) entry.dismissed = false;
			if ((action === "detach" || action === "move") && leaf) this.detach(leaf);
			if (action === "create" || action === "move") await this.create(entry);
		}
	}

	private async create(entry: Entry): Promise<void> {
		const workspace = this.plugin.app.workspace;
		const split = entry.side === "left" ? workspace.leftSplit : workspace.rightSplit;
		// `ensureSideLeaf`'s reveal goes through `revealLeaf`, which expands a
		// collapsed sidebar — only reveal into a sidebar that is already open.
		const reveal = (entry.def.reveal ?? true) && !split.collapsed;
		await workspace.ensureSideLeaf(entry.viewType, entry.side, { active: false, reveal });
	}

	private detach(leaf: WorkspaceLeaf): void {
		this.closingLeaves.add(leaf);
		leaf.detach();
	}

	private locate(leaf: WorkspaceLeaf): LeafLocation {
		const root = leaf.getRoot();
		const workspace = this.plugin.app.workspace;
		if (root === workspace.leftSplit) return "left";
		if (root === workspace.rightSplit) return "right";
		return "main";
	}

	private computeContext(): SidebarTabContext {
		const app = this.plugin.app;
		// Without a root argument this searches the root split and popouts, never
		// the sidebars — focusing a managed tab must not change its own context.
		const leaf = app.workspace.getMostRecentLeaf();
		const view = leaf?.view ?? null;
		const file = view && "file" in view && view.file instanceof TFile ? view.file : null;
		return { app, leaf, view, viewType: view?.getViewType() ?? null, file };
	}

	private safeMatch(entry: Entry, context: SidebarTabContext): boolean {
		try {
			return entry.def.when(context);
		} catch (error) {
			console.error(`[SidebarTabRegistry] "${entry.def.id}" rule threw; treating as no match`, error);
			return false;
		}
	}

	private bind<T>(entry: Entry, value: Reactive<T>, apply: (value: T) => void): void {
		if (!isObservable(value)) {
			apply(value);
			return;
		}
		entry.subscriptions.push(
			(value as Observable<T>).subscribe((next) => {
				apply(next);
				this.schedule();
			})
		);
	}

	private refreshHeaders(entry: Entry): void {
		for (const leaf of this.plugin.app.workspace.getLeavesOfType(entry.viewType)) {
			// `updateHeader` is not in the public typings but is the only way to
			// re-read `getDisplayText()` without recreating the leaf.
			(leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.();
		}
	}

	private listen(source: { offref(ref: EventRef): void }, ref: EventRef): void {
		this.eventRefs.push({ source, ref });
	}
}

function sameContext(a: SidebarTabContext, b: SidebarTabContext): boolean {
	return a.leaf === b.leaf && a.file === b.file && a.viewType === b.viewType;
}

class SidebarTabView extends ItemView {
	override navigation = false;
	private cleanup: (() => void) | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly registry: SidebarTabRegistry,
		private readonly tabId: string,
		private readonly viewType: string
	) {
		super(leaf);
	}

	getViewType(): string {
		return this.viewType;
	}

	getDisplayText(): string {
		return this.registry.getEntry(this.tabId)?.title ?? "";
	}

	override getIcon(): string {
		return this.registry.getEntry(this.tabId)?.def.icon ?? "layout";
	}

	override onOpen(): Promise<void> {
		const entry = this.registry.getEntry(this.tabId);
		const root = this.contentEl;
		root.empty();
		if (!entry) {
			this.registry.schedule();
			return Promise.resolve();
		}
		applyClsTokens(root, entry.def.cls);
		const ctx: SidebarTabRenderContext = {
			app: this.app,
			leaf: this.leaf,
			context$: entry.context$.asObservable(),
			get context() {
				return entry.context$.value;
			},
		};
		this.cleanup = entry.def.render(root, ctx) ?? null;
		return Promise.resolve();
	}

	override onClose(): Promise<void> {
		this.cleanup?.();
		this.cleanup = null;
		this.registry.handleLeafClosed(this.tabId, this.leaf);
		return Promise.resolve();
	}
}
