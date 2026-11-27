import { cls } from "../constants";
import { isAnyVirtual } from "../types/calendar";
import { getVirtualKind } from "../utils/frontmatter/extended-props";

export const TILE_HIGHLIGHT_PROP = "tileHighlightToken";

export function eventTileClassNames(event: { extendedProps: Record<string, unknown> }): string[] {
	const classes: string[] = [cls("calendar-event")];
	const kind = getVirtualKind(event);
	if (isAnyVirtual(kind)) {
		classes.push(
			cls("virtual-event"),
			cls("virtual-event-opacity"),
			cls("virtual-event-cursor"),
			cls("virtual-event-italic")
		);
		if (kind === "holiday") classes.push(cls("holiday-event"));
	}
	if (event.extendedProps[TILE_HIGHLIGHT_PROP]) classes.push(cls("event-highlighted"));
	return classes;
}
