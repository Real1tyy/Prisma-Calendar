import {
	activateView,
	intoDate,
	schemaDefaults,
	TemplaterService,
	type Command,
	type FrontmatterPatch,
	type HistoryEntry,
	type HistoryStack,
	type OperationNotifier,
	type SidebarTabHandle,
} from "@real1ty/obsidian-plugins";
import { Notice, TFile, type App } from "obsidian";
import { distinctUntilChanged, filter, firstValueFrom, type Subscription } from "rxjs";

import { getCalendarViewType, tid } from "../constants";
import type CustomCalendarPlugin from "../main";
import { PrismaViewRefSchema } from "../react/views/prisma-view-app";
import { registerPrismaReactView } from "../react/views/register-prisma-view";
import { registerUntrackedSidebarTab } from "../react/views/untracked-events-sidebar";
import type { PrismaCalendarSettingsStore } from "../types";
import type { CreateEventData, UpdateEventData } from "../types/event-boundaries";
import { isPathInCalendarDirectory } from "../utils/calendar/directory";
import { basenameForRetitle, generateUniqueEventPath } from "../utils/events/file-naming";
import { removeZettelId } from "../utils/events/zettel-id";
import { CalendarViewStateManager } from "./calendar-view-state-manager";
import type { CategoryTracker } from "./category-tracker";
import {
	AddZettelIdCommand,
	CommandManager,
	ConvertToRealCommand,
	ConvertToVirtualCommand,
	CreateEventCommand,
	CreateVirtualEventCommand,
	DeleteVirtualEventCommand,
	EditEventCommand,
} from "./commands";
import type { EventFileRepository } from "./event-file-repository";
import type { EventStore, UntrackedEventStore } from "./event-store";
import { FirstIndexNoticeStore } from "./first-index-notice-store";
import { HolidayStore, type HolidayConfig } from "./holidays";
import { IndexerRegistry } from "./indexer-registry";
import { formatFirstIndexNotice, tallyIndexedRows, tallyIndexedRowsAsync, type IndexingTally } from "./indexing-stats";
import { CalDAVSyncService } from "./integrations/caldav/sync";
import { CalDAVSyncStateManager } from "./integrations/caldav/sync-state-manager";
import { IntegrationDeletionStore } from "./integrations/deleted-event-tombstones";
import { ICSSubscriptionSyncService } from "./integrations/ics-subscription/sync";
import { ICSSubscriptionSyncStateManager } from "./integrations/ics-subscription/sync-state-manager";
import { SyncState } from "./integrations/sync-state";
import { log } from "./logging";
import type { NameSeriesTracker } from "./name-series-tracker";
import { createNavigationHistory, type NavigationEntry } from "./navigation-history-manager";
import type { NotificationManager } from "./notification-manager";
import { createEventOperationNotifier } from "./operation-notices";
import type { Parser } from "./parser";
import type { PrerequisiteTracker } from "./prerequisite-tracker";
import type { RecurringEventManager } from "./recurring-event-manager";
import { CalendarSettingsStore } from "./settings-store";
import { UntrackedDragCoordinator } from "./untracked-drag-coordinator";
import { VirtualEventStore } from "./virtual-event-store";

function dataFileCommandName(calendarName: string): string {
	return `Open Prisma data file (${calendarName})`;
}

/**
 * `localStorage` namespace for the per-calendar operation log. Device-local
 * (not `data.json`) because the history is a per-device record of what *this*
 * machine did — replicating it across devices would interleave two unrelated
 * timelines.
 */
const COMMAND_HISTORY_NAMESPACE = "prisma-calendar:state:command-history";

export interface CalendarBundleInfo {
	calendarId: string;
	name: string;
	directory: string;
	enabled: boolean;
	eventCount: number;
	untrackedEventCount: number;
}

