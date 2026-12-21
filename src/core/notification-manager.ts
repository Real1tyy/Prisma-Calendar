import { formatLocaleTimeHm, parseAsLocalDate, toSafeString } from "@real1ty/obsidian-plugins";
import type { App } from "obsidian";
import type { BehaviorSubject, Subscription } from "rxjs";

import { showNotificationModal } from "../components/modals";
import { MAX_PAST_NOTIFICATION_THRESHOLD, NOTIFICATION_CHECK_INTERVAL_MS } from "../constants";
import type { Frontmatter } from "../types";
import type { EventMetadata } from "../types/event-metadata";
import type { CalendarEventSource } from "../types/event-source";
import type { SingleCalendarConfig } from "../types/settings";
import { getEventName } from "../utils/events/naming";
import { allDayStartProp } from "../utils/frontmatter/predicates";
import { getFileByPathOrThrow, openFileInNewTab } from "../utils/obsidian";
import type { EventSourceEvent, EventSourceView } from "./event-source-view";

interface NotificationEntry {
	eventId: string;
	filePath: string;
	title: string;
	notifyAt: Date;
	startDate: Date;
	isAllDay: boolean;
	frontmatter: Frontmatter;
}

/**
 * Manages event notifications by:
 * - Listening to indexer events
 * - Calculating notification times based on settings and per-event overrides
 * - Maintaining sorted in-memory cache of pending notifications
 * - Periodically checking for notifications to trigger
 * - Marking events as already notified in frontmatter
 */
export class NotificationManager {
	private settings: SingleCalendarConfig;
	private settingsSubscription: Subscription | null = null;
	private sourceSubscription: Subscription | null = null;
	private checkInterval: number | null = null;

	// Sorted array of notification entries (sorted by notifyAt time)
	private notificationQueue: NotificationEntry[] = [];

	// Files already notified this session — guards against the indexer
	// emitting multiple events for one effective change (create+modify, plus
	// the manager's own `markAsNotified` rewrite). Cleared on snooze.
	private alreadyFired = new Set<string>();

	// ─── Lifecycle ────────────────────────────────────────────────

	constructor(
		private app: App,
		settingsStore: BehaviorSubject<SingleCalendarConfig>,
		private eventSource: CalendarEventSource,
		private sourceView: EventSourceView
	) {
		this.settings = settingsStore.value;

		this.settingsSubscription = settingsStore.subscribe((newSettings) => {
			this.settings = newSettings;
			// When settings change, rebuild the notification queue
			this.rebuildNotificationQueue();
		});
	}

	async start(): Promise<void> {
		// Request notification permission if notifications are enabled
		if (this.settings.enableNotifications) {
			await this.requestNotificationPermission();
		}

		this.sourceSubscription = this.sourceView.sources$.subscribe((event: EventSourceEvent) => {
			this.handleSourceEvent(event);
		});

		// Start periodic check (every minute)
		this.startPeriodicCheck();
	}

	private async requestNotificationPermission(): Promise<void> {
		if ("Notification" in window && Notification.permission === "default") {
			try {
				await Notification.requestPermission();
			} catch (error) {
				console.warn("[NotificationManager] Could not request notification permission:", error);
			}
		}
	}

	stop(): void {
		this.settingsSubscription?.unsubscribe();
		this.settingsSubscription = null;

		this.sourceSubscription?.unsubscribe();
		this.sourceSubscription = null;

		this.stopPeriodicCheck();
		this.notificationQueue = [];
		this.alreadyFired.clear();
	}

	// ─── Row Event Handling ───────────────────────────────────────

	/**
	 * A row leaving the tracked view drops its notification whether the note was
	 * deleted or merely lost its date — a reminder for an event that no longer
	 * has a start time has nothing left to fire against.
	 */
	private handleSourceEvent(event: EventSourceEvent): void {
		if (!this.settings.enableNotifications) {
			return;
		}

		if (event.type === "source-removed") {
			this.removeNotification(event.filePath);
			return;
		}

		const { source } = event;
		this.processEventSource(source.filePath, source.frontmatter, source.isAllDay, source.metadata);
	}

