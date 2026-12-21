import { PluginApiGateway, type ActionDefMap } from "@real1ty/obsidian-plugins";

import type CustomCalendarPlugin from "../../main";
import { PRO_FEATURES } from "../license";
import { getProGateUrls } from "../pro-feature-previews";
import { buildActions, GLOBAL_KEY } from "./action-definitions";

export class PrismaCalendarApiManager {
	private readonly gateway: PluginApiGateway<ActionDefMap>;
	readonly plugin: CustomCalendarPlugin;

	constructor(plugin: CustomCalendarPlugin) {
		this.plugin = plugin;
		this.gateway = new PluginApiGateway({
			plugin: this.plugin,
			globalKey: GLOBAL_KEY,
			protocolKey: "prisma-calendar",
			actions: buildActions(this.plugin),
			onLockedAction: () => {
				plugin.licenseManager.requirePro(PRO_FEATURES.PROGRAMMATIC_API, getProGateUrls("PROGRAMMATIC_API"));
			},
		});
	}

	// ─── API Registration ─────────────────────────────────────────

	exposeFree(): void {
		(window as unknown as Record<string, unknown>)[GLOBAL_KEY] = {
			isPro: () => this.plugin.isProEnabled,
		};
		this.gateway.registerProtocol();
	}

	expose(): void {
		if (!this.plugin.isProEnabled) {
			return;
		}
		this.gateway.expose();
	}

	unexpose(): void {
		this.gateway.unexpose();
		this.exposeFree();
	}

	destroy(): void {
		this.gateway.unexpose();
	}

	buildUrl(call: string, params?: Record<string, string | number | boolean>): string {
		return this.gateway.buildUrl(call, params);
	}
}
