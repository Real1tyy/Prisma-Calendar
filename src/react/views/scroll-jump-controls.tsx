import { ObsidianIcon } from "@real1ty/obsidian-plugins-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";

import { cls, tid } from "../../constants";

/** How long the buttons linger after the last scroll before fading out. */
export const SCROLL_JUMP_HIDE_MS = 1500;
/** Within this distance of an end, the jump towards it would move nothing. */
const EDGE_TOLERANCE_PX = 8;

export interface ScrollJumpState {
	canJumpTop: boolean;
	canJumpBottom: boolean;
}

export function scrollJumpState({
	scrollTop,
	scrollHeight,
	clientHeight,
}: Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">): ScrollJumpState {
	return {
		canJumpTop: scrollTop > EDGE_TOLERANCE_PX,
		canJumpBottom: scrollHeight - clientHeight - scrollTop > EDGE_TOLERANCE_PX,
	};
}

interface ScrollJumpControlsProps {
	scroller: HTMLElement;
	/** Read on every scroll, so crossing the mobile breakpoint needs no remount. */
	isEnabled: () => boolean;
	hideDelayMs?: number;
}

/**
 * Floating "jump to top / bottom" buttons for a tall calendar on a phone, where
 * flicking back to the toolbar takes several swipes and the scrollbar handle is
 * a hair-thin target. They exist only while the user is scrolling, so they cost
 * no screen space at rest ("Mobile Responsive Means Showing Less").
 */
export const ScrollJumpControls = memo(function ScrollJumpControls({
	scroller,
	isEnabled,
	hideDelayMs = SCROLL_JUMP_HIDE_MS,
}: ScrollJumpControlsProps) {
	const [state, setState] = useState<ScrollJumpState | null>(null);
	const hideTimer = useRef<number | null>(null);

	useEffect(() => {
		const clearHideTimer = () => {
			if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
			hideTimer.current = null;
		};
		const onScroll = () => {
			clearHideTimer();
			const next = scrollJumpState(scroller);
			if (!isEnabled() || (!next.canJumpTop && !next.canJumpBottom)) {
				setState(null);
				return;
			}
			setState((prev) =>
				prev?.canJumpTop === next.canJumpTop && prev.canJumpBottom === next.canJumpBottom ? prev : next
			);
			hideTimer.current = window.setTimeout(() => setState(null), hideDelayMs);
		};
		scroller.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			scroller.removeEventListener("scroll", onScroll);
			clearHideTimer();
		};
	}, [scroller, isEnabled, hideDelayMs]);

	const jumpTo = useCallback(
		(edge: "top" | "bottom") => {
			scroller.scrollTo({ top: edge === "top" ? 0 : scroller.scrollHeight, behavior: "smooth" });
		},
		[scroller]
	);

	if (!state) return null;

	return (
		<div className={cls("scroll-jump")} data-testid={tid("scroll-jump")}>
			{state.canJumpTop && (
				<button
					type="button"
					className={cls("scroll-jump-button")}
					data-testid={tid("scroll-jump-top")}
					aria-label="Scroll to top"
					onClick={() => jumpTo("top")}
				>
					<ObsidianIcon icon="arrow-up-to-line" />
				</button>
			)}
			{state.canJumpBottom && (
				<button
					type="button"
					className={cls("scroll-jump-button")}
					data-testid={tid("scroll-jump-bottom")}
					aria-label="Scroll to bottom"
					onClick={() => jumpTo("bottom")}
				>
					<ObsidianIcon icon="arrow-down-to-line" />
				</button>
			)}
		</div>
	);
});
