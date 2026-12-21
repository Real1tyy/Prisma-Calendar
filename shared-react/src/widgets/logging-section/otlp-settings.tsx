import {
	LOGGING_OTLP_FIELDS,
	LoggingSettingsSchema,
	validateOtlpEndpoint,
	type OtlpDeviceSnapshot,
	type OtlpDeviceStore,
	type OtlpSink,
	type OtlpSinkStatus,
	type OtlpTestResult,
} from "@real1ty/obsidian-plugins";
import { memo, useCallback, useState, useSyncExternalStore } from "react";

import { useSchemaField, type SettingsStorelike } from "../../hooks/settings/use-schema-field";
import { useScopedStyles } from "../../hooks/styles/use-styles";
import { Button } from "../../primitives/atoms/button";
import { TextInput, Toggle } from "../../primitives/controls";
import { CollapsibleSection } from "../../primitives/layout/collapsible-section";
import { SettingItem } from "../../primitives/layout/setting-item";
import { SchemaSection } from "../../settings/schema-section";
import { testIdAttr } from "../../utils/test-id";
import { PrivacyDisclaimer } from "../privacy-disclaimer/privacy-disclaimer";
import { buildLoggingSectionStyles } from "./logging-section.styles";

export interface LoggingOtlpConfig {
	/** Device-local activation + device name (`LocalKV`, never in `data.json`). */
	deviceStore: OtlpDeviceStore;
	/** Live `OtlpSink` for queue/dropped counters; omit in isolated UI previews. */
	sink?: OtlpSink | null | undefined;
	/** Tests the configured endpoint/headers/secret without touching the queue. */
	onTestConnection: () => Promise<OtlpTestResult>;
	/** Privacy page URL (already UTM-tracked). */
	privacyUrl: string;
}

interface OtlpSettingsSectionProps {
	store: SettingsStorelike;
	pathPrefix: string;
	otlp: LoggingOtlpConfig;
	testIdPrefix?: string | undefined;
}

const EMPTY_SINK_STATUS: OtlpSinkStatus = {
	enabled: false,
	validEndpoint: false,
	endpointError: null,
	queuedLogs: 0,
	queuedSpans: 0,
	droppedCount: 0,
	sentCount: 0,
	lastError: null,
	lastSuccessAt: null,
};

function subscribeNoop(): () => void {
	return () => {};
}

function getEmptySinkStatus(): OtlpSinkStatus {
	return EMPTY_SINK_STATUS;
}

/**
 * Settings → Logging → Send to OpenTelemetry.
 *
 * Splits vault-synced collector settings (`data.json`) from per-device
 * activation and device identity (`OtlpDeviceStore`), while keeping secret
 * credentials in Obsidian's `SecretStorage`.
 */