export class CalendarBundle {
	// ─── Lifecycle ───────────────────────────────────────────────
	public readonly settingsStore: CalendarSettingsStore;
	public readonly fileRepository: EventFileRepository;
	public readonly parser: Parser;
	public readonly eventStore: EventStore;
	public readonly untrackedEventStore: UntrackedEventStore;
	public readonly recurringEventManager: RecurringEventManager;
	public readonly notificationManager: NotificationManager;
	public readonly categoryTracker: CategoryTracker;
	public readonly nameSeriesTracker: NameSeriesTracker;
	public readonly prerequisiteTracker: PrerequisiteTracker;
	public readonly templateService: TemplaterService;
	public readonly viewStateManager: CalendarViewStateManager;
	public readonly navigationHistory: HistoryStack<NavigationEntry>;
	public readonly commandManager: CommandManager;
	public readonly operationNotices: OperationNotifier;
	public readonly caldavSyncStateManager: CalDAVSyncStateManager;
	public readonly icsSubscriptionSyncStateManager: ICSSubscriptionSyncStateManager;
	public readonly holidayStore: HolidayStore;
	public readonly virtualEventStore: VirtualEventStore;
	public readonly integrationDeletionStore: IntegrationDeletionStore;
	public readonly viewType: string;
	private untrackedSidebarTab: SidebarTabHandle | null = null;
	public readonly untrackedDrag = new UntrackedDragCoordinator(() => this.untrackedSidebarTab);
	private readonly firstIndexNoticeStore = new FirstIndexNoticeStore();

	private app: App;
	private directory: string;
	private indexerRegistry: IndexerRegistry;
	private mainSettingsStore: PrismaCalendarSettingsStore;
	private caldavSync = new SyncState<CalDAVSyncService>("CalDAV");
	private icsSubscriptionSync = new SyncState<ICSSubscriptionSyncService>("ICS Subscription");
	private ribbonIconEl: HTMLElement | null = null;
	private destroyed = false;
	private initPromise: Promise<void> | null = null;
	private readonly subscriptions: Subscription[] = [];
	public readonly viewRef = schemaDefaults(PrismaViewRefSchema);

	constructor(
		public readonly plugin: CustomCalendarPlugin,
		public readonly calendarId: string,
		mainSettingsStore: PrismaCalendarSettingsStore
	) {
		this.app = plugin.app;
		this.mainSettingsStore = mainSettingsStore;
		this.settingsStore = new CalendarSettingsStore(mainSettingsStore, calendarId);
		this.viewType = getCalendarViewType(calendarId);
		this.directory = this.settingsStore.currentSettings.directory;

		this.indexerRegistry = IndexerRegistry.getInstance(this.app);

		const {
			fileRepository,
			parser,
			eventStore,
			untrackedEventStore,
			recurringEventManager,
			notificationManager,
			categoryTracker,
			nameSeriesTracker,
			prerequisiteTracker,
		} = this.indexerRegistry.getOrCreateIndexer(this.calendarId, this.settingsStore.settings$, this.mainSettingsStore);

		this.fileRepository = fileRepository;
		this.parser = parser;
		this.eventStore = eventStore;
		this.untrackedEventStore = untrackedEventStore;
		this.recurringEventManager = recurringEventManager;
		this.notificationManager = notificationManager;
		this.categoryTracker = categoryTracker;
		this.nameSeriesTracker = nameSeriesTracker;
		this.prerequisiteTracker = prerequisiteTracker;

		this.templateService = new TemplaterService(this.app);
		this.caldavSyncStateManager = new CalDAVSyncStateManager(
			this.app,
			this.fileRepository,
			this.fileRepository.allEvents,
			this.settingsStore.settings$
		);
		this.icsSubscriptionSyncStateManager = new ICSSubscriptionSyncStateManager(
			this.app,
			this.fileRepository,
			this.fileRepository.allEvents,
			this.settingsStore.settings$
		);
		this.viewStateManager = new CalendarViewStateManager();
		this.navigationHistory = createNavigationHistory();
		this.operationNotices = createEventOperationNotifier(plugin, this);
		this.commandManager = new CommandManager({
			sequencer: this.plugin.commandSequencer,
			// Scoped per calendar so two planning systems never share an
			// operation log — the Operation history modal reads whichever
			// calendar the user last acted in.
			persistence: {
				namespace: COMMAND_HISTORY_NAMESPACE,
				// Vault-scoped, not just calendar-scoped: every vault on the machine
				// shares one `app://obsidian.md` localStorage origin, so a bare
				// calendar id would make two vaults that both have a "default"
				// calendar read and overwrite each other's operation log.
				scope: `${this.app.vault.getName()}:${this.calendarId}`,
			},
		});
		this.holidayStore = new HolidayStore(this.app, this.settingsStore.currentSettings.holidays as HolidayConfig);
		this.virtualEventStore = new VirtualEventStore(this.app, this.settingsStore.settings$);
		this.integrationDeletionStore = new IntegrationDeletionStore(this.app, this.settingsStore.settings$);
		this.eventStore.setHolidayStore(this.holidayStore);
		this.eventStore.setVirtualEventStore(this.virtualEventStore);

		this.subscriptions.push(
			this.mainSettingsStore.settings$.subscribe(() => {
				// Bundle construction happens before first-launch device-role onboarding so
				// Obsidian can restore registered views. Do not arm automatic sync until
				// initialize() runs after that role prompt resolves.
				if (this.initPromise === null) return;
				this.startCalDAVAutoSync();
				this.startICSAutoSync();
			}),
			this.settingsStore.settings$.subscribe((settings) => {
				if (this.destroyed) return;
				this.updateRibbonIcon(settings.showRibbonIcon, settings.name);
				this.updateCommandNames(settings.name);
				this.updateLeafDisplayName(settings.name);

				const holidaySettingsChanged = this.holidayStore.updateConfig(settings.holidays as HolidayConfig);

				if (holidaySettingsChanged) {
					this.eventStore.refreshVirtualEvents();
				}
			}),
			this.fileRepository.indexingComplete$.pipe(filter(Boolean)).subscribe(() => {
				if (this.destroyed) return;
				void this.maybeShowFirstIndexNotice();
			})
		);
	}

