import { buildUtmUrl, openPluginUpdatePage } from "@real1ty/obsidian-plugins";
import {
	Button,
	DoctorSection,
	Dropdown,
	GeneralSection,
	OutboundLink,
	SettingHeading,
	SettingItem,
	showUnreleasedChangelogModal,
	useReleaseCheck,
	useSchemaField,
	useSettingsFields,
} from "@real1ty/obsidian-plugins-react";
import { memo, useCallback, useMemo, useState } from "react";

import { cls, docsUrl, PRISMA_CALENDAR_PLUGIN_ID, settingsDocUrl, tid } from "../../constants";
import { LICENSE_SECRET_ID } from "../../core/api/license-activation";
import { createPrismaHealthChecks } from "../../core/diagnostics";
import { ACCOUNT_URL, FREE_MAX_EVENT_PRESETS } from "../../core/license";
import type { CalendarSettingsStore } from "../../core/settings-store";
import { buildWhatsNewConfig, openPrismaChangelog } from "../../core/whats-new-config";
import type CustomCalendarPlugin from "../../main";
import { CustomCalendarSettingsSchema, SingleCalendarConfigSchema } from "../../types/settings";
import { PRISMA_NON_TRANSFERABLE_SETTINGS, PRISMA_SETTINGS_TRANSFER_FILENAME } from "../../utils/settings-transfer";
import { openDeviceRoleModal, openPrismaDoctor } from "../modals";
import { HelpBox } from "./_help-box";
import { PRISMA_SETTINGS_TEST_ID_PREFIX, PrismaSection } from "./_section";
import { PRISMA_HELP_CENTER } from "./help-content";
import { ProUpgradeBanner } from "./pro-upgrade-banner";

const SHAPE = SingleCalendarConfigSchema.shape;
const MAIN_SHAPE = CustomCalendarSettingsSchema.shape;

const GITHUB_ISSUES_URL = "https://github.com/Real1tyy/Prisma-Calendar/issues/new/choose";
const FEEDBACK_URL = "https://matejvavroproductivity.com/feedback";
const PRODUCT_PAGE_URL = "https://matejvavroproductivity.com/tools/prisma-calendar/";
const PRO_PITCH =
	"unlocks external synchronization, advanced visualizations, Bases integration for embedding views directly inside notes, and other power-user capabilities built for serious planning inside Obsidian.";

const PLANNING_FIELDS = ["directory", "templatePath", "indexSubdirectories"];
const INTERFACE_FIELDS = [
	"locale",
	"showRibbonIcon",
	"showFileMenuActions",
	"showOperationNoticeActions",
	"autoAssignZettelId",
];
const EVENT_DEFAULTS_FIELDS = [
	"defaultDurationMinutes",
	"showDurationField",
	"titleAutocomplete",
	"markPastInstancesAsDone",
];

interface GeneralSettingsProps {
	settingsStore: CalendarSettingsStore;
	plugin: CustomCalendarPlugin;
}

