import { formatMsToHHMMSS } from "@real1ty/obsidian-plugins";
import { ObsidianIcon, useApp, useObservable, useSettingsFields } from "@real1ty/obsidian-plugins-react";
import { memo, useEffect, useReducer, type CSSProperties } from "react";

import { cls, tid } from "../../constants";
import { MinimizedModalManager } from "../../core/minimized-modal-manager";
import { trackingColorVars } from "../../utils/tracking-colors";
import { useBundle } from "../contexts/bundle-context";
import { openActiveSessionModal } from "../modals/event/active-session-modal";

export const ActiveSessionIndicator = memo(function ActiveSessionIndicator() {
	const app = useApp();
	const bundle = useBundle();
	const session = useObservable(MinimizedModalManager.state$, MinimizedModalManager.getState());
	const [colors] = useSettingsFields(bundle.settingsStore, ["stopwatchColor", "stopwatchBreakColor"]);
	const [, forceTick] = useReducer((n: number) => n + 1, 0);

	const isActive = session !== null && (session.stopwatch.state === "running" || session.stopwatch.state === "paused");

	useEffect(() => {
		if (!isActive) return;
		const id = window.setInterval(() => forceTick(), 1000);
		return () => window.clearInterval(id);
	}, [isActive]);

	if (!isActive) return null;

	const isPaused = session.stopwatch.state === "paused";
	const elapsed = formatMsToHHMMSS(MinimizedModalManager.getElapsedMs());
	const title = session.formState.title || session.title || "Tracked Session";

	return (
		<button
			type="button"
			className={cls("active-session-indicator", isPaused ? "paused" : "running")}
			style={trackingColorVars(colors) as CSSProperties}
			title={`${title} — ${elapsed}${isPaused ? " (On break)" : ""} (Click to manage session)`}
			aria-label={`Active session: ${title} ${elapsed}`}
			data-testid={tid("active-session-indicator")}
			onClick={(e) => {
				e.stopPropagation();
				openActiveSessionModal(app, bundle);
			}}
		>
			<span className={cls("active-session-indicator-icon")}>
				<ObsidianIcon icon={isPaused ? "pause-circle" : "timer"} />
			</span>
			<span className={cls("active-session-indicator-title")}>{title}</span>
			<span className={cls("active-session-indicator-time")} data-testid={tid("active-session-indicator-time")}>
				{elapsed}
			</span>
		</button>
	);
});
