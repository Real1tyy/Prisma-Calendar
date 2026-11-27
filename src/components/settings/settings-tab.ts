import { renderReactInline } from "@real1ty/obsidian-plugins-react";
import { PluginSettingTab, type App } from "obsidian";
import { createElement } from "react";

import { CSS_PREFIX } from "../../constants";
import { PRISMA_LOGO_ICON } from "../../core/brand-icon";
import type CustomCalendarPlugin from "../../main";
import { SettingsRoot } from "../../react/settings/settings-root";
import { markPrismaSurface } from "../../utils/prisma-surface";

export class CustomCalendarSettingsTab extends PluginSettingTab {
	plugin: CustomCalendarPlugin;
	private unmount: (() => void) | null = null;

	constructor(app: App, plugin: CustomCalendarPlugin) {
		super(app, plugin);
		this.plugin = plugin;
		this.icon = PRISMA_LOGO_ICON;
		markPrismaSurface(this.containerEl);

		this.plugin.licenseManager.status$.subscribe(() => {
			if (this.containerEl.isShown()) {
				this.remount();
			}
		});
	}

	override display(): void {
		this.remount();
	}

	override hide(): void {
		this.unmount?.();
		this.unmount = null;
	}

	private remount(): void {
		this.unmount?.();
		this.containerEl.empty();
		this.unmount = renderReactInline(this.containerEl, createElement(SettingsRoot, { plugin: this.plugin }), this.app, {
			cssPrefix: CSS_PREFIX,
			testIdPrefix: CSS_PREFIX,
		});
	}
}