export const GeneralSettingsReact = memo(function GeneralSettingsReact({
	settingsStore,
	plugin,
}: GeneralSettingsProps) {
	const [licenseKeySecretName, setLicenseKeySecretName] = useSchemaField(plugin.settingsStore, "licenseKeySecretName");
	const [checkForReleaseUpdates] = useSchemaField(plugin.settingsStore, "checkForReleaseUpdates");
	const releaseNotice = useReleaseCheck(plugin.releaseCheckService);
	const updateVersion = checkForReleaseUpdates ? (releaseNotice?.version ?? null) : null;
	const pluginPage = useMemo(
		() => ({ onOpen: () => openPluginUpdatePage(PRISMA_CALENDAR_PLUGIN_ID), updateVersion }),
		[updateVersion]
	);

	const onSecretChange = useCallback(
		(value: string) => {
			setLicenseKeySecretName(value);
			return Promise.resolve();
		},
		[setLicenseKeySecretName]
	);

	const handleOpenDoctor = useCallback(() => openPrismaDoctor(plugin), [plugin]);
	// Re-run per report rather than captured here: the settings tab can sit open
	// for a long time, and a stale verdict attached to a bug report is worse than
	// none.
	const runHealthChecks = useCallback(() => createPrismaHealthChecks(plugin).run(), [plugin]);
	const extraSections = useMemo(
		() => [
			{
				id: "doctor",
				node: <DoctorSection onOpen={handleOpenDoctor} testIdPrefix={PRISMA_SETTINGS_TEST_ID_PREFIX} />,
			},
		],
		[handleOpenDoctor]
	);

	const handleViewChangelog = useCallback(() => openPrismaChangelog(plugin, "settings"), [plugin]);

	const handleViewUnreleased = useCallback(() => {
		showUnreleasedChangelogModal(
			plugin.app,
			buildWhatsNewConfig(plugin.changelogContent, "settings_unreleased", plugin.licenseManager.isPro)
		);
	}, [plugin]);

	const calendarSection = (heading: string, fields: string[]) => (
		<PrismaSection store={settingsStore} shape={SHAPE} heading={heading} fields={fields} />
	);
	const mainSection = (heading: string, fields: string[]) => (
		<PrismaSection store={plugin.settingsStore} shape={MAIN_SHAPE} heading={heading} fields={fields} />
	);

	const otlp = useMemo(() => {
		const logging = plugin.logging as Partial<typeof plugin.logging>;
		const deviceStore = logging.otlpDeviceStore;
		const controller = logging.controller;
		return deviceStore && controller
			? {
					deviceStore,
					sink: controller.otlpSink,
					onTestConnection: () => controller.testOtlpConnection(),
				}
			: undefined;
	}, [plugin]);

	return (
		<GeneralSection
			slug="prisma-calendar"
			pluginDisplayName="Prisma"
			pluginVersion={plugin.manifest.version}
			testIdPrefix={PRISMA_SETTINGS_TEST_ID_PREFIX}
			license={{
				enabled: true,
				licenseManager: plugin.licenseManager,
				currentSecretName: licenseKeySecretName,
				licenseSecretId: LICENSE_SECRET_ID,
				onSecretChange,
				activationGuideUrl: settingsDocUrl("/configuration/license", "license_guide"),
				accountUrls: {
					subscription: buildUtmUrl(ACCOUNT_URL, "prisma-calendar", "plugin", "settings", "manage_subscription"),
					billing: buildUtmUrl(ACCOUNT_URL, "prisma-calendar", "plugin", "settings", "manage_billing"),
					devices: buildUtmUrl(ACCOUNT_URL, "prisma-calendar", "plugin", "settings", "manage_devices"),
				},
			}}
			help={{
				documentationUrl: docsUrl(""),
				faqUrl: docsUrl("/faq"),
				troubleshootingUrl: docsUrl("/troubleshooting"),
				githubIssuesUrl: GITHUB_ISSUES_URL,
				feedbackUrl: FEEDBACK_URL,
				helpCenter: PRISMA_HELP_CENTER,
				pro: {
					productName: "Prisma Pro",
					productPageUrl: PRODUCT_PAGE_URL,
					pitch: PRO_PITCH,
				},
			}}
			changelog={{ onView: handleViewChangelog, onViewUnreleased: handleViewUnreleased, pluginPage }}
			logging={{
				store: plugin.settingsStore,
				service: plugin.logging.service,
				otlp,
				children: <ViewLogsRow plugin={plugin} />,
			}}
			privacyUrl={docsUrl("/privacy")}
			runHealthChecks={runHealthChecks}
			extraSections={extraSections}
			settingsTransfer={{
				store: plugin.settingsStore,
				defaults: plugin.settingsStore.getDefaults(),
				nonTransferableKeys: PRISMA_NON_TRANSFERABLE_SETTINGS,
				filename: PRISMA_SETTINGS_TRANSFER_FILENAME,
				modalClass: cls("settings-transfer-modal"),
			}}
		>
			<ReadOnlyField plugin={plugin} />
			{calendarSection("Planning system", PLANNING_FIELDS)}
			<MultiDeviceHelp />
			{calendarSection("Interface", INTERFACE_FIELDS)}
			{mainSection("Updates", ["checkForReleaseUpdates", "releaseUpdateNotice"])}
			{calendarSection("Event defaults", EVENT_DEFAULTS_FIELDS)}
			{calendarSection("Time tracker", ["stopwatchColor", "stopwatchBreakColor"])}
			{mainSection("Time tracker sessions", ["syncTimeTracker"])}
			{calendarSection("Statistics", ["showDecimalHours", "defaultAggregationMode"])}
			<EventPresetsSection settingsStore={settingsStore} plugin={plugin} />
		</GeneralSection>
	);
});

/**
 * The Logging section's way into the Logs view. Sits directly under the level
 * and file-logging fields the user just changed, so "turn on Debug and look"
 * is one screen rather than a hunt through the command palette.
 */