export const OtlpSettingsSection = memo(function OtlpSettingsSection({
	store,
	pathPrefix,
	otlp,
	testIdPrefix,
}: OtlpSettingsSectionProps) {
	const { cls, tid: styleTid } = useScopedStyles("logging-section", buildLoggingSectionStyles);
	const tid = (suffix: string): string | undefined =>
		testIdPrefix !== undefined ? `${testIdPrefix}${suffix}` : undefined;

	const device: OtlpDeviceSnapshot = useSyncExternalStore(otlp.deviceStore.subscribe, otlp.deviceStore.getSnapshot);
	const sinkStatus: OtlpSinkStatus = useSyncExternalStore(
		otlp.sink ? otlp.sink.subscribe : subscribeNoop,
		otlp.sink ? otlp.sink.getStatus : getEmptySinkStatus
	);

	const endpointField = useSchemaField<string>(store, `${pathPrefix}.otlpEndpoint`);
	const fullDetailField = useSchemaField<boolean>(store, `${pathPrefix}.otlpFullDetail`);

	const [testing, setTesting] = useState(false);
	const [testResult, setTestResult] = useState<OtlpTestResult | null>(null);

	const endpointValidation = endpointField.value.trim().length > 0 ? validateOtlpEndpoint(endpointField.value) : null;

	const handleToggleEnabled = useCallback(
		(next: boolean) => {
			otlp.deviceStore.setEnabled(next);
		},
		[otlp.deviceStore]
	);

	const handleDeviceNameChange = useCallback(
		(next: string) => {
			otlp.deviceStore.setDeviceName(next);
		},
		[otlp.deviceStore]
	);

	const handleTestConnection = useCallback(async () => {
		setTesting(true);
		setTestResult(null);
		try {
			const result = await otlp.onTestConnection();
			setTestResult(result);
		} finally {
			setTesting(false);
		}
	}, [otlp]);

	const queuedTotal = sinkStatus.queuedLogs + sinkStatus.queuedSpans;
	const showSinkStats = device.enabled || queuedTotal > 0 || sinkStatus.droppedCount > 0;

	return (
		<CollapsibleSection
			label="Send to OpenTelemetry (for technical users)"
			defaultCollapsed
			storageKey={`${testIdPrefix ?? pathPrefix}otlp`}
			testIdSlug="otlp"
		>
			<SettingItem
				name="Enable on this device"
				description="Off by default and stored only on this device, so syncing your vault never enables export elsewhere. Sends logs and traces only to the endpoint you configure."
				testId={tid("field-otlp-enabled")}
			>
				<Toggle value={device.enabled} onChange={handleToggleEnabled} testId={tid("control-otlp-enabled")} />
			</SettingItem>
			<SettingItem
				name="Device name"
				description={`Label attached as device.name (device id: ${device.deviceId}). Stored only on this device, never in your vault.`}
				testId={tid("field-otlp-device-name")}
			>
				<TextInput
					value={device.deviceName}
					placeholder={device.resolvedDeviceName}
					onChange={handleDeviceNameChange}
					testId={tid("control-otlp-device-name")}
				/>
			</SettingItem>
			<SchemaSection
				store={store}
				shape={LoggingSettingsSchema.shape}
				fields={LOGGING_OTLP_FIELDS}
				pathPrefix={pathPrefix}
				{...(testIdPrefix !== undefined ? { testIdPrefix } : {})}
			/>
			{endpointValidation !== null && !endpointValidation.valid && (
				<p
					className={`${cls("otlp-notice")} ${cls("otlp-notice-error")}`}
					role="alert"
					{...testIdAttr(tid("otlp-endpoint-error") ?? styleTid("otlp-endpoint-error"))}
				>
					{endpointValidation.reason}
				</p>
			)}
			<SettingItem
				name="Test connection"
				description="Send one test record right now to verify your endpoint, headers, and SecretStorage key."
				testId={tid("field-otlp-test")}
			>
				<Button disabled={testing} onClick={() => void handleTestConnection()} testId={tid("otlp-test-btn")}>
					{testing ? "Testing…" : "Test connection"}
				</Button>
			</SettingItem>
			{testResult !== null && (
				<p
					className={`${cls("otlp-notice")} ${testResult.ok ? cls("otlp-notice-ok") : cls("otlp-notice-error")}`}
					role="status"
					{...testIdAttr(tid("otlp-test-result") ?? styleTid("otlp-test-result"))}
				>
					{testResult.message}
				</p>
			)}
			{showSinkStats && (
				<p className={cls("otlp-status")} {...testIdAttr(tid("otlp-status") ?? styleTid("otlp-status"))}>
					{`Queued: ${queuedTotal} · Sent: ${sinkStatus.sentCount} · Dropped: ${sinkStatus.droppedCount}`}
					{sinkStatus.lastError !== null ? ` · Last error: ${sinkStatus.lastError}` : ""}
				</p>
			)}
			<PrivacyDisclaimer
				docsUrl={otlp.privacyUrl}
				mode="continuous"
				variant="inline"
				fullDetail={fullDetailField.value}
				onFullDetailChange={fullDetailField.onChange}
				{...(tid("otlp-privacy") !== undefined ? { testId: tid("otlp-privacy") } : {})}
			/>
		</CollapsibleSection>
	);
});
