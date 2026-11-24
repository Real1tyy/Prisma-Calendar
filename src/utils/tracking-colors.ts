import type { SingleCalendarConfig } from "../types/settings";

type TrackingColorSettings = Pick<SingleCalendarConfig, "stopwatchColor" | "stopwatchBreakColor">;

export const TRACKING_COLOR_VAR = "--prisma-tracking-color";
export const TRACKING_BREAK_COLOR_VAR = "--prisma-tracking-break-color";

/**
 * The header button and the calendar tile live in different DOM subtrees (the
 * view header vs. the view content), so each host sets the same two variables
 * rather than relying on a shared ancestor.
 */
export function trackingColorVars(settings: TrackingColorSettings): Record<string, string> {
	return {
		[TRACKING_COLOR_VAR]: settings.stopwatchColor,
		[TRACKING_BREAK_COLOR_VAR]: settings.stopwatchBreakColor,
	};
}

export function applyTrackingColors(element: HTMLElement, settings: TrackingColorSettings): void {
	for (const [name, value] of Object.entries(trackingColorVars(settings))) {
		element.style.setProperty(name, value);
	}
}
