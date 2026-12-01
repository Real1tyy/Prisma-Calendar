import { memo } from "react";

import { useScopedStyles } from "../../hooks/styles/use-styles";
import { cx } from "../../utils/cx";

export interface LoadingStatusProps {
	/** Accessible status text displayed next to the spinner. */
	label?: string | undefined;
	className?: string | undefined;
	testId?: string | undefined;
}

const DEFAULT_LOADING_LABEL = "Loading…";

function buildLoadingStatusStyles(p: string): string {
	return `
.${p}loading-status {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 12px;
	color: var(--text-muted);
	font-size: var(--font-smaller);
}
.${p}loading-status-spinner {
	flex: 0 0 auto;
	width: 14px;
	height: 14px;
	border: 2px solid var(--background-modifier-border);
	border-top-color: var(--interactive-accent);
	border-radius: 50%;
	animation: ${p}loading-status-spin 0.8s linear infinite;
}
.${p}loading-status-label {
	margin: 0;
}
@keyframes ${p}loading-status-spin {
	to {
		transform: rotate(360deg);
	}
}
@media (prefers-reduced-motion: reduce) {
	.${p}loading-status-spinner {
		animation: none;
		border-top-color: var(--text-muted);
	}
}`;
}

/**
 * Shared accessible loading status using Obsidian theme variables.
 * Used as the default loading indicator for async code blocks and Suspense fallbacks.
 */
export const LoadingStatus = memo(function LoadingStatus({
	label = DEFAULT_LOADING_LABEL,
	className,
	testId,
}: LoadingStatusProps) {
	const { cls, tid } = useScopedStyles("loading-status", buildLoadingStatusStyles);
	return (
		<div
			className={cx(cls(), className)}
			data-testid={testId ?? tid()}
			role="status"
			aria-live="polite"
			aria-busy="true"
		>
			<span className={cls("spinner")} aria-hidden="true" />
			<span className={cls("label")}>{label}</span>
		</div>
	);
});