const ViewLogsRow = memo(function ViewLogsRow({ plugin }: { plugin: CustomCalendarPlugin }) {
	const openLogs = useCallback(() => void plugin.logsView.activate(), [plugin]);

	return (
		<SettingItem
			name="View logs"
			description="Browse, filter and export what the plugin recorded this session — and earlier sessions when log files are on."
			testId={tid("settings-field-view-logs")}
		>
			<Button testId={tid("settings-view-logs")} onClick={openLogs}>
				Open logs
			</Button>
		</SettingItem>
	);
});

const ReadOnlyField = memo(function ReadOnlyField({ plugin }: { plugin: CustomCalendarPlugin }) {
	const [readOnly, setReadOnly] = useState(plugin.deviceRoleStore.data.readOnly);
	const [hasSelectedRole, setHasSelectedRole] = useState(plugin.deviceRoleStore.hasSelectedRole);
	const chooseRole = useCallback(async () => {
		const role = await openDeviceRoleModal(plugin.app);
		if (!role) return;

		plugin.deviceRoleStore.select(role);
		setReadOnly(role === "reader");
		setHasSelectedRole(true);
	}, [plugin]);
	const currentRole = hasSelectedRole ? (readOnly ? "Reader" : "Writer") : "Not configured (safe Reader)";

	return (
		<>
			{!hasSelectedRole && (
				<div
					role="alert"
					className={cls("device-role-warning-banner")}
					data-testid={tid("settings-device-role-warning")}
				>
					<span aria-hidden="true" className={cls("normalization-conflict-icon")}>
						⚠
					</span>
					<div className={cls("normalization-conflict-content")}>
						<div className={cls("normalization-conflict-title")}>Choose this device's role</div>
						<div className={cls("normalization-conflict-body")}>
							Prisma is using safe Reader mode until you explicitly choose.
						</div>
						<Button
							testId={tid("settings-configure-device-role-warning")}
							className={cls("device-role-warning-action")}
							onClick={() => void chooseRole()}
						>
							Choose device role
						</Button>
					</div>
				</div>
			)}
			<SettingItem
				name="Device role"
				description="Choose Writer for a single device or your primary device—the one you use most—or on every device when this vault is not open simultaneously. Reader devices perform none of Prisma's automatic writes: no recurring instances, marking done, Sort Date or Calendar Title normalisation, ZettelID assignment, CalDAV/ICS sync, series propagation, time-tracker saves or reminder flags. Manual actions still work. If concurrent use produces conflicts, make the other devices Readers. This choice stays in this browser's local storage and never syncs with the vault."
				testId={tid("settings-field-read-only")}
			>
				<div className={cls("device-role-setting-control")}>
					<span>{currentRole}</span>
					<Button testId={tid("settings-configure-device-role")} onClick={() => void chooseRole()}>
						Configure device role
					</Button>
				</div>
			</SettingItem>
		</>
	);
});

const MULTI_DEVICE_DOC_HREF = settingsDocUrl("/features/advanced/multi-device-sync", "general_multi_device");

/**
 * Standing explanation for a vault open on several devices. Lists only what
 * still depends on the device or on timing — never what already converges — so
 * it shrinks as the planned changes land.
 */
const MultiDeviceHelp = memo(function MultiDeviceHelp() {
	return (
		<HelpBox label="Using several devices" slug="multi-device">
			<p>
				Current automatic writes, including recurring-event and integration IDs, are designed to converge. Use Writer if
				you have one device, or on every device when you do not open this vault simultaneously. Concurrent use can still
				conflict when settings, versions, or templates differ. Use these safeguards if that happens:
			</p>
			<ul>
				<li>
					<strong>Sync the plugin settings</strong> (<code>data.json</code>) along with your notes. Devices with
					different property names, property order or done values produce different files.
				</li>
				<li>
					<strong>If conflicts appear, nominate one Writer</strong> — usually the device where you create most things —
					and use Reader mode on other devices that may be open at the same time.
				</li>
			</ul>
			<p>
				The risk is substantially reduced when the vault is not open on several devices at once. Still device-dependent:
			</p>
			<ul>
				<li>
					<strong>Auto-assigned ZettelIDs</strong> take the device's clock; two devices that index the same new note
					before the other's rename has synced give it two names.
				</li>
				<li>
					<strong>Reminders</strong> fire on every device that has the vault open; the <strong>time tracker</strong>{" "}
					runs on the device where you started it, and another device may mark the tracked event done once its saved end
					time passes.
				</li>
			</ul>
			<OutboundLink href={MULTI_DEVICE_DOC_HREF} className={cls("settings-docs-link")}>
				Multiple devices and sync — documentation
			</OutboundLink>
		</HelpBox>
	);
});