	/**
	 * How the indexed rows resolve against the current property mapping
	 * (timed/all-day/untracked/dropped), computed synchronously. Costs hundreds of
	 * milliseconds on a large folder — for the user-initiated Doctor only; UI
	 * surfaces use {@link computeIndexingTally}.
	 */
	getIndexingTally(): IndexingTally {
		return tallyIndexedRows(this.fileRepository.getAllRows(), this.settingsStore.currentSettings);
	}

	/**
	 * The same tally, time-sliced so the caller's UI keeps painting. Resolves `null`
	 * when `signal` aborts or the bundle is destroyed mid-way.
	 */
	computeIndexingTally(signal?: AbortSignal): Promise<IndexingTally | null> {
		const rows = this.fileRepository.getAllRows();
		return log.withSpan(
			"indexing",
			"prisma.indexing.tally",
			async (span) => {
				const startedAt = performance.now();
				const result = await tallyIndexedRowsAsync(rows, this.settingsStore.currentSettings, signal);
				const durationMs = Math.round(performance.now() - startedAt);
				if (!result || this.destroyed) {
					span.setAttributes({ cancelled: true, durationMs });
					return null;
				}
				span.setAttributes({ durationMs, batches: result.batches });
				span.debug("Indexing tally computed", { rows: rows.length, durationMs, batches: result.batches });
				return result.tally;
			},
			{ attributes: { calendarId: this.calendarId, rows: rows.length } }
		);
	}

	private async maybeShowFirstIndexNotice(): Promise<void> {
		if (!this.firstIndexNoticeStore.claim(this.calendarId)) return;
		const tally = await this.computeIndexingTally();
		if (!tally) return;
		const directory = this.settingsStore.currentSettings.directory;
		new Notice(`Prisma Calendar — ${formatFirstIndexNotice(directory, tally)}`);
	}

	async initialize(): Promise<void> {
		this.initPromise ??= this.doInitialize();
		return this.initPromise;
	}

	/**
	 * Register the workspace view types synchronously so Obsidian can restore
	 * a leaf of either view from workspace.json *before* onLayoutReady fires.
	 * Deferring this until doInitialize() runs causes reloads to drop the
	 * active calendar leaf (it falls back to a "New tab" because the view
	 * type is unknown when layout restoration runs).
	 */
	registerView(): void {
		registerPrismaReactView(this.plugin, this, this.viewRef);
		this.untrackedSidebarTab = registerUntrackedSidebarTab(this.plugin.sidebarTabs, this);
	}

	private async doInitialize(): Promise<void> {
		await this.notificationManager.start();
		await this.fileRepository.start();
		await this.virtualEventStore.initialize();
		await this.integrationDeletionStore.initialize();
		await firstValueFrom(this.fileRepository.indexingComplete$.pipe(filter((complete) => complete)));

		if (this.destroyed) return;

		(
			this.app.workspace as unknown as {
				registerHoverLinkSource: (id: string, info: { display: string; defaultMod: boolean }) => void;
			}
		).registerHoverLinkSource(this.viewType, {
			display: this.settingsStore.currentSettings.name,
			defaultMod: true,
		});

		this.plugin.addCommand({
			id: `open-calendar-${this.calendarId}`,
			name: `Open ${this.settingsStore.currentSettings.name}`,
			callback: () => {
				void this.activateCalendarView();
			},
		});

		// The id predates the rename; changing it would drop users' hotkeys bound to it.
		this.plugin.addCommand({
			id: `open-virtual-events-${this.calendarId}`,
			name: dataFileCommandName(this.settingsStore.currentSettings.name),
			callback: () => {
				void this.openDataFile();
			},
		});

		this.subscriptions.push(
			this.plugin.licenseManager.isPro$.pipe(distinctUntilChanged()).subscribe((isPro) => {
				if (isPro) {
					this.onProActivated();
				} else {
					this.caldavSync.stopAutoSync();
					this.icsSubscriptionSync.stopAutoSync();
				}
			})
		);

		this.updateRibbonIcon(this.settingsStore.currentSettings.showRibbonIcon, this.settingsStore.currentSettings.name);
	}

