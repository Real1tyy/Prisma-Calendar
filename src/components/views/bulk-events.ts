import type { Calendar } from "@fullcalendar/core";
import type { CalendarImpl, EventStore } from "@fullcalendar/core/internal";

import type { FCPrismaEventInput } from "../../types/calendar";

/** Below this, a source per batch would cost more bookkeeping than it saves. */
const SOURCE_THRESHOLD = 10;

/**
 * FullCalendar's own `addEvent` and `event.remove()` copy every event in the
 * calendar on each call, so handling N events one by one costs N². These two
 * hand it a whole batch in one step instead.
 */
export function addEventsInBulk(calendar: Calendar, events: readonly FCPrismaEventInput[]): void {
	if (events.length === 0) return;
	calendar.batchRendering(() => {
		if (events.length < SOURCE_THRESHOLD) {
			for (const event of events) calendar.addEvent(event);
			return;
		}
		// Nothing ever refetches an array source, so its events behave like added ones.
		calendar.addEventSource({ events: [...events] });
	});
}

/** Removes every event carrying one of `ids`, duplicates included, and the sources that leaves empty. */
export function removeEventsInBulk(calendar: Calendar, ids: ReadonlySet<string>): void {
	if (ids.size === 0) return;
	// `Calendar` is a `CalendarImpl`; its public type only leaves the dispatcher out.
	const impl = calendar as unknown as CalendarImpl;
	const { defs, instances } = impl.getCurrentData().eventStore;
	const removed: EventStore = { defs: {}, instances: {} };
	const emptied = new Set<string>();
	const occupied = new Set<string>();

	for (const [defId, def] of Object.entries(defs)) {
		const isRemoved = ids.has(def.publicId);
		if (isRemoved) removed.defs[defId] = def;
		if (def.sourceId) (isRemoved ? emptied : occupied).add(def.sourceId);
	}
	for (const [instanceId, instance] of Object.entries(instances)) {
		if (instance.defId in removed.defs) removed.instances[instanceId] = instance;
	}

	calendar.batchRendering(() => {
		impl.dispatch({ type: "REMOVE_EVENTS", eventStore: removed });
		for (const sourceId of emptied) {
			if (!occupied.has(sourceId)) impl.dispatch({ type: "REMOVE_EVENT_SOURCE", sourceId });
		}
	});
}

/** The id of every event the calendar holds, whoever put it there; repeated when it holds copies. */
export function eventIdsIn(calendar: Calendar): string[] {
	const impl = calendar as unknown as CalendarImpl;
	return Object.values(impl.getCurrentData().eventStore.defs).map((def) => def.publicId);
}