const PRESET_EXAMPLES: Array<{ name: string; description: string }> = [
	{ name: "30 min meeting", description: "Duration: 30 minutes" },
	{ name: "1 hour focus block", description: "Duration: 60 minutes, Category: Focus" },
	{ name: "Daily standup", description: "Duration: 15 min, Recurring: daily" },
	{ name: "All-day event", description: "All-day: enabled" },
];

interface EventPresetsSectionProps {
	settingsStore: CalendarSettingsStore;
	plugin: CustomCalendarPlugin;
}

const EventPresetsSection = memo(function EventPresetsSection({ settingsStore, plugin }: EventPresetsSectionProps) {
	const [{ eventPresets: presets, defaultPresetId }, updatePresetFields] = useSettingsFields(settingsStore, [
		"eventPresets",
		"defaultPresetId",
	]);
	const showBanner = !plugin.isProEnabled && presets.length >= FREE_MAX_EVENT_PRESETS;

	const handleDelete = useCallback(
		(presetId: string) => {
			void updatePresetFields((prev) => ({
				eventPresets: prev.eventPresets.filter((p) => p.id !== presetId),
				defaultPresetId: prev.defaultPresetId === presetId ? undefined : prev.defaultPresetId,
			}));
		},
		[updatePresetFields]
	);

	const handleDefaultChange = useCallback(
		(v: string) => {
			void updatePresetFields({ defaultPresetId: v || undefined });
		},
		[updatePresetFields]
	);

	const presetOptions: Record<string, string> = { "": "None" };
	for (const preset of presets) {
		presetOptions[preset.id] = preset.name;
	}

	return (
		<>
			<SettingHeading name="Event presets" />
			<div className="setting-item-description">
				<p>
					Create presets with pre-configured event settings (duration, category, recurring pattern, etc.) for quick
					event creation. Select a preset from the dropdown when creating an event to auto-fill the form.
				</p>
				<div className={cls("settings-info-box")}>
					<strong>Example presets:</strong>
					<ul>
						{PRESET_EXAMPLES.map((ex) => (
							<li key={ex.name} className={cls("color-example-item")}>
								<strong>{ex.name}</strong>
								<span>{` — ${ex.description}`}</span>
							</li>
						))}
					</ul>
				</div>
				<p className={cls("settings-muted")}>
					Create and edit presets from the event modal. Here you can select a default preset and delete existing ones.
				</p>
			</div>
			<SettingItem
				name="Default preset"
				description="Preset to auto-fill when opening the create event modal"
				testId={tid("settings-field-default-preset-id")}
			>
				<Dropdown
					value={defaultPresetId ?? ""}
					options={presetOptions}
					onChange={handleDefaultChange}
					testId={tid("settings-control-default-preset-id")}
				/>
			</SettingItem>
			{showBanner && (
				<ProUpgradeBanner
					featureName="Unlimited Event Presets"
					description={`Free plan supports up to ${FREE_MAX_EVENT_PRESETS} event presets. Start your 30-day free trial for unlimited presets.`}
				/>
			)}
			{presets.length === 0 ? (
				<div className={cls("event-preset-empty")}>No event presets defined. Create presets from the event modal.</div>
			) : (
				presets.map((preset) => (
					<div key={preset.id} className={cls("event-preset-item")}>
						<div className={cls("event-preset-name")}>{preset.name}</div>
						<div className={cls("event-preset-details")}>
							{preset.allDay !== undefined && (
								<span className={cls("event-preset-tag")}>{preset.allDay ? "All-day" : "Timed"}</span>
							)}
							{preset.categories && <span className={cls("event-preset-tag")}>{preset.categories}</span>}
							{preset.rruleType && <span className={cls("event-preset-tag")}>{preset.rruleType}</span>}
							{preset.futureInstancesCount && (
								<span className={cls("event-preset-tag")}>{`${preset.futureInstancesCount} instances`}</span>
							)}
							{Object.keys(preset.customProperties ?? {}).length > 0 && (
								<span
									className={cls("event-preset-tag")}
								>{`${Object.keys(preset.customProperties ?? {}).length} props`}</span>
							)}
						</div>
						<div className={cls("event-preset-controls")}>
							<button
								type="button"
								className={cls("event-preset-btn", "event-preset-btn-delete")}
								onClick={() => handleDelete(preset.id)}
							>
								Delete
							</button>
						</div>
					</div>
				))
			)}
		</>
	);
});
