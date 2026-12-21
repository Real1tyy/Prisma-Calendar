import { Notice, type App } from "obsidian";

import type { LicenseManager } from "./license-manager";

export interface ActivateLicenseKeyOptions {
	/** Obsidian secret the key is stored under. */
	secretId: string;
	/** Persists `secretId` as the plugin's licence-key secret name, so the manager reads it. */
	saveSecretName: (secretId: string) => Promise<void>;
}

/**
 * Stores a licence key, points the plugin at it and verifies it — the body of every plugin's
 * free `activate` action, which the purchase email's `obsidian://<plugin>?call=activate&key=…`
 * link calls. See [[decision-every-plugin-api-transport-is-pro-gated-only-pre-pro-actions-are-free]].
 */
export async function activateLicenseKey(
	app: App,
	licenseManager: LicenseManager,
	key: string,
	options: ActivateLicenseKeyOptions
): Promise<boolean> {
	app.secretStorage.setSecret(options.secretId, key);
	await options.saveSecretName(options.secretId);
	await licenseManager.refreshLicense();

	if (licenseManager.isPro) {
		new Notice(`${licenseManager.productName} Pro activated successfully!`);
		return true;
	}
	const status = licenseManager.status;
	new Notice(`${licenseManager.productName}: activation failed — ${status.errorMessage ?? status.state}`);
	return false;
}
