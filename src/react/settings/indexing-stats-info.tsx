import { memo } from "react";

import { cls, tid } from "../../constants";
import { formatIndexingTally, type IndexingTally } from "../../core/indexing-stats";

interface IndexingStatsInfoProps {
	/** `null` while the first count is still running. */
	tally: IndexingTally | null;
}

/**
 * Compact "is the active planning system wired up?" line shown under the
 * planning-system selector. Presentational — the parent counts after paint, so
 * the line holds its place with a placeholder instead of shifting the layout.
 */
export const IndexingStatsInfo = memo(function IndexingStatsInfo({ tally }: IndexingStatsInfoProps) {
	return (
		<div className={cls("indexing-stats")} data-testid={tid("indexing-stats")}>
			{tally ? formatIndexingTally(tally) : "Counting notes…"}
		</div>
	);
});
