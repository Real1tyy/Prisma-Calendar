import { memo } from "react";

import { useScopedStyles } from "../../hooks/styles/use-styles";
import { cx } from "../../utils/cx";

export interface LoadingProgressProps {
	label: string;
	/**
	 * `overlay` veils the whole surface with a large spinner, for content that is
	 * not usable yet. `bar` pins a slim strip to the top, for content that is
	 * already filling in underneath.
	 */
	placement: "overlay" | "bar";
	/** Omit `total` when the amount of work is unknown: no count, no filled bar. */
	done?: number | undefined;
	total?: number | undefined;
	testId?: string | undefined;
}

function buildLoadingProgressStyles(p: string): string {
	const root = `.${p}loading-progress`;
	return `
${root} {
	position: absolute;
	z-index: 50;
	pointer-events: none;
	color: var(--text-normal);
}
${root}-overlay {
	inset: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 1.1rem;
	background-color: color-mix(in srgb, var(--background-primary) 25%, transparent);
	backdrop-filter: blur(1px);
}
${root}-bar {
	inset: 0 0 auto 0;
	display: flex;
	flex-direction: column;
	align-items: center;
}
${root}-status {
	display: flex;
	align-items: center;
	gap: 8px;
}
${root}-overlay ${root}-status {
	flex-direction: column;
	gap: 1.1rem;
}
${root}-bar ${root}-status {
	margin-top: 6px;
	padding: 4px 12px;
	border: 1px solid var(--background-modifier-border);
	border-radius: 999px;
	background-color: var(--background-primary);
	box-shadow: var(--shadow-s);
	font-size: var(--font-ui-smaller);
}
${root}-spinner {
	flex: 0 0 auto;
	border-style: solid;
	border-color: var(--background-modifier-border);
	border-top-color: var(--interactive-accent);
	border-radius: 50%;
	animation: ${p}loading-progress-spin 0.9s linear infinite;
}
${root}-overlay ${root}-spinner { width: 56px; height: 56px; border-width: 5px; }
${root}-bar ${root}-spinner { width: 12px; height: 12px; border-width: 2px; }
${root}-overlay ${root}-label { font-size: 1.05em; font-weight: 600; letter-spacing: 0.02em; }
${root}-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
${root}-track {
	overflow: hidden;
	height: 3px;
	background-color: var(--background-modifier-border);
}
${root}-bar ${root}-track { order: -1; width: 100%; }
${root}-overlay ${root}-track { width: min(240px, 60%); border-radius: 999px; }
${root}-fill {
	width: 100%;
	height: 100%;
	background-color: var(--interactive-accent);
	transform-origin: left;
	transition: transform 0.15s linear;
}
@keyframes ${p}loading-progress-spin {
	to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
	${root}-spinner { animation: none; border-top-color: var(--text-muted); }
	${root}-fill { transition: none; }
}`;
}

/**
 * The one indicator for long-running work on a surface. The nearest positioned
 * ancestor is what it covers, and it never takes clicks, so the user can keep
 * working or leave. Pair it with `runProgressively`; see
 * [[knowledge-progressive-loading]].
 */
export const LoadingProgress = memo(function LoadingProgress({
	label,
	placement,
	done = 0,
	total,
	testId,
}: LoadingProgressProps) {
	const { cls, tid } = useScopedStyles("loading-progress", buildLoadingProgressStyles);
	const isDeterminate = total !== undefined && total > 0;
	const ratio = isDeterminate ? Math.min(1, Math.max(0, done / total)) : 0;

	return (
		<div className={cx(cls(), cls(placement))} data-testid={testId ?? tid()}>
			<div className={cls("status")}>
				<span className={cls("spinner")} aria-hidden="true" />
				<span className={cls("label")} role="status" aria-live="polite">
					{label}
				</span>
				{isDeterminate && (
					<span className={cls("count")}>
						{done.toLocaleString()} / {total.toLocaleString()}
					</span>
				)}
			</div>
			{isDeterminate && (
				<div
					className={cls("track")}
					role="progressbar"
					aria-label={label}
					aria-valuemin={0}
					aria-valuemax={total}
					aria-valuenow={done}
				>
					<div className={cls("fill")} style={{ transform: `scaleX(${ratio})` }} />
				</div>
			)}
		</div>
	);
});