	private onProActivated(): void {
		const caldavSettings = this.mainSettingsStore.currentSettings.caldav;

		if (caldavSettings.syncOnStartup) {
			const accountsForThisCalendar = caldavSettings.accounts.filter(
				(a) => a.enabled && a.calendarId === this.calendarId
			);

			for (const account of accountsForThisCalendar) {
				void this.syncAccount(account.id);
			}
		}

		const icsSubSettings = this.mainSettingsStore.currentSettings.icsSubscriptions;

		if (icsSubSettings.syncOnStartup) {
			const subscriptionsForThisCalendar = icsSubSettings.subscriptions.filter(
				(s) => s.enabled && s.calendarId === this.calendarId
			);

			for (const subscription of subscriptionsForThisCalendar) {
				void this.syncICSSubscription(subscription.id);
			}
		}

		this.startCalDAVAutoSync();
		this.startICSAutoSync();
	}

	prepareForRefresh(): void {
		this.fileRepository.detachSettingsSubscription();
		this.virtualEventStore.detachSettingsSubscription();
	}

	destroy(): void {
		this.destroyed = true;
		// Don't detach leaves here - Obsidian handles that automatically during plugin updates
		// Detaching in onunload causes leaves to reset to their original positions
		// See: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines#Don't+detach+leaves+in+%60onunload%60
		for (const sub of this.subscriptions) sub.unsubscribe();

		if (this.ribbonIconEl) {
			this.ribbonIconEl.remove();
			this.ribbonIconEl = null;
		}

		this.plugin.removeCommand(`open-calendar-${this.calendarId}`);
		this.plugin.removeCommand(`open-virtual-events-${this.calendarId}`);
		this.untrackedSidebarTab?.unregister();
		this.untrackedSidebarTab = null;
		this.untrackedDrag.destroy();

		this.caldavSync.destroy();
		this.icsSubscriptionSync.destroy();
		this.caldavSyncStateManager.destroy();
		this.icsSubscriptionSyncStateManager.destroy();
		this.holidayStore.clear();
		this.virtualEventStore.destroy();
		this.integrationDeletionStore.destroy();

		// dispose(), never clearHistory() — unloading the plugin must flush the
		// operation log, not erase it.
		this.commandManager.dispose();
		// Release shared infrastructure through registry (will only destroy if no other calendars are using it)
		this.indexerRegistry.releaseIndexer(this.calendarId, this.directory);
		// Don't destroy fileRepository/parser/eventStore/recurringEventManager directly - the registry handles that
		this.settingsStore.destroy();
	}

	// ─── Calendar View ────────────────────────────────────────────

	private updateRibbonIcon(show: boolean, name: string): void {
		if (show && !this.ribbonIconEl) {
			this.ribbonIconEl = this.plugin.addRibbonIcon("calendar-days", name, () => {
				void this.activateCalendarView();
			});
			this.ribbonIconEl.setAttribute("data-testid", tid("ribbon-open", this.calendarId));
		} else if (show && this.ribbonIconEl) {
			this.ribbonIconEl.setAttribute("aria-label", name);
		} else if (!show && this.ribbonIconEl) {
			this.ribbonIconEl.remove();
			this.ribbonIconEl = null;
		}
	}

	private updateLeafDisplayName(name: string): void {
		if (this.viewRef.viewConfig) {
			this.viewRef.viewConfig.displayText = name;
		}
		for (const leaf of this.app.workspace.getLeavesOfType(this.viewType)) {
			const leafAny = leaf as unknown as Record<string, unknown>;
			if (typeof leafAny["updateHeader"] === "function") {
				(leafAny["updateHeader"] as () => void)();
			}
			const titleEl = leafAny["tabHeaderInnerTitleEl"] as HTMLElement | undefined;
			if (titleEl) titleEl.textContent = name;
		}
		if (typeof activeDocument !== "undefined") {
			activeDocument
				.querySelectorAll<HTMLElement>(
					`.workspace-tab-header[data-type="${this.viewType}"] .workspace-tab-header-inner-title`
				)
				.forEach((el) => {
					el.textContent = name;
				});
		}
	}

