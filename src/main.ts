import {
	createMonotonicSequencer,
	deepEqualJsonLike,
	describeError,
	ensureDirectory,
	normalizeDirectory,
	registerPluginCommands,
	ReleaseCheckService,
	setIconPickerImplementation,
	SettingsStore,
	SidebarTabRegistry,
	waitForCacheReady,
	type Sequencer,
	type SyncGate,
} from "@real1ty/obsidian-plugins";
import {
	mountMobileKeyboardDismiss,
	registerReactCodeBlock,
	showReactIconPicker,
	showWhatsNewReactModal,
} from "@real1ty/obsidian-plugins-react";
import { Notice, Plugin, TFile, type View, type WorkspaceLeaf } from "obsidian";

import CHANGELOG_CONTENT from "../../docs-site/docs/changelog.md";
import { registerPrismaCalendarCommands } from "./commands";
import { CustomCalendarSettingsTab } from "./components";
import { activeSessionCodeBlock } from "./components/active-session-block";
import { AI_CHAT_VIEW_TYPE, AIChatView } from "./components/ai-chat-view";
import type { CalendarComponent } from "./components/calendar-view";
import { deletedEventsCodeBlock } from "./components/deleted-events-block";
import { showICSImportProgressModal } from "./components/modals";
import { registerPrismaBasesView } from "./components/views/bases-calendar-view";
import { virtualEventsCodeBlock } from "./components/virtual-events-block";
import { CSS_PREFIX, PRISMA_CALENDAR_PLUGIN_ID } from "./constants";
import {
	CalendarBundle,
	DeviceRoleStore,
	IndexerRegistry,
	LastUsedCalendarStore,
	MinimizedModalManager,
	PrismaCalendarApiManager,
} from "./core";
import { findBundleById, findBundleForDataFile } from "./core/api/bundle-resolver";
import { registerPrismaLogoIcon } from "./core/brand-icon";
import { scanVaultForDirectorySuggestions } from "./core/directory-suggestions";
import { registerFileMenuActions } from "./core/file-menu";
import { exportCalendarAsICS } from "./core/integrations/ics-export";
import { importEventsToCalendar } from "./core/integrations/ics-import";
import { createLicenseManager, type LicenseManager } from "./core/license";
import { createPrismaLogging, log, type PrismaLogging } from "./core/logging";
import { registerPrismaLogsView, type PrismaLogsView } from "./core/logs-view";
import { installPrismaPerfBridge } from "./core/perf-bridge";
import { createPrismaSyncGate, waitToFollowSession } from "./core/prisma-sync-gate";
import { announceReleaseUpdate } from "./core/release-update-notice";
import { createTimeTrackerSync, type TimeTrackerSync } from "./core/time-tracker-session";
import { transformLegacyVirtualEventsFiles } from "./core/virtual-event-migration";
import { buildWhatsNewConfig, openPrismaChangelog } from "./core/whats-new-config";
import { openCalendarSelectModal, openDeviceRoleModal, openFirstLaunchModal, openICSImportModal } from "./react/modals";
// Onboarding tour disabled for now — kept in the codebase but not wired up.
// import { startPrismaTour } from "./react/onboarding/prisma-tour";
import { CustomCalendarSettingsSchema, type PrismaCalendarSettingsStore } from "./types";
import { type CalDAVAccount, type ICSSubscription } from "./types/integrations";
import { migrateSettings } from "./utils/calendar/migrations";
import { createDefaultCalendarConfig } from "./utils/calendar/settings";
import { isPrismaSurface } from "./utils/prisma-surface";

export default class CustomCalendarPlugin extends Plugin {
	readonly changelogContent: string = CHANGELOG_CONTENT;
	settingsStore!: PrismaCalendarSettingsStore;
	deviceRoleStore!: DeviceRoleStore;
	timeTrackerSync!: TimeTrackerSync;
	syncGate!: SyncGate;
	calendarBundles: CalendarBundle[] = [];
	sidebarTabs!: SidebarTabRegistry;
	apiManager!: PrismaCalendarApiManager;
	licenseManager!: LicenseManager;
	logging!: PrismaLogging;
	logsView!: PrismaLogsView;
	releaseCheckService!: ReleaseCheckService;
	settingsSessionState = { tab: "general", scrollTop: { current: 0 } };
	// Shared across every calendar's CommandManager so undo/redo can resolve the
	// most-recently-mutated calendar (see read-operations.resolveHistoryBundle).
	readonly commandSequencer: Sequencer = createMonotonicSequencer();
	private lastUsedCalendarStore = new LastUsedCalendarStore();
	private registeredViewTypes: Set<string> = new Set();

