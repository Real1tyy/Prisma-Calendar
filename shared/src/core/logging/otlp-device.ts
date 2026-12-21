import { z } from "zod";

import { getDeviceName } from "../../utils/platform";
import type { KVBackend } from "../storage/kv-backend";
import { LocalKV } from "../storage/local-kv";
import { resolveDeviceLogId } from "./device-id";

const OTLP_DEVICE_SCOPE = "otlp-device";

const OtlpDeviceConfigSchema = z.object({
	enabled: z.boolean().catch(false),
	deviceName: z.string().catch(""),
});

type OtlpDeviceConfig = z.infer<typeof OtlpDeviceConfigSchema>;

export interface OtlpDeviceSnapshot {
	readonly enabled: boolean;
	readonly deviceName: string;
	readonly resolvedDeviceName: string;
	readonly deviceId: string;
}

export interface OtlpDeviceStoreOptions {
	/** Convention: `"<plugin-id>:logging"`. */
	namespace: string;
	backend?: KVBackend;
	/** Injected under test; production draws from `crypto.randomUUID`. */
	mintDeviceId?: () => string;
	/** Injected under test; defaults to Obsidian's platform label. */
	defaultDeviceName?: () => string;
}

/**
 * Per-device OTLP activation and device name, backed by `LocalKV` (`localStorage`)
 * rather than `data.json` so syncing a vault never copies another machine's
 * device name or turns background export on across devices by surprise.
 */
export class OtlpDeviceStore {
	readonly deviceId: string;
	private readonly kv: LocalKV<OtlpDeviceConfig>;
	private readonly defaultDeviceName: () => string;
	private readonly listeners = new Set<() => void>();
	private snapshot: OtlpDeviceSnapshot;

	constructor(options: OtlpDeviceStoreOptions) {
		this.defaultDeviceName = options.defaultDeviceName ?? getDeviceName;
		this.deviceId = resolveDeviceLogId({
			namespace: options.namespace,
			...(options.backend ? { backend: options.backend } : {}),
			...(options.mintDeviceId ? { mint: options.mintDeviceId } : {}),
		});
		this.kv = new LocalKV<OtlpDeviceConfig>({
			namespace: options.namespace,
			schema: OtlpDeviceConfigSchema,
			...(options.backend ? { backend: options.backend } : {}),
		});
		this.snapshot = this.computeSnapshot();
	}

	getSnapshot = (): OtlpDeviceSnapshot => {
		return this.snapshot;
	};

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	setEnabled(enabled: boolean): void {
		const current = this.readConfig();
		if (current.enabled === enabled) return;
		this.writeConfig({ ...current, enabled });
	}

	setDeviceName(deviceName: string): void {
		const current = this.readConfig();
		if (current.deviceName === deviceName) return;
		this.writeConfig({ ...current, deviceName });
	}

	private readConfig(): OtlpDeviceConfig {
		return this.kv.get(OTLP_DEVICE_SCOPE) ?? { enabled: false, deviceName: "" };
	}

	private writeConfig(next: OtlpDeviceConfig): void {
		this.kv.set(OTLP_DEVICE_SCOPE, next);
		this.snapshot = this.computeSnapshot();
		for (const listener of this.listeners) {
			listener();
		}
	}

	private computeSnapshot(): OtlpDeviceSnapshot {
		const stored = this.readConfig();
		return {
			enabled: stored.enabled,
			deviceName: stored.deviceName,
			resolvedDeviceName: stored.deviceName.trim() || this.defaultDeviceName(),
			deviceId: this.deviceId,
		};
	}
}
