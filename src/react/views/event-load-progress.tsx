import type { RunProgress } from "@real1ty/obsidian-plugins";
import { LoadingProgress, useObservable } from "@real1ty/obsidian-plugins-react";
import { memo } from "react";
import type { Observable } from "rxjs";

import { tid } from "../../constants";

export const LOADING_EVENTS_TEXT = "Loading events…";

interface EventLoadProgressProps {
	progress$: Observable<RunProgress | null>;
}

/** The bar over a calendar whose events are still filling in. */
export const EventLoadProgress = memo(function EventLoadProgress({ progress$ }: EventLoadProgressProps) {
	const progress = useObservable(progress$, null);
	if (!progress) return null;

	return (
		<LoadingProgress
			label={LOADING_EVENTS_TEXT}
			placement="bar"
			done={progress.done}
			total={progress.total}
			testId={tid("event-load-progress")}
		/>
	);
});