	private processEventSource(
		filePath: string,
		frontmatter: Frontmatter,
		isAllDay: boolean,
		metadata: EventMetadata
	): void {
		if (metadata.skip || metadata.alreadyNotified) {
			this.removeNotification(filePath);
			return;
		}

		const notificationTime = calculateNotificationTime(frontmatter, isAllDay, metadata, this.settings);
		if (!notificationTime) {
			this.removeNotification(filePath);
			return;
		}

		const title =
			getEventName(this.settings.titleProp, frontmatter, filePath, this.settings.calendarTitleProp) || filePath;
		const entry: NotificationEntry = {
			eventId: filePath,
			filePath,
			title,
			notifyAt: notificationTime.notifyAt,
			startDate: notificationTime.startDate,
			isAllDay,
			frontmatter,
		};

		const now = new Date();
		if (notificationTime.notifyAt <= now) {
			const timeSinceEvent = now.getTime() - notificationTime.startDate.getTime();
			const maxPastThreshold = isAllDay
				? MAX_PAST_NOTIFICATION_THRESHOLD.ALL_DAY_EVENTS_MS
				: MAX_PAST_NOTIFICATION_THRESHOLD.TIMED_EVENTS_MS;

			if (timeSinceEvent > maxPastThreshold) {
				return;
			}

			void this.triggerNotification(entry);
		} else {
			this.addOrUpdateNotification(entry);
		}
	}

	private addOrUpdateNotification(entry: NotificationEntry): void {
		// Remove existing notification for this file
		this.removeNotification(entry.filePath);

		// Only add if notification time is in the future
		if (entry.notifyAt <= new Date()) {
			return;
		}

		// Insert in sorted position
		const index = this.notificationQueue.findIndex((e) => e.notifyAt > entry.notifyAt);
		if (index === -1) {
			this.notificationQueue.push(entry);
		} else {
			this.notificationQueue.splice(index, 0, entry);
		}
	}

	private removeNotification(filePath: string): void {
		this.notificationQueue = this.notificationQueue.filter((e) => e.filePath !== filePath);
	}

	// ─── Notification Queue ───────────────────────────────────────

	private startPeriodicCheck(): void {
		this.stopPeriodicCheck();

		// Check immediately
		this.checkPendingNotifications();

		// Check every minute
		this.checkInterval = window.setInterval(() => {
			this.checkPendingNotifications();
		}, NOTIFICATION_CHECK_INTERVAL_MS);
	}

	private stopPeriodicCheck(): void {
		if (this.checkInterval !== null) {
			window.clearInterval(this.checkInterval);
			this.checkInterval = null;
		}
	}

	private checkPendingNotifications(): void {
		if (!this.settings.enableNotifications) {
			return;
		}

		const now = new Date();
		const toNotify: NotificationEntry[] = [];

		// Find all notifications that should be triggered
		for (const entry of this.notificationQueue) {
			if (entry.notifyAt <= now) {
				toNotify.push(entry);
			} else {
				// Since queue is sorted, we can break early
				break;
			}
		}

		// Trigger notifications and mark as notified
		for (const entry of toNotify) {
			void this.triggerNotification(entry);
		}
	}

	private rebuildNotificationQueue(): void {
		// Clear existing queue
		this.notificationQueue = [];

		// Re-scan all files and rebuild notifications
		// This will be handled naturally by indexer events when settings change triggers re-index
	}

	// ─── Notification Trigger ─────────────────────────────────────

	private async triggerNotification(entry: NotificationEntry): Promise<void> {
		if (this.alreadyFired.has(entry.filePath)) return;
		this.alreadyFired.add(entry.filePath);
		try {
			this.removeNotification(entry.filePath);
			await this.markAsNotified(entry.filePath);
			await this.showSystemNotification(entry);
			this.showNotificationModal(entry);
		} catch (error) {
			console.error(`[NotificationManager] ❌ Error triggering notification for ${entry.filePath}:`, error);
		}
	}

	/**
	 * Every device with the vault open fires this notification and writes the
	 * same `true`; the writes converge byte-for-byte, and a device whose copy
	 * already carries the flag (synced from a peer) queues a no-op. The N
	 * popups are inherent: nothing coordinates which device "owns" a reminder.
	 */
	private async markAsNotified(filePath: string): Promise<void> {
		try {
			await this.eventSource.automaticWriteFrontmatter(filePath, (fm: Frontmatter) => {
				fm[this.settings.alreadyNotifiedProp] = true;
			});
		} catch (error) {
			console.error(`[NotificationManager] Error marking event as notified: ${filePath}:`, error);
		}
	}