	private updateCommandNames(name: string): void {
		const commands = (this.app as unknown as { commands: { commands: Partial<Record<string, { name: string }>> } })
			.commands.commands;
		const prefix = `${this.plugin.manifest.name}: `;
		const openCmd = commands[`prisma-calendar:open-calendar-${this.calendarId}`];
		if (openCmd) openCmd.name = `${prefix}Open ${name}`;
		const dataFileCmd = commands[`prisma-calendar:open-virtual-events-${this.calendarId}`];
		if (dataFileCmd) dataFileCmd.name = `${prefix}${dataFileCommandName(name)}`;
	}

	/** Opens this calendar's `Prisma.md` (virtual events + integration deletion history). */
	async openDataFile(): Promise<void> {
		const filePath = this.virtualEventStore.getFilePath();
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (file instanceof TFile) {
			await this.app.workspace.getLeaf(false).openFile(file);
		} else {
			new Notice(`Prisma data file not found: ${filePath}`);
		}
	}

	/** A Bases calendar showing this bundle mounted or unmounted; no workspace event says so. */
	refreshUntrackedSidebar(): void {
		this.untrackedSidebarTab?.refresh();
	}

	async activateCalendarView(): Promise<void> {
		await activateView(this.app.workspace, {
			viewType: this.viewType,
			placement: "tab",
			onReveal: async (leaf) => {
				await this.plugin.ensureCalendarViewFocus(leaf);
				this.plugin.rememberLastUsedCalendar(this.calendarId);
			},
		});
	}

	async navigateToEvent(dateISO: string, eventId?: string): Promise<void> {
		const parsedDate = intoDate(dateISO);
		if (!parsedDate) return;

		await this.activateCalendarView();
		const component = this.viewRef.calendarComponent;
		if (component) {
			component.navigateToDate(parsedDate, "timeGridWeek");
			if (eventId) {
				window.setTimeout(() => {
					component.highlightEventById(eventId, 5000);
				}, 100);
			}
		}
	}

	async openFileInCalendar(file: TFile): Promise<boolean> {
		const settings = this.settingsStore.currentSettings;

		if (!isPathInCalendarDirectory(file.path, settings.directory)) {
			return false;
		}

		const cache = this.app.metadataCache.getFileCache(file);
		const frontmatter = cache?.frontmatter;

		if (!frontmatter) {
			return false;
		}

		const dateValue: unknown = frontmatter[settings.startDateProp] || frontmatter[settings.startDayProp];

		const parsedDate = intoDate(dateValue);

		if (!parsedDate) {
			return false;
		}

		await this.activateCalendarView();

		// Get the calendar view and navigate to the date
		const { workspace } = this.app;
		const existingLeaves = workspace.getLeavesOfType(this.viewType);
		const calendarLeaf = existingLeaves.at(0);

		if (calendarLeaf) {
			const component = this.viewRef.calendarComponent;
			if (component) {
				component.navigateToDate(parsedDate, "timeGridWeek");
				window.setTimeout(() => {
					component.highlightEventByPath(file.path, 5000);
				}, 100);
			}
		}

		return true;
	}

	// ─── Utilities & Query API ───────────────────────────────────

	async undo(): Promise<boolean> {
		return await this.commandManager.undo();
	}

	async redo(): Promise<boolean> {
		return await this.commandManager.redo();
	}

	refreshCalendar(): void {
		// A refresh while a rescan is running joins it — clearing here would throw
		// away the rows that rescan already rebuilt, with nothing restarting it.
		if (this.fileRepository.isScanning) return;
		// Clear caches before resync so the rebuild sees empty state — otherwise
		// queries during the resync would read stale templates before the new
		// indexer events land.
		this.eventStore.clearWithoutNotify();
		this.recurringEventManager.clearWithoutNotify();
		this.fileRepository.resync();
	}

	getInfo(): CalendarBundleInfo {
		const settings = this.settingsStore.currentSettings;
		return {
			calendarId: this.calendarId,
			name: settings.name,
			directory: settings.directory,
			enabled: true,
			eventCount: this.eventStore.getAllEvents().length,
			untrackedEventCount: this.untrackedEventStore.getUntrackedEvents().length,
		};
	}

