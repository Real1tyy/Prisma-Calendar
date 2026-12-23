import { ItemView, TFile, type Command, type EventRef, type Plugin, type WorkspaceLeaf } from "obsidian";
import { BehaviorSubject, isObservable, Observable, Subject, type Subscription } from "rxjs";

import { applyClsTokens } from "../../utils/css-utils";
import { planSidebarTab } from "./plan";
import type {
	LeafLocation,
	Reactive,
	SidebarSide,
	SidebarTabContext,
	SidebarTabDefinition,
	SidebarTabFocusOptions,
	SidebarTabHandle,
	SidebarTabRenderContext,
} from "./types";

interface Entry {
	def: SidebarTabDefinition;
	viewType: string;
	commandId: string;
	side: SidebarSide;
	enabled: boolean;
	title: string;
	dismissed: boolean;
	context$: BehaviorSubject<SidebarTabContext>;
	focus$: Subject<void>;
	/** A focus request the tab content hadn't subscribed to yet; delivered on its first subscribe. */
	pendingFocus: boolean;
	command: Command | null;
	/** What Obsidian prepended to the command name (`<plugin name>: `), so renames keep it. */
	commandPrefix: string;
	subscriptions: Subscription[];
}

/**
 * Contextual sidebar tabs: each registered tab lives in the left or right
 * sidebar exactly while its rule matches what the main area shows, follows its
 * side/enabled/title streams live, and gets a `Show <title>` command that
 * navigates to it. One registry per plugin; it tears itself down with the
 * plugin. Full model: [[knowledge-contextual-sidebar-tabs]].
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
			commandId: `show-${def.id}`,
			side: "right",
			enabled: true,
			title: "",
			dismissed: false,
			context$: new BehaviorSubject(this.computeContext()),
			focus$: new Subject<void>(),
			pendingFocus: false,
			command: null,
			commandPrefix: "",
			subscriptions: [],
		};
		this.bind(entry, def.side, (side) => (entry.side = side));
		this.bind(entry, def.enabled ?? true, (enabled) => (entry.enabled = enabled));
		this.bind(entry, def.title, (title) => {
			entry.title = title;
			this.refreshHeaders(entry);
			this.renameCommand(entry);
		});
		if (def.refresh$) entry.subscriptions.push(def.refresh$.subscribe(() => this.schedule()));
		this.entries.set(def.id, entry);
		this.addCommand(entry);

		if (!this.obsidianViewTypes.has(viewType)) {
			this.obsidianViewTypes.add(viewType);
			// The factory resolves the definition by id on every open, so a
			// re-registered id renders through its new closure, never a stale one.
			this.plugin.registerView(viewType, (leaf) => new (sidebarTabViewClass())(leaf, this, def.id, viewType));
		}
		this.schedule();

		return {
			viewType,
			commandId: entry.commandId,
			refresh: () => this.schedule(),
			focus: (options) => this.focus(def.id, options),
			collapse: () => this.collapse(def.id),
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
	 * adopted or removed by the first pass. Commands go with the plugin.
	 * Later `unregister()` calls are no-ops.
	 */
	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		for (const { source, ref } of this.eventRefs) source.offref(ref);
		this.eventRefs.length = 0;
		for (const entry of this.entries.values()) this.release(entry);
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
		entry.pendingFocus = false;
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
		} while (this.shouldDrainAgain());
	}

	/** A method, not an inline read: `schedule()` sets `pending` during the awaited pass, which flow narrowing can't see. */
	private shouldDrainAgain(): boolean {
		return this.pending && !this.destroyed;
	}

	private unregister(id: string): void {
		const entry = this.entries.get(id);
		if (!entry) return;
		this.entries.delete(id);
		this.release(entry);
		this.plugin.removeCommand(entry.commandId);
		for (const leaf of this.plugin.app.workspace.getLeavesOfType(entry.viewType)) this.detach(leaf);
	}

	private release(entry: Entry): void {
		for (const sub of entry.subscriptions) sub.unsubscribe();
		entry.context$.complete();
		entry.focus$.complete();
	}

	private isAvailable(entry: Entry): boolean {
		return (
			!this.destroyed && this.entries.has(entry.def.id) && entry.enabled && this.safeMatch(entry, this.computeContext())
		);
	}

	/**
	 * Already on screen → nothing. Otherwise clear a manual close so the pass
	 * recreates the tab, then `revealLeaf` (which expands a collapsed sidebar and
	 * selects the tab) and ask the content to take focus.
	 */
	private async focus(id: string, { takeFocus = true }: SidebarTabFocusOptions = {}): Promise<void> {
		const entry = this.entries.get(id);
		if (!entry || !this.isAvailable(entry)) return;
		const workspace = this.plugin.app.workspace;
		const before = workspace.getLeavesOfType(entry.viewType).at(0);
		if (before && this.locate(before) !== "main" && isLeafShown(before)) return;

		entry.dismissed = false;
		this.schedule();
		await this.whenIdle();
		const leaf = workspace.getLeavesOfType(entry.viewType).at(0);
		if (!leaf || !this.entries.has(id)) return;
		await workspace.revealLeaf(leaf);
		if (!takeFocus) return;
		if (entry.focus$.observed) entry.focus$.next();
		else entry.pendingFocus = true;
	}

	private collapse(id: string): void {
		const entry = this.entries.get(id);
		if (!entry) return;
		const workspace = this.plugin.app.workspace;
		const leaf = workspace.getLeavesOfType(entry.viewType).at(0);
		if (!leaf || !isLeafShown(leaf)) return;
		const location = this.locate(leaf);
		if (location === "left") workspace.leftSplit.collapse();
		else if (location === "right") workspace.rightSplit.collapse();
	}

	private addCommand(entry: Entry): void {
		const name = commandName(entry.title);
		const command = this.plugin.addCommand({
			id: entry.commandId,
			name,
			checkCallback: (checking) => {
				if (!this.isAvailable(entry)) return false;
				if (!checking) void this.focus(entry.def.id);
				return true;
			},
		});
		entry.command = command;
		// `addCommand` prefixes the name in place with the plugin's name.
		entry.commandPrefix = command.name.endsWith(name) ? command.name.slice(0, command.name.length - name.length) : "";
	}

	private renameCommand(entry: Entry): void {
		if (entry.command) entry.command.name = entry.commandPrefix + commandName(entry.title);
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

			const leaves = workspace.getLeavesOfType(entry.viewType);
			const leaf = leaves.at(0);
			const extras = leaves.slice(1);
			for (const extra of extras) this.detach(extra);
			const existing = leaf ? this.locate(leaf) : null;
			const action = planSidebarTab({ matched, side: entry.side, existing, dismissed: entry.dismissed });

			if (action === "keep" && entry.dismissed) entry.dismissed = false;
			// A tab the user was looking at stays in view when its side changes,
			// even if the destination sidebar is collapsed.
			const keepInView = action === "move" && leaf !== undefined && isLeafShown(leaf);
			if ((action === "detach" || action === "move") && leaf) {
				this.handBackActive(leaf, context.leaf);
				this.detach(leaf);
			}
			if (action === "detach") entry.pendingFocus = false;
			if (action === "create" || action === "move") await this.create(entry, keepInView);
		}
	}

	/**
	 * A new tab is selected into an **open** sidebar — it appears because the
	 * user just switched to what it belongs to — but never expands a collapsed
	 * one: `ensureSideLeaf`'s reveal goes through `revealLeaf`, which would.
	 */
	private async create(entry: Entry, forceReveal: boolean): Promise<void> {
		const workspace = this.plugin.app.workspace;
		const split = entry.side === "left" ? workspace.leftSplit : workspace.rightSplit;
		const reveal = forceReveal || !split.collapsed;
		await workspace.ensureSideLeaf(entry.viewType, entry.side, { active: false, reveal });
	}

	/**
	 * Detaching the *active* leaf makes Obsidian focus another one, and that
	 * focus closes an open modal — changing the tab's side from Settings while
	 * the cursor was last in the tab would close Settings. Quietly make the
	 * main-area leaf active first.
	 */
	private handBackActive(leaf: WorkspaceLeaf, mainLeaf: WorkspaceLeaf | null): void {
		const workspace = this.plugin.app.workspace;
		if (!mainLeaf || workspace.getActiveViewOfType(sidebarTabViewClass())?.leaf !== leaf) return;
		workspace.setActiveLeaf(mainLeaf, { focus: false });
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
			value.subscribe((next) => {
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

/**
 * `Show <title>` in Obsidian's own sentence case ("Backlinks" → "Show
 * backlinks"); a leading acronym ("AI chat") keeps its capitals.
 */
function commandName(title: string): string {
	const leadingAcronym = /^\p{Lu}{2}/u.test(title);
	return `Show ${leadingAcronym ? title : title.charAt(0).toLowerCase() + title.slice(1)}`;
}

function sameContext(a: SidebarTabContext, b: SidebarTabContext): boolean {
	return a.leaf === b.leaf && a.file === b.file && a.viewType === b.viewType;
}

/** Hand a pending focus request to the first subscriber, then stream later ones. */
function focusStream(entry: Entry): Observable<void> {
	return new Observable<void>((subscriber) => {
		const subscription = entry.focus$.subscribe(subscriber);
		if (entry.pendingFocus) {
			entry.pendingFocus = false;
			subscriber.next();
		}
		return subscription;
	});
}

// Built on first use, not at module load: the shared barrel re-exports this
// file, and plugins whose tests mock `obsidian` without `ItemView` would
// otherwise crash on import ("Class extends value undefined").
let SidebarTabViewClass: ReturnType<typeof defineSidebarTabView> | null = null;

function sidebarTabViewClass(): ReturnType<typeof defineSidebarTabView> {
	SidebarTabViewClass ??= defineSidebarTabView();
	return SidebarTabViewClass;
}

function defineSidebarTabView() {
	return class SidebarTabView extends ItemView {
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
				focus$: focusStream(entry),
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
	};
}

/** The leaf's content is on screen: its sidebar is expanded and it is the selected tab. */
function isLeafShown(leaf: WorkspaceLeaf): boolean {
	const rect = leaf.view.containerEl.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0;
}