	private async showSystemNotification(entry: NotificationEntry): Promise<void> {
		// Check if Web Notifications API is available (Electron/Browser)
		if (!("Notification" in window)) {
			return;
		}

		try {
			// Request permission if not already granted
			if (Notification.permission === "default") {
				const permission = await Notification.requestPermission();
				if (permission !== "granted") {
					return;
				}
			}

			// Only show notification if permission is granted
			if (Notification.permission === "granted") {
				const eventTime = entry.isAllDay ? "All-day event" : formatLocaleTimeHm(entry.startDate);

				const notification = new Notification("🔔 Prisma Calendar", {
					body: `${entry.title}\n${eventTime}`,
					icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='75' font-size='75'>📅</text></svg>",
					tag: entry.filePath, // Prevents duplicate notifications for the same event
					requireInteraction: false, // Auto-dismiss after a few seconds
					silent: !this.settings.notificationSound, // Play system sound based on setting
				});

				// Handle notification click - focus Obsidian and open the event
				notification.onclick = () => {
					window.focus();
					notification.close();
					void openFileInNewTab(this.app, entry.filePath);
				};
			}
		} catch (error) {
			console.error("[NotificationManager] Error showing system notification:", error);
		}
	}

	private showNotificationModal(entry: NotificationEntry): void {
		const eventData = {
			title: entry.title,
			filePath: entry.filePath,
			startDate: entry.startDate,
			isAllDay: entry.isAllDay,
			frontmatter: entry.frontmatter,
		};

		const onSnooze = () => {
			void this.snoozeNotification(entry);
		};

		showNotificationModal(this.app, eventData, this.settings, onSnooze);
	}

	private async snoozeNotification(entry: NotificationEntry): Promise<void> {
		try {
			const file = getFileByPathOrThrow(this.app, entry.filePath);

			if (entry.isAllDay) {
				console.warn(`[NotificationManager] ⚠️ Cannot snooze all-day event: ${entry.filePath}`);
				return;
			}

			this.alreadyFired.delete(entry.filePath);

			await this.eventSource.writeFrontmatter(file.path, (fm: Frontmatter) => {
				fm[this.settings.alreadyNotifiedProp] = false;

				// Calculate minutesBefore so notification triggers exactly snoozeMinutes from NOW
				// Formula: We want notification at (now + snoozeMinutes)
				// minutesBefore = eventStart - desiredNotificationTime (in minutes)
				// minutesBefore = eventStart - (now + snoozeMinutes)
				// minutesBefore = (eventStart - now) - snoozeMinutes
				// minutesBefore = -(now - eventStart) - snoozeMinutes

				const now = new Date();
				const minutesFromEventStartToNow = (now.getTime() - entry.startDate.getTime()) / 60000;

				// If event hasn't started yet, calculate from event start
				// If event has started, calculate from now (will be negative)
				const snoozeMinutes: number = this.settings.snoozeMinutes;
				const newMinutesBefore = -minutesFromEventStartToNow - snoozeMinutes;

				fm[this.settings.minutesBeforeProp] = newMinutesBefore;
			});
		} catch (error) {
			console.error(`[NotificationManager] ❌ Error snoozing notification for ${entry.filePath}:`, error);
		}
	}
}

// ─── Extracted Pure Helpers ──────────────────────────────────────

export function calculateNotificationTime(
	frontmatter: Frontmatter,
	isAllDay: boolean,
	metadata: EventMetadata,
	settings: SingleCalendarConfig
): { notifyAt: Date; startDate: Date } | null {
	const startProp = isAllDay ? allDayStartProp(frontmatter, settings) : settings.startDateProp;
	const dateString = toSafeString(frontmatter[startProp]);
	if (!dateString) return null;

	const startDate = parseAsLocalDate(dateString);
	if (!startDate) return null;

	const defaultValue = isAllDay ? settings.defaultDaysBefore : settings.defaultMinutesBefore;
	const typedNotificationValue = isAllDay ? metadata.daysBefore : metadata.minutesBefore;
	const notificationAmount = typedNotificationValue !== undefined ? typedNotificationValue : defaultValue;
	if (notificationAmount === undefined) return null;

	const notificationMinutes = isAllDay ? notificationAmount * 24 * 60 : notificationAmount;
	const notifyAt = new Date(startDate);
	notifyAt.setMinutes(notifyAt.getMinutes() - notificationMinutes);

	if (isAllDay) {
		notifyAt.setHours(0, 0, 0, 0);
	}

	return { notifyAt, startDate };
}
