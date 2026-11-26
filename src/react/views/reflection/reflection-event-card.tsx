import { formatDurationHumanReadable } from "@real1ty/obsidian-plugins";
import { CollapsibleSection, PropertyItem } from "@real1ty/obsidian-plugins-react";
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

export type ReflectionPropertySection = "display" | "other";
export type ReflectionCollapsedSections = Record<ReflectionPropertySection, boolean>;

interface ReflectionEventCardProps {
	app: App;
	bundle: CalendarBundle;
	event: CalendarEvent;
	collapsed: ReflectionCollapsedSections;
	onToggleSection: (section: ReflectionPropertySection, collapsed: boolean) => void;
}

/** When it happened (the dominant line) and how long it took (secondary). */
export function reflectionTimeParts(event: CalendarEvent): { when: string; duration: string | null } {
	const start = DateTime.fromISO(event.start);
	if (event.type === "allDay") {
		const when = formatAllDayDateRange(
			start.toJSDate(),
			event.end ? DateTime.fromISO(event.end).toJSDate() : null,
			(date) => DateTime.fromJSDate(date).toLocaleString(DateTime.DATE_MED)
		);
		return { when, duration: "All day" };
	}
	const end = DateTime.fromISO(event.end);
	if (!(end > start)) return { when: start.toLocaleString(DateTime.TIME_SIMPLE), duration: null };
	const endLabel = end.hasSame(start, "day")
		? end.toLocaleString(DateTime.TIME_SIMPLE)
		: end.toLocaleString(DateTime.DATETIME_MED);
	return {
		when: `${start.toLocaleString(DateTime.TIME_SIMPLE)} – ${endLabel}`,
		duration: formatDurationHumanReadable(start, end),
	};
}

interface PropertiesBlockProps {
	label: string;
	section: ReflectionPropertySection;
	properties: [string, unknown][];
	collapsed: boolean;
	onToggle: (section: ReflectionPropertySection, collapsed: boolean) => void;
}

function PropertiesBlock({ label, section, properties, collapsed, onToggle }: PropertiesBlockProps) {
	if (properties.length === 0) return null;
	return (
		<CollapsibleSection
			label={`${label} (${properties.length})`}
			collapsed={collapsed}
			onToggle={(next) => onToggle(section, next)}
			testIdSlug={`reflection-${section}-props`}
		>
			<div className={cls("reflection-props-grid")}>
				{properties.map(([key, value]) => (
					<PropertyItem key={key} keyLabel={key} value={value} scope="event-preview-prop" />
				))}
			</div>
		</CollapsibleSection>
	);
}

export const ReflectionEventCard = memo(function ReflectionEventCard({
	app,
	bundle,
	event,
	collapsed,
	onToggleSection,
}: ReflectionEventCardProps) {
	const filePath = event.ref.filePath;
	const note = useNoteContent(app, filePath);
	const { displayProperties, otherProperties } = categorizeProperties(
		note?.frontmatter ?? {},
		bundle.settingsStore.currentSettings,
		event.allDay
	);
	const categories = event.metadata.categories ?? [];
	const { when, duration } = reflectionTimeParts(event);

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
				<div className={cls("reflection-when")}>
					<span className={cls("reflection-time")} data-testid={tid("reflection-time")}>
						{when}
					</span>
					{duration && (
						<span className={cls("reflection-duration")} data-testid={tid("reflection-duration")}>
							{duration}
						</span>
					)}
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

			<PropertiesBlock
				label="Properties"
				section="display"
				properties={displayProperties}
				collapsed={collapsed.display}
				onToggle={onToggleSection}
			/>
			<PropertiesBlock
				label="Other properties"
				section="other"
				properties={otherProperties}
				collapsed={collapsed.other}
				onToggle={onToggleSection}
			/>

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