	getCalDAVSettings() {
		return this.mainSettingsStore.currentSettings.caldav;
	}

	getICSSubscriptionSettings() {
		return this.mainSettingsStore.currentSettings.icsSubscriptions;
	}

	// ─── Command Execution ───────────────────────────────────────

	/** `noticeFilePath` names the note the notice's **Open** action should show. */
	private async runCommand<T extends Command>(
		command: T,
		successMessage: string,
		errorMessage: string,
		noticeFilePath?: (command: T) => string | null
	): Promise<T | null> {
		try {
			const entry = await this.commandManager.executeCommand(command);
			this.operationNotices({ message: successMessage, entry, filePath: noticeFilePath?.(command) ?? null });
			return command;
		} catch (error) {
			log.error("commands", errorMessage, { calendarId: this.calendarId, error });
			new Notice(errorMessage);
			return null;
		}
	}

	/**
	 * Boolean variant of `runCommand` for callers that only care about
	 * success/failure, not the command instance. Folds the `!== null` check
	 * so virtual-event CRUD wrappers below can `return runCommandOk(...)`
	 * directly.
	 */
	private async runCommandOk(command: Command, successMessage: string, errorMessage: string): Promise<boolean> {
		return (await this.runCommand(command, successMessage, errorMessage)) !== null;
	}

	// ─── Event CRUD ───────────────────────────────────────────────

	async createEvent(eventData: CreateEventData): Promise<string | null> {
		const command = await this.runCommand(
			this.buildCreateEventCommand(eventData),
			"Event created successfully",
			"Failed to create event",
			(created) => created.getCreatedFilePath()
		);
		return command?.getCreatedFilePath() ?? null;
	}

	// Creates the file without registering a command — used by ConvertToRealCommand
	// to avoid double-registration on the undo stack.
	async createEventFile(eventData: Omit<CreateEventData, "virtual">): Promise<string | null> {
		const command = this.buildCreateEventCommand(eventData);
		await command.execute();
		return command.getCreatedFilePath();
	}

	private buildCreateEventCommand(eventData: Omit<CreateEventData, "virtual">): CreateEventCommand {
		const settings = this.settingsStore.currentSettings;
		return new CreateEventCommand(
			this.app,
			this,
			{
				filePath: null,
				title: eventData.title,
				start: eventData.start,
				end: eventData.end ?? undefined,
				allDay: eventData.allDay,
				preservedFrontmatter: eventData.preservedFrontmatter,
				...(eventData.content !== undefined ? { content: eventData.content } : {}),
			},
			settings.directory
		);
	}

	// ─── Virtual Event CRUD ──────────────────────────────────────

	async createVirtualEvent(eventData: CreateEventData): Promise<boolean> {
		return this.runCommandOk(
			new CreateVirtualEventCommand(this, {
				title: eventData.title,
				start: eventData.start,
				end: eventData.end,
				allDay: eventData.allDay,
				properties: eventData.preservedFrontmatter,
			}),
			"Virtual event created",
			"Failed to create virtual event"
		);
	}

	async deleteVirtualEvent(virtualEventId: string): Promise<boolean> {
		return this.runCommandOk(
			new DeleteVirtualEventCommand(this, virtualEventId),
			"Virtual event deleted",
			"Failed to delete virtual event"
		);
	}

	async convertToVirtual(filePath: string): Promise<boolean> {
		return this.runCommandOk(
			new ConvertToVirtualCommand(this.app, this, filePath),
			"Event converted to virtual",
			"Failed to convert to virtual"
		);
	}

	async convertToReal(virtualEventId: string): Promise<boolean> {
		return this.runCommandOk(
			new ConvertToRealCommand(this.app, this, virtualEventId),
			"Virtual event converted to real",
			"Failed to convert to real"
		);
	}

	// ─── Event Update ────────────────────────────────────────────

