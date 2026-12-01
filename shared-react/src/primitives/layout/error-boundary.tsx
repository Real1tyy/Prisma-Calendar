import { Component, type ErrorInfo, type ReactNode } from "react";

import { useScopedStyles } from "../../hooks/styles/use-styles";
import { Button } from "../atoms/button";

export interface ErrorBoundaryFallbackProps {
	error: unknown;
	reset: () => void;
}

export interface ErrorBoundaryProps {
	children: ReactNode;
	/** Custom fallback node or render function receiving `{ error, reset }`. */
	fallback?: ReactNode | ((props: ErrorBoundaryFallbackProps) => ReactNode) | undefined;
	/** Called when a descendant throws during render, lifecycle, or constructor. */
	onError?: ((error: unknown, errorInfo: ErrorInfo) => void) | undefined;
	/** Called when the user triggers an explicit reset from the fallback. */
	onReset?: (() => void) | undefined;
	/** Changing any key while in an error state resets the boundary automatically. */
	resetKeys?: readonly unknown[] | undefined;
}

interface ErrorBoundaryState {
	hasError: boolean;
	error: unknown;
}

function buildErrorBoundaryStyles(p: string): string {
	return `
.${p}error-boundary {
	padding: 8px 12px;
	border-left: 3px solid var(--text-error);
	background: var(--background-secondary);
	border-radius: var(--radius-s);
	font-size: var(--font-smaller);
}
.${p}error-boundary-title {
	margin: 0 0 4px;
	font-weight: 600;
	color: var(--text-error);
}
.${p}error-boundary-detail {
	margin: 0;
	font-family: var(--font-monospace);
	color: var(--text-muted);
	white-space: pre-wrap;
	word-break: break-word;
}
.${p}error-boundary-actions {
	margin-top: 8px;
}`;
}

export function formatBoundaryError(error: unknown): string {
	if (error instanceof Error) return error.message || error.name;
	return String(error);
}

function DefaultErrorFallback({ error, reset }: ErrorBoundaryFallbackProps) {
	const { cls, tid } = useScopedStyles("error-boundary", buildErrorBoundaryStyles);
	return (
		<div className={cls()} data-testid={tid()} role="alert">
			<p className={cls("title")}>Something went wrong while rendering this view.</p>
			<p className={cls("detail")}>{formatBoundaryError(error)}</p>
			<div className={cls("actions")}>
				<Button onClick={reset} testId={tid("retry")}>
					Retry
				</Button>
			</div>
		</div>
	);
}

function areResetKeysEqual(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
	if (prev === next) return true;
	if (!prev || !next || prev.length !== next.length) return false;
	return prev.every((item, index) => Object.is(item, next[index]));
}

/**
 * Reusable React Error Boundary with explicit reset and `resetKeys` support.
 * Catches render/lifecycle errors in its descendant subtree and renders an accessible fallback.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
	override state: ErrorBoundaryState = { hasError: false, error: null };

	static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
		return { hasError: true, error };
	}

	override componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
		this.props.onError?.(error, errorInfo);
	}

	override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
		if (this.state.hasError && !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys)) {
			this.setState({ hasError: false, error: null });
		}
	}

	private readonly handleReset = (): void => {
		this.props.onReset?.();
		this.setState({ hasError: false, error: null });
	};

	override render(): ReactNode {
		if (!this.state.hasError) {
			return this.props.children;
		}
		const { fallback } = this.props;
		if (typeof fallback === "function") {
			return fallback({ error: this.state.error, reset: this.handleReset });
		}
		if (fallback !== undefined) {
			return fallback;
		}
		return <DefaultErrorFallback error={this.state.error} reset={this.handleReset} />;
	}
}
