import { VirtualEventsFileSchema, type VirtualEventData } from "../types/calendar";
import type { SingleCalendarConfig } from "../types/settings";
import { formatDateOnlyDisplay, formatDateTimeDisplay } from "../utils/format";
import { extractPropertyText } from "../utils/frontmatter/display";

export interface VirtualEventRow {
	id: string;
	title: string;
	startLabel: string;
	endLabel: string;
	category: string;
	location: string;
	participants: string;
	start: string;
}

type DisplayProps = Pick<SingleCalendarConfig, "categoryProp" | "locationProp" | "participantsProp">;

/** Malformed JSON or an invalid record renders as an empty block; the store pauses writes on it anyway. */
export function parseVirtualEventsSource(source: string): VirtualEventData[] {
	try {
		const result = VirtualEventsFileSchema.safeParse(JSON.parse(source));
		return result.success ? result.data : [];
	} catch {
		return [];
	}
}

export function buildVirtualEventRows(
	events: readonly VirtualEventData[],
	props: DisplayProps | undefined
): VirtualEventRow[] {
	const text = (prop: string | undefined, event: VirtualEventData): string =>
		prop ? extractPropertyText(event.properties[prop]) : "";
	return events.map((event) => ({
		id: event.id,
		title: event.title,
		startLabel: formatBoundary(event.start, event.allDay),
		endLabel: event.end ? formatBoundary(event.end, event.allDay) : "—",
		category: text(props?.categoryProp, event),
		location: text(props?.locationProp, event),
		participants: text(props?.participantsProp, event),
		start: event.start,
	}));
}

function formatBoundary(value: string, allDay: boolean): string {
	return allDay ? formatDateOnlyDisplay(value) : formatDateTimeDisplay(value);
}