	async updateEvent(
		eventData: UpdateEventData,
		options: { ensureZettelId?: boolean; patch: FrontmatterPatch; renameTitle?: boolean }
	): Promise<string | null> {
		const { filePath } = eventData;

		try {
			const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
			if (!(abstractFile instanceof TFile)) {
				new Notice(`File not found: ${filePath}`);
				return null;
			}

			let file: TFile = abstractFile;
			let finalFilePath = filePath;

			const {
				file: zettelFile,
				path: zettelPath,
				command: zettelIdCommand,
			} = await this.ensureZettelId(file, finalFilePath, options.ensureZettelId ?? false);
			file = zettelFile;
			finalFilePath = zettelPath;

			const { newPath: titleNewPath, oldPath: pathBeforeTitleRename } = await this.renameFileForTitle(
				file,
				finalFilePath,
				eventData,
				options.renameTitle
			);
			if (titleNewPath) {
				finalFilePath = titleNewPath;
				const titleRenamedFile = this.app.vault.getAbstractFileByPath(finalFilePath);
				if (titleRenamedFile instanceof TFile) {
					file = titleRenamedFile;
				}
			}

			// If ensureZettelId or renameFileForTitle renamed the file, VaultTable's
			// async buildAndUpsertRow may not have inserted the new path yet when
			// EditEventCommand.snapshotByPath runs. Eagerly ingest so the row exists.
			if (finalFilePath !== filePath) {
				await this.fileRepository.ingestFile(file);
			}

			const eventDataForCommand = {
				...eventData,
				end: eventData.end ?? undefined,
			};
			const editCommand = new EditEventCommand(this.fileRepository, finalFilePath, eventDataForCommand, options.patch);

			let entry: HistoryEntry;
			if (zettelIdCommand || pathBeforeTitleRename) {
				await editCommand.execute();
				const titleRenameOldPath = pathBeforeTitleRename;
				const titleRenameNewPath = finalFilePath;
				entry = await this.commandManager.registerExecutedCommand({
					execute: async () => {
						if (zettelIdCommand) await zettelIdCommand.execute();
						if (titleRenameOldPath) {
							const f = this.app.vault.getAbstractFileByPath(titleRenameOldPath);
							if (f) await this.app.fileManager.renameFile(f, titleRenameNewPath);
						}
						// Same race as the first save: the redone rename needs its row too.
						const renamed = this.app.vault.getAbstractFileByPath(finalFilePath);
						if (renamed instanceof TFile) await this.fileRepository.ingestFile(renamed);
						await editCommand.execute();
					},
					undo: async () => {
						await editCommand.undo();
						if (titleRenameOldPath) {
							const f = this.app.vault.getAbstractFileByPath(titleRenameNewPath);
							if (f) await this.app.fileManager.renameFile(f, titleRenameOldPath);
						}
						if (zettelIdCommand) await zettelIdCommand.undo();
					},
					getType: () => (pathBeforeTitleRename ? "edit-with-rename" : "edit-event"),
					describe: () =>
						pathBeforeTitleRename
							? `Rename event: ${removeZettelId(pathBeforeTitleRename.split("/").pop()?.replace(/\.md$/, "") ?? "")} → ${eventData.title}`
							: `Edit event: ${eventData.title}`,
					canUndo: () => true,
				});
			} else {
				entry = await this.commandManager.executeCommand(editCommand);
			}

			this.operationNotices({ message: "Event updated successfully", entry, filePath: finalFilePath });
			return finalFilePath;
		} catch (error) {
			log.error("commands", "Failed to update event", { calendarId: this.calendarId, error });
			new Notice("Failed to update event");
			return null;
		}
	}

	private async ensureZettelId(
		file: TFile,
		filePath: string,
		shouldEnsure: boolean
	): Promise<{ file: TFile; path: string; command: AddZettelIdCommand | null }> {
		if (!shouldEnsure) {
			return { file, path: filePath, command: null };
		}

		const command = new AddZettelIdCommand(this.app, this, filePath);
		await command.execute();
		const renamedPath = command.getRenamedFilePath();
		if (renamedPath) {
			const renamedFile = this.app.vault.getAbstractFileByPath(renamedPath);
			return {
				file: renamedFile instanceof TFile ? renamedFile : file,
				path: renamedPath,
				command,
			};
		}
		return { file, path: filePath, command };
	}

	/** Renames the note when its title lives in the filename (no titleProp) and the save changed it. */
	private async renameFileForTitle(
		file: TFile,
		currentPath: string,
		eventData: UpdateEventData,
		renameTitle = true
	): Promise<{ newPath: string | null; oldPath: string | null }> {
		const settings = this.settingsStore.currentSettings;
		if (!renameTitle || !eventData.title || settings.titleProp) {
			return { newPath: null, oldPath: null };
		}

		const newBasename = basenameForRetitle(file.basename, eventData.title);
		if (!newBasename) {
			return { newPath: null, oldPath: null };
		}

		const parentPath = file.parent?.path || "";
		const { fullPath } = generateUniqueEventPath(this.app, parentPath, newBasename);
		await this.app.fileManager.renameFile(file, fullPath);

		return { newPath: fullPath, oldPath: currentPath };
	}

