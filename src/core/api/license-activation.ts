import { activateLicenseKey } from "@real1ty/obsidian-plugins";

import type CustomCalendarPlugin from "../../main";

export const LICENSE_SECRET_ID = "prisma-calendar-license";

export async function activateLicense(plugin: CustomCalendarPlugin, key: string): Promise<void> {
	await activateLicenseKey(plugin.app, plugin.licenseManager, key, {
		secretId: LICENSE_SECRET_ID,
		saveSecretName: async (secretName) => {
			await plugin.settingsStore.updateSettings((s) => ({ ...s, licenseKeySecretName: secretName }));
		},
	});
}
