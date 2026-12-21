import { LoadingProgress, useObservable } from "@real1ty/obsidian-plugins-react";
import { memo, useEffect, useRef } from "react";
import type { Observable } from "rxjs";

import { tid } from "../../constants";

export const INITIAL_INDEXING_TEXT = "Indexing calendar events…";
export const REINDEXING_TEXT = "Re-indexing calendar events…";

interface IndexingOverlayProps {
	indexingComplete$: Observable<boolean>;
}

/**
 * Full-bleed overlay shown over the calendar while events are being indexed.
 * Stacks above the grid so it is impossible to miss, unlike the old inline
 * loader that scrolled off the bottom.
 */
export const IndexingOverlay = memo(function IndexingOverlay({ indexingComplete$ }: IndexingOverlayProps) {
	const isComplete = useObservable(indexingComplete$, false);
	const hasCompletedOnce = useRef(false);

	useEffect(() => {
		if (isComplete) hasCompletedOnce.current = true;
	}, [isComplete]);

	if (isComplete) return null;

	const text = hasCompletedOnce.current ? REINDEXING_TEXT : INITIAL_INDEXING_TEXT;

	return <LoadingProgress label={text} placement="overlay" testId={tid("indexing-overlay")} />;
});
