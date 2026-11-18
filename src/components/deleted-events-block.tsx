import { renderReactInline } from "@real1ty/obsidian-plugins-react";
import { MarkdownRenderChild, Notice } from "obsidian";

import { CSS_PREFIX } from "../constants";
import type { CalendarBundle } from "../core/calendar-bundle";
import { buildDeletedEventRows, parseDeletedEventsSource } from "../core/integrations/deleted-events-view-model";
import type CustomCalendarPlugin from "../main";
import { DeletedEventsBlock } from "../react/views/deleted-events-block";
import type { IntegrationDeletionTombstone } from "../types/integrations";

export class DeletedEventsBlockRenderer extends MarkdownRenderChild {
	private unmount: (() => void) | null = null;

	constructor(
		containerEl: HTMLElement,
		private readonly source: string,
		private readonly sourcePath: string,
		private readonly plugin: CustomCalendarPlugin
	) {
		super(containerEl);
	}

	override onload(): void {
		const { caldav, icsSubscriptions } = this.plugin.settingsStore.currentSettings;
		const rows = buildDeletedEventRows(parseDeletedEventsSource(this.source), {
			caldavAccounts: caldav.accounts,
			icsSubscriptions: icsSubscriptions.subscriptions,
		});
		this.unmount = renderReactInline(
			this.containerEl,
			<DeletedEventsBlock rows={rows} onRestore={(t) => void this.restore(t)} />,
			this.plugin.app,
			{ cssPrefix: CSS_PREFIX }
		);
	}

	override onunload(): void {
		this.unmount?.();
		this.unmount = null;
	}

	private async restore(tombstone: IntegrationDeletionTombstone): Promise<void> {
		const bundle = this.findBundle();
		if (!bundle) {
			new Notice("No calendar found for this file");
			return;
		}
		try {
			await bundle.integrationDeletionStore.remove(tombstone);
			new Notice("Deletion record removed — the event returns on the next sync");
		} catch (error) {
			new Notice(`Could not restore: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	// Several calendars sharing a planning folder bind the same Prisma.md; any of them can remove the record.
	private findBundle(): CalendarBundle | null {
		const bundles = this.plugin.calendarBundles;
		return bundles.find((b) => b.integrationDeletionStore.getFilePath() === this.sourcePath) ?? bundles.at(0) ?? null;
	}
}
