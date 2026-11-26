import { formatDurationHumanReadable } from "@real1ty/obsidian-plugins";
import { PropertyItem } from "@real1ty/obsidian-plugins-react";
import { DateTime } from "luxon";
import type { App } from "obsidian";
import { memo } from "react";

import { cls, tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import type { CalendarEvent } from "../../../types/calendar";
import { removeZettelId } from "../../../utils/events/zettel-id";
import { categorizeProperties, formatAllDayDateRange } from "../../../utils/format";
import { ReflectionNoteBody } from "./reflection-note-body";
import { ReflectionTitle } from "./reflection-title";
import { useNoteContent } from "./use-note-content";

interface ReflectionEventCardProps {
	app: App;
	bundle: CalendarBundle;
	event: CalendarEvent;
}

export function formatReflectionTime(event: CalendarEvent): string {
	const start = DateTime.fromISO(event.start);
	if (event.type === "allDay") {
		const range = formatAllDayDateRange(
			start.toJSDate(),
			event.end ? DateTime.fromISO(event.end).toJSDate() : null,
			(date) => DateTime.fromJSDate(date).toLocaleString(DateTime.DATE_MED)
		);
		return `All day · ${range}`;
	}
	const end = DateTime.fromISO(event.end);
	if (!(end > start)) return start.toLocaleString(DateTime.TIME_SIMPLE);
	const endLabel = end.hasSame(start, "day")
		? end.toLocaleString(DateTime.TIME_SIMPLE)
		: end.toLocaleString(DateTime.DATETIME_MED);
	return `${start.toLocaleString(DateTime.TIME_SIMPLE)} – ${endLabel} · ${formatDurationHumanReadable(start, end)}`;
}

interface PropertiesBlockProps {
	title: string;
	testId: string;
	properties: [string, unknown][];
}

function PropertiesBlock({ title, testId, properties }: PropertiesBlockProps) {
	if (properties.length === 0) return null;
	return (
		<section className={cls("reflection-section")} data-testid={testId}>
			<div className={cls("reflection-section-title")}>{title}</div>
			<div className={cls("event-preview-props-grid")}>
				{properties.map(([key, value]) => (
					<PropertyItem key={key} keyLabel={key} value={value} scope="event-preview-prop" />
				))}
			</div>
		</section>
	);
}

export const ReflectionEventCard = memo(function ReflectionEventCard({ app, bundle, event }: ReflectionEventCardProps) {
	const filePath = event.ref.filePath;
	const note = useNoteContent(app, filePath);
	const { displayProperties, otherProperties } = categorizeProperties(
		note?.frontmatter ?? {},
		bundle.settingsStore.currentSettings,
		event.allDay
	);
	const categories = event.metadata.categories ?? [];

	return (
		<article className={cls("reflection-card")} data-testid={tid("reflection-card")}>
			<header className={cls("reflection-card-header")}>
				<ReflectionTitle
					app={app}
					bundle={bundle}
					filePath={filePath}
					title={removeZettelId(event.title)}
					icon={event.metadata.icon}
				/>
				<div className={cls("reflection-time")} data-testid={tid("reflection-time")}>
					{formatReflectionTime(event)}
				</div>
				{categories.length > 0 && (
					<div className={cls("reflection-categories")}>
						{categories.map((category) => (
							<span
								key={category}
								className={cls("reflection-category")}
								style={{ borderColor: bundle.categoryTracker.getCategoryColor(category) }}
							>
								{category}
							</span>
						))}
					</div>
				)}
			</header>

			<PropertiesBlock title="Properties" testId={tid("reflection-display-props")} properties={displayProperties} />
			<PropertiesBlock title="Other properties" testId={tid("reflection-other-props")} properties={otherProperties} />

			<section className={cls("reflection-section")}>
				<div className={cls("reflection-section-title")}>Notes</div>
				{note ? (
					<ReflectionNoteBody bundle={bundle} filePath={filePath} body={note.body} />
				) : (
					<div className={cls("reflection-empty-note")}>Loading…</div>
				)}
			</section>
		</article>
	);
});