	get isProEnabled(): boolean {
		return this.licenseManager.isPro;
	}

	override async onload() {
		// Logging comes up first so everything below — migrations included — can
		// log; sinks follow the settings once they have loaded.
		this.logging = createPrismaLogging(this);
		log.bind(this.logging.service);

		setIconPickerImplementation(showReactIconPicker);
		const isFirstLaunch = (await this.loadData()) === null;
		await migrateSettings(this);
		this.settingsStore = new SettingsStore(this, CustomCalendarSettingsSchema);
		await this.settingsStore.loadSettings();
		this.settingsStore.watch(
			(settings) => settings.logging,
			(logging) => this.logging.controller.apply(logging),
			{ immediate: true, compare: deepEqualJsonLike }
		);
		log.info("plugin", "Plugin loading", {
			version: this.manifest.version,
			firstLaunch: isFirstLaunch,
			calendars: this.settingsStore.currentSettings.calendars.length,
		});

		this.licenseManager = createLicenseManager(this.app, this.settingsStore, this.manifest.version);
		const licenseStatusSubscription = this.licenseManager.status$.subscribe((status) => {
			// High-level state only — never the key or the cached token.
			log.info("license", "License status changed", {
				state: status.state,
				activations: `${status.activationsCurrent}/${status.activationsLimit}`,
				entitlementStatus: status.entitlementStatus,
				...(status.errorMessage !== null ? { error: status.errorMessage } : {}),
			});
		});
		this.register(() => licenseStatusSubscription.unsubscribe());
		this.releaseCheckService = new ReleaseCheckService({
			owner: "Real1tyy",
			repo: "Prisma-Calendar",
			currentVersion: this.manifest.version,
			storageKey: "prisma-calendar:release-check",
			isEnabled: () => this.settingsStore.currentSettings.checkForReleaseUpdates,
		});

		const pluginDir = this.manifest.dir;
		if (!pluginDir) throw new Error("Prisma Calendar cannot resolve its plugin directory");
		this.deviceRoleStore = new DeviceRoleStore(this.app.vault.adapter, pluginDir);
		await this.deviceRoleStore.load();

		const registry = IndexerRegistry.getInstance(this.app);
		registry.setDeviceRoleStore(this.deviceRoleStore);
		this.syncGate = createPrismaSyncGate(this);
		registry.setSyncGate(this.syncGate);
		this.timeTrackerSync = createTimeTrackerSync(this);

		await this.ensureMinimumCalendars();

		// Before the bundles: each registers its sidebar tab synchronously, so a
		// tab restored from workspace.json finds its view type.
		this.sidebarTabs = new SidebarTabRegistry(this);
		this.initializeCalendarBundles();
		registerPrismaBasesView(this);
		this.registerDataFileCodeFences();
		this.apiManager = new PrismaCalendarApiManager(this);
		this.apiManager.exposeFree();

		// Stress/E2E perf instrumentation — gated on the harness-set `window.E2E`
		// flag so production runs install nothing and pay no measurement overhead.
		if ((window as unknown as { E2E?: boolean }).E2E) {
			installPrismaPerfBridge(this);
		}

		this.register(await registerPrismaLogoIcon());
		// Every field in Prisma's own UI gets the hide-keyboard button on mobile.
		this.register(
			mountMobileKeyboardDismiss(this.app, {
				isInScope: isPrismaSurface,
				cssPrefix: CSS_PREFIX,
			})
		);
		this.addSettingTab(new CustomCalendarSettingsTab(this.app, this));

		this.registerAIChatView();
		this.logsView = registerPrismaLogsView(this);
		registerPrismaCalendarCommands(this);
		registerPluginCommands(this, {
			pluginId: PRISMA_CALENDAR_PLUGIN_ID,
			openChangelog: () => openPrismaChangelog(this, "command"),
			updateAvailable: () =>
				this.settingsStore.currentSettings.checkForReleaseUpdates &&
				this.releaseCheckService.notice$.getValue() !== null,
		});
		registerFileMenuActions(this);

		const licenseSubscription = this.licenseManager.isPro$.subscribe((isPro) => {
			if (isPro) {
				this.apiManager.expose();
			} else {
				this.apiManager.unexpose();
			}
		});
		this.register(() => licenseSubscription.unsubscribe());

		this.app.workspace.onLayoutReady(() => {
			void waitForCacheReady(this.app).then(async () => {
				if (isFirstLaunch) {
					await this.showFirstLaunchOnboarding();
				} else {
					await this.promptForDeviceRole();
					await this.ensureCalendarBundlesReady();
					void this.checkForUpdates();
					void announceReleaseUpdate(this.releaseCheckService, this.settingsStore.currentSettings.releaseUpdateNotice);
				}
				// Onboarding tour disabled for now — auto-start intentionally not called.
				// // Auto-start the onboarding tour whenever it hasn't been completed —
				// // not only on the very first launch. A user who quit before finishing
				// // (tutorialCompleted still false) gets it again next time they open.
				// this.maybeStartOnboardingTour();
			});
			void this.licenseManager.initialize();
		});
		this.registerDomEvent(activeDocument, "visibilitychange", () => {
			if (activeDocument.visibilityState === "hidden") void this.logging.controller.flushOtlp();
		});
		this.registerDomEvent(window, "pagehide", () => {
			void this.logging.controller.flushOtlp();
		});
		log.info("plugin", "Plugin loaded", { bundles: this.calendarBundles.length });
	}