	// ─── CalDAV Sync ──────────────────────────────────────────────

	async syncAccount(accountId: string): Promise<void> {
		return this.caldavSync.sync(accountId, () => this.performCalDAVSync(accountId));
	}

	private async performCalDAVSync(accountId: string): Promise<void> {
		const caldavSettings = this.mainSettingsStore.currentSettings.caldav;
		const account = caldavSettings.accounts.find((a) => a.id === accountId && a.calendarId === this.calendarId);

		if (!account) {
			log.error("sync.caldav", "Account not found for this calendar", { accountId, calendarId: this.calendarId });
			new Notice("Account not found for this calendar");
			return;
		}

		if (!account.enabled) {
			return;
		}

		if (account.selectedCalendars.length === 0) {
			return;
		}

		for (const calendarUrl of account.selectedCalendars) {
			const syncServiceKey = `${accountId}-${calendarUrl}`;
			let syncService = this.caldavSync.getService(syncServiceKey);

			if (!syncService) {
				syncService = new CalDAVSyncService({
					app: this.app,
					bundle: this,
					mainSettingsStore: this.mainSettingsStore,
					syncStateManager: this.caldavSyncStateManager,
					account,
					calendar: {
						url: calendarUrl,
						displayName: `${account.name} - ${calendarUrl.split("/").pop() || "Calendar"}`,
					},
				});
				await syncService.initialize();
				this.caldavSync.setService(syncServiceKey, syncService);
			}

			await syncService.sync();
		}
	}

	private startCalDAVAutoSync(): void {
		if (!this.plugin.licenseManager.isPro) return;

		this.startAutoSync({
			syncState: this.caldavSync,
			getSettings: () => this.mainSettingsStore.currentSettings.caldav,
			getItems: (settings) => settings.accounts.filter((a) => a.enabled && a.calendarId === this.calendarId),
			syncFn: (id) => this.syncAccount(id),
		});
	}

	// ─── ICS Subscription Sync ────────────────────────────────────

	async syncICSSubscription(subscriptionId: string): Promise<void> {
		return this.icsSubscriptionSync.sync(subscriptionId, () => this.performICSSubscriptionSync(subscriptionId));
	}

	private async performICSSubscriptionSync(subscriptionId: string): Promise<void> {
		const icsSubSettings = this.mainSettingsStore.currentSettings.icsSubscriptions;
		const subscription = icsSubSettings.subscriptions.find(
			(s) => s.id === subscriptionId && s.calendarId === this.calendarId
		);

		if (!subscription) {
			log.error("sync.ics", "Subscription not found for this calendar", {
				subscriptionId,
				calendarId: this.calendarId,
			});
			new Notice("Subscription not found for this calendar");
			return;
		}

		if (!subscription.enabled) {
			return;
		}

		let syncService = this.icsSubscriptionSync.getService(subscriptionId);

		if (!syncService) {
			syncService = new ICSSubscriptionSyncService({
				app: this.app,
				bundle: this,
				mainSettingsStore: this.mainSettingsStore,
				syncStateManager: this.icsSubscriptionSyncStateManager,
				subscription,
			});
			this.icsSubscriptionSync.setService(subscriptionId, syncService);
		}

		await syncService.sync();
	}

	private startICSAutoSync(): void {
		if (!this.plugin.licenseManager.isPro) return;

		this.startAutoSync({
			syncState: this.icsSubscriptionSync,
			getSettings: () => this.mainSettingsStore.currentSettings.icsSubscriptions,
			getItems: (settings) => settings.subscriptions.filter((s) => s.enabled && s.calendarId === this.calendarId),
			syncFn: (id) => this.syncICSSubscription(id),
		});
	}

	private startAutoSync<
		TService extends { destroy(): void },
		TSettings,
		TItem extends { id: string; syncIntervalMinutes: number },
	>(config: {
		syncState: SyncState<TService>;
		getSettings: () => TSettings & { enableAutoSync: boolean };
		getItems: (settings: TSettings) => TItem[];
		syncFn: (id: string) => Promise<void>;
	}): void {
		const settings = config.getSettings();

		if (!settings.enableAutoSync) {
			config.syncState.stopAutoSync();
			return;
		}

		const items = config.getItems(settings);
		config.syncState.startAutoSync(items, config.syncFn);
	}
}
