import { useEffect, useState } from "react";

import type { CalendarBundle } from "../../core/calendar-bundle";
import type { IndexingTally } from "../../core/indexing-stats";
import type { SingleCalendarConfig } from "../../types";

interface TallyState {
	bundle: CalendarBundle | null;
	tally: IndexingTally | null;
}

/**
 * The selected planning system's indexing tally, computed after paint and
 * time-sliced — classifying a large folder takes hundreds of milliseconds, which
 * froze the settings tab when it ran inside render. `null` until the first count
 * lands; a recount keeps the previous summary on screen until it replaces it.
 */
export function useIndexingTally(
	bundle: CalendarBundle | null,
	calendar: SingleCalendarConfig | null
): IndexingTally | null {
	const [state, setState] = useState<TallyState>({ bundle, tally: null });

	// `calendar` is a trigger, not an input: the bundle reads its own current
	// settings, but a changed mapping means the old count is wrong.
	useEffect(() => {
		if (!bundle) return;
		const controller = new AbortController();
		void bundle.computeIndexingTally(controller.signal).then((tally) => {
			if (tally && !controller.signal.aborted) setState({ bundle, tally });
		});
		return () => controller.abort();
	}, [bundle, calendar]);

	return state.bundle === bundle ? state.tally : null;
}
