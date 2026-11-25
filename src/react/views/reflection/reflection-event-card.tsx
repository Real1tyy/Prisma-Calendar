import { formatDurationHumanReadable } from "@real1ty/obsidian-plugins";
import { PropertyItem } from "@real1ty/obsidian-plugins-react";
import { DateTime } from "luxon";
import type { App } from "obsidian";
import { memo, useCallback, type KeyboardEvent } from "react";

import { cls, tid } from "../../../constants";
import type { CalendarBundle } from "../../../core/calendar-bundle";
import type { CalendarEvent } from "../../../types/calendar";
import { removeZettelId } from "../../../utils/events/zettel-id";
import { categorizeProperties, formatAllDayDateRange } from "../../../utils/format";
import { NoteMarkdown } from "./note-markdown";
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

	const openNote = useCallback(() => {
		void app.workspace.openLinkText(filePath, "", false);
	}, [app, filePath]);
	const openNoteFromKey = useCallback(
		(e: KeyboardEvent<HTMLSpanElement>) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				openNote();
			}
		},
		[openNote]
	);

	return (
		<article className={cls("reflection-card")} data-testid={tid("reflection-card")}>
			<header className={cls("reflection-card-header")}>
				{/* A text link, not a <button>: Obsidian paints every button with a fill
				    that would turn the heading into a chip. */}
				<h2 className={cls("reflection-title")}>
					<span
						role="link"
						tabIndex={0}
						className={cls("reflection-title-link")}
						onClick={openNote}
						onKeyDown={openNoteFromKey}
						data-testid={tid("reflection-title")}
					>
						{event.metadata.icon ? `${event.metadata.icon} ` : ""}
						{removeZettelId(event.title) || "Untitled Event"}
					</span>
				</h2>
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
				{note && note.body.trim() !== "" ? (
					<NoteMarkdown app={app} markdown={note.body} sourcePath={filePath} />
				) : (
					<div className={cls("reflection-empty-note")} data-testid={tid("reflection-empty-note")}>
						{note ? "Nothing written for this event yet." : "Loading…"}
					</div>
				)}
			</section>
		</article>
	);
});