	override onunload(): void {
		log.info("plugin", "Plugin unloading");
		MinimizedModalManager.clear();

		this.licenseManager.dispose();
		// First, so the bundle teardown below cannot detach sidebar leaves on unload.
		this.sidebarTabs.destroy();

		for (const bundle of this.calendarBundles) {
			bundle.destroy();
		}
		this.calendarBundles = [];
		this.registeredViewTypes.clear();

		const registry = IndexerRegistry.getInstance(this.app);
		registry.destroy();
		this.apiManager.destroy();

		// Last, so every teardown above could still log. The controller flushes
		// the file sink asynchronously; destroying the service only completes
		// the change stream and never blocks that flush.
		void this.logging.controller.dispose();
		log.unbind();
		this.logging.service.destroy();
	}

	async ensureCalendarViewFocus(leaf: WorkspaceLeaf): Promise<void> {
		// Ensure view is loaded if deferred (Obsidian 1.7.2+)
		if (typeof leaf.loadIfDeferred === "function") {
			await leaf.loadIfDeferred();
		}

		this.app.workspace.setActiveLeaf(leaf, { focus: true });

		// Focus the view's container to make commands available
		window.setTimeout(() => leaf.view.containerEl.focus(), 10);
	}

	get lastUsedCalendarId(): string | null {
		return this.lastUsedCalendarStore.get();
	}

	rememberLastUsedCalendar(calendarId: string): void {
		this.lastUsedCalendarStore.set(calendarId);
	}

	private registerDataFileCodeFences(): void {
		registerReactCodeBlock(this, virtualEventsCodeBlock(this));
		registerReactCodeBlock(this, deletedEventsCodeBlock(this));
		registerReactCodeBlock(this, activeSessionCodeBlock(this.timeTrackerSync.deviceId));
	}

	private registerAIChatView(): void {
		this.registerViewTypeSafe(AI_CHAT_VIEW_TYPE, (leaf) => new AIChatView(leaf, this));
	}

	getActiveBundleFromLeaf(): CalendarBundle | null {
		const leaf = this.app.workspace.getMostRecentLeaf();
		if (!leaf) return null;
		const viewType = leaf.view.getViewType();
		return this.calendarBundles.find((b) => b.viewType === viewType) ?? null;
	}

	getActiveCalendarComponent(): CalendarComponent | null {
		return this.getActiveBundleFromLeaf()?.viewRef.calendarComponent ?? null;
	}

	getBundleById(calendarId: string): CalendarBundle | null {
		return findBundleById(this.calendarBundles, calendarId);
	}

	getBundleForDataFile(filePath: string): CalendarBundle | null {
		return findBundleForDataFile(this.calendarBundles, filePath);
	}

	private initializeCalendarBundles(): void {
		const settings = this.settingsStore.currentSettings;

		this.calendarBundles = settings.calendars
			.filter((calendarConfig) => calendarConfig.enabled)
			.map((calendarConfig) => new CalendarBundle(this, calendarConfig.id, this.settingsStore));

		for (const bundle of this.calendarBundles) {
			bundle.registerView();
		}
	}

