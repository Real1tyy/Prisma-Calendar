import { LocalKV, vaultStorage, WALL_CLOCK_PARSE_OPTS } from "@real1ty/obsidian-plugins";
import { DateTime } from "luxon";
import type { App } from "obsidian";
import { z } from "zod";

import { eventDefaults, type CalendarEvent } from "../../types/calendar";
import { HolidayTypeSchema } from "../../types/settings";
import { DateHolidaysProvider } from "./date-holidays-provider";
import type { HolidayConfig, HolidayEvent, HolidayProvider } from "./types";

const STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const CachedHolidaysSchema = z.object({
	year: z.number(),
	events: z.array(
		z.object({
			date: z.string(),
			name: z.string(),
			type: HolidayTypeSchema,
			id: z.string(),
		})
	),
	timestamp: z.number(),
	/** What was asked for: entries for another selection, or from before this was kept, are stale. */
	types: z.array(HolidayTypeSchema),
});

type CachedHolidays = z.infer<typeof CachedHolidaysSchema>;

export class HolidayStore {
	private provider: HolidayProvider;
	private cache = new Map<number, CachedHolidays>();
	private readonly stored: LocalKV<CachedHolidays>;

	constructor(
		app: App,
		public config: HolidayConfig
	) {
		this.provider = new DateHolidaysProvider(config);
		this.stored = new LocalKV({
			namespace: "holiday-cache",
			schema: CachedHolidaysSchema,
			backend: vaultStorage(app),
		});
	}

	updateConfig(config: HolidayConfig): boolean {
		const configChanged =
			this.config.enabled !== config.enabled ||
			this.config.country !== config.country ||
			this.config.state !== config.state ||
			this.config.region !== config.region ||
			JSON.stringify(this.config.types) !== JSON.stringify(config.types);

		this.config = config;
		this.provider = new DateHolidaysProvider(config);

		if (configChanged) {
			this.cache.clear();
		}

		return configChanged;
	}

	async getHolidays(year: number): Promise<HolidayEvent[]> {
		if (!this.config.enabled) {
			return [];
		}

		const cached = this.cache.get(year);
		if (cached) {
			return cached.events;
		}

		const storedCache = this.loadFromStorage(year);
		if (storedCache) {
			this.cache.set(year, storedCache);
			return storedCache.events;
		}

		const events = await this.provider.list(year);
		const entry: CachedHolidays = {
			year,
			events,
			timestamp: Date.now(),
			types: this.config.types ?? [],
		};

		this.cache.set(year, entry);
		this.stored.set(this.storageScope(year), entry);
		return events;
	}

	async getHolidaysForRange(start: DateTime, end: DateTime): Promise<CalendarEvent[]> {
		if (!this.config.enabled) {
			return [];
		}

		const years = Array.from({ length: end.year - start.year + 1 }, (_, i) => start.year + i);
		const allHolidays = (await Promise.all(years.map((year) => this.getHolidays(year)))).flat();

		return allHolidays
			.filter((h) => {
				// Same anchor as the range bounds (`EventStore.getEvents`) — a
				// holiday is a bare calendar date, so parsing it in the device
				// zone would shift it against bounds that are wall-clock digits.
				const holidayDate = DateTime.fromISO(h.date, WALL_CLOCK_PARSE_OPTS);
				return holidayDate >= start && holidayDate < end;
			})
			.map((h) => this.holidayToCalendarEvent(h));
	}

	private holidayToCalendarEvent(holiday: HolidayEvent): CalendarEvent {
		return {
			...eventDefaults(),
			id: holiday.id,
			title: holiday.name,
			type: "allDay",
			start: holiday.date,
			allDay: true,
			ref: { filePath: `holiday:${holiday.id}` },
			virtualKind: "holiday" as const,
			meta: {
				holidayType: holiday.type,
				holidaySource: "date-holidays",
			},
		};
	}

	private storageScope(year: number): string {
		return `${this.config.country}:${this.config.state ?? ""}:${this.config.region ?? ""}:${year}`;
	}

	private loadFromStorage(year: number): CachedHolidays | null {
		const cached = this.stored.get(this.storageScope(year));
		if (!cached || Date.now() - cached.timestamp >= STORAGE_TTL_MS) return null;
		return JSON.stringify(cached.types) === JSON.stringify(this.config.types ?? []) ? cached : null;
	}

	clear(): void {
		this.cache.clear();
	}
}