	async ensureCalendarBundlesReady(): Promise<void> {
		return log.withSpan(
			"plugin",
			"prisma.startup",
			async (startupSpan) => {
				await transformLegacyVirtualEventsFiles(this.app, this.settingsStore.currentSettings.calendars);
				// Prisma.md is read before the bundles index anything, so no startup write
				// mistakes the running session's event for a finished one. It is followed
				// only after them: adopting a session reads the event note it points at.
				let signalBundlesReady = (): void => {};
				const bundlesReady = new Promise<void>((resolve) => {
					signalBundlesReady = resolve;
				});
				await this.timeTrackerSync.start(
					this.calendarBundles.map((bundle) => bundle.calendarId),
					bundlesReady.then(() => waitToFollowSession(this.syncGate))
				);
				for (const bundle of this.calendarBundles) {
					await startupSpan.withChild("prisma.bundle.initialize", () => bundle.initialize(), {
						scope: "indexing",
						attributes: { calendarId: bundle.calendarId },
					});
				}
				signalBundlesReady();
			},
			{ attributes: { bundles: this.calendarBundles.length } }
		);
	}

	private async ensureMinimumCalendars(): Promise<void> {
		const settings = this.settingsStore.currentSettings;

		if (settings.calendars.length === 0) {
			const defaultCalendar = createDefaultCalendarConfig("default", "Main Calendar");

			await this.settingsStore.updateSettings((currentSettings) => ({
				...currentSettings,
				calendars: [defaultCalendar],
			}));

			log.info("settings", "Created the default calendar because none existed");
		}
	}

	async addCalendarBundle(calendarId: string): Promise<void> {
		const bundle = new CalendarBundle(this, calendarId, this.settingsStore);
		this.calendarBundles.push(bundle);
		bundle.registerView();
		await bundle.initialize();
	}

	async removeCalendarBundle(calendarId: string): Promise<void> {
		const idx = this.calendarBundles.findIndex((b) => b.calendarId === calendarId);
		if (idx === -1) return;
		const bundle = this.calendarBundles[idx];

		this.app.workspace.detachLeavesOfType(bundle.viewType);
		this.registeredViewTypes.delete(bundle.viewType);

		// `destroy()` deliberately preserves the persisted operation log (an
		// unload must not erase it) — but a *deleted* calendar has nothing left
		// to describe, so drop its log rather than orphan the storage entry.
		await bundle.commandManager.clearHistory();
		bundle.destroy();
		this.calendarBundles.splice(idx, 1);
	}

	prepareForBundleRefresh(): void {
		for (const bundle of this.calendarBundles) {
			bundle.prepareForRefresh();
		}
	}

	async refreshCalendarBundles(): Promise<void> {
		MinimizedModalManager.clear();
		this.prepareForBundleRefresh();

		const openViewTypes = new Set(
			this.calendarBundles
				.filter((b) => this.app.workspace.getLeavesOfType(b.viewType).length > 0)
				.map((b) => b.viewType)
		);
		for (const bundle of this.calendarBundles) {
			this.app.workspace.detachLeavesOfType(bundle.viewType);
			this.registeredViewTypes.delete(bundle.viewType);
		}

		for (const bundle of this.calendarBundles) {
			bundle.destroy();
		}
		this.calendarBundles = [];

		this.initializeCalendarBundles();
		await this.ensureCalendarBundlesReady();

		for (const bundle of this.calendarBundles) {
			if (openViewTypes.has(bundle.viewType)) {
				await bundle.activateCalendarView();
			}
		}
	}

	registerViewTypeSafe(viewType: string, viewCreator: (leaf: WorkspaceLeaf) => View): boolean {
		if (this.registeredViewTypes.has(viewType)) {
			return false;
		}
		this.registerView(viewType, viewCreator);
		this.registeredViewTypes.add(viewType);
		return true;
	}

	async openCurrentNoteInCalendar(): Promise<void> {
		const activeFile = this.app.workspace.getActiveFile();

		if (!activeFile || !(activeFile instanceof TFile)) {
			new Notice("No file is currently open");
			return;
		}

		// Find the first calendar bundle that can handle this file
		for (const bundle of this.calendarBundles) {
			const opened = await bundle.openFileInCalendar(activeFile);
			if (opened) {
				this.rememberLastUsedCalendar(bundle.calendarId);
				return;
			}
		}

		// No matching calendar found
		new Notice("This note is not a calendar event");
	}

	showCalendarExportModal(): void {
		if (this.calendarBundles.length === 0) {
			new Notice("No planning systems available to export");
			return;
		}

		void openCalendarSelectModal(this.app, this.calendarBundles).then((options) => {
			if (options) void exportCalendarAsICS(this.app, options);
		});
	}

	async showCalendarImportModal(): Promise<void> {
		if (this.calendarBundles.length === 0) {
			new Notice("No planning systems available to import to");
			return;
		}

		const selection = await openICSImportModal(this.app, this.calendarBundles);
		if (!selection) return;

		const { bundle, events, timezone } = selection;
		const progressHandle = showICSImportProgressModal(this.app, events.length);

		try {
			const result = await importEventsToCalendar(this.app, bundle, events, timezone, (current, _total, title) =>
				progressHandle.updateProgress(current, title)
			);

			progressHandle.showComplete(result.successCount, result.errorCount, result.skippedCount);
		} catch (error) {
			progressHandle.showError(describeError(error, "Import failed"));
		}
	}

	async syncSingleAccount(account: CalDAVAccount): Promise<void> {
		const bundle = this.getBundleById(account.calendarId);
		if (!bundle) {
			new Notice("Planning system not found for this account");
			return;
		}

		await bundle.syncAccount(account.id);
	}

	async syncSingleICSSubscription(subscription: ICSSubscription): Promise<void> {
		const bundle = this.getBundleById(subscription.calendarId);
		if (!bundle) {
			new Notice("Planning system not found for this subscription");
			return;
		}

		await bundle.syncICSSubscription(subscription.id);
	}

	private async checkForUpdates(): Promise<void> {
		const currentVersion = this.manifest.version;
		const lastSeenVersion = this.settingsStore.currentSettings.version;

		if (lastSeenVersion !== currentVersion) {
			const config = buildWhatsNewConfig(CHANGELOG_CONTENT, "whats_new", this.licenseManager.isPro);
			showWhatsNewReactModal(this.app, this, config, lastSeenVersion, currentVersion);
			await this.settingsStore.updateSettings((settings) => ({
				...settings,
				version: currentVersion,
			}));
		}
	}

	private async showFirstLaunchOnboarding(): Promise<void> {
		const primaryCalendar = this.settingsStore.currentSettings.calendars[0];
		const scannedSuggestionsPromise = scanVaultForDirectorySuggestions(this.app, primaryCalendar);

		const result = await openFirstLaunchModal({
			app: this.app,
			loadSuggestions: () => scannedSuggestionsPromise,
			initialProps: {
				startDateProp: primaryCalendar.startDateProp,
				endDateProp: primaryCalendar.endDateProp,
				startDayProp: primaryCalendar.startDayProp,
				endDayProp: primaryCalendar.endDayProp,
			},
			settingsStore: this.settingsStore,
		});

		const currentVersion = this.manifest.version;
		const directory = normalizeDirectory(result?.directory ?? "");

		if (directory) {
			await ensureDirectory(this.app, directory);
		}

		await this.settingsStore.updateSettings((settings) => ({
			...settings,
			version: currentVersion,
			calendars: settings.calendars.map((calendar, index) =>
				index === 0
					? {
							...calendar,
							directory,
							startDateProp: result?.startDateProp ?? primaryCalendar.startDateProp,
							endDateProp: result?.endDateProp ?? primaryCalendar.endDateProp,
							startDayProp: result?.startDayProp ?? primaryCalendar.startDayProp,
							endDayProp: result?.endDayProp ?? primaryCalendar.endDayProp,
						}
					: calendar
			),
		}));

		await this.promptForDeviceRole();
		if (result?.importedSettings) {
			await this.refreshCalendarBundles();
		} else {
			await this.ensureCalendarBundlesReady();
		}

		const bundle = this.calendarBundles.at(0);
		if (bundle) {
			await bundle.activateCalendarView();
		}
	}

	private async promptForDeviceRole(): Promise<void> {
		if (this.deviceRoleStore.hasSelectedRole) return;
		const role = await openDeviceRoleModal(this.app);
		if (role) this.deviceRoleStore.select(role);
	}

	// Onboarding tour disabled for now — kept here but not invoked anywhere.
	// private maybeStartOnboardingTour(): void {
	// 	if (this.settingsStore.currentSettings.tutorialCompleted) return;
	// 	startPrismaTour(this);
	// }
}
