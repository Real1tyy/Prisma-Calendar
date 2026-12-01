import { memo } from "react";

import { useScopedStyles } from "../hooks/styles/use-styles";
import { Button } from "../primitives/atoms/button";
import { formatBoundaryError } from "../primitives/layout/error-boundary";
import type { CodeBlockFailure } from "./parse-json-code-block";

export interface CodeBlockErrorProps {
	fence: string;
	failure: CodeBlockFailure;
}

export interface CodeBlockRuntimeErrorProps {
	fence: string;
	error: unknown;
	onRetry: () => void;
}

function buildCodeBlockStyles(p: string): string {
	return `
.${p}code-block-error {
	padding: 8px 12px;
	border-left: 3px solid var(--text-error);
	background: var(--background-secondary);
	border-radius: var(--radius-s);
	font-size: var(--font-smaller);
}
.${p}code-block-error-title {
	margin: 0 0 4px;
	font-weight: 600;
	color: var(--text-error);
}
.${p}code-block-error-detail {
	margin: 0;
	font-family: var(--font-monospace);
	color: var(--text-muted);
	white-space: pre-wrap;
	word-break: break-word;
}
.${p}code-block-error-actions {
	margin-top: 8px;
}`;
}

/** Default rendering for a code block whose body is not valid JSON or fails its schema. */
export const CodeBlockError = memo(function CodeBlockError({ fence, failure }: CodeBlockErrorProps) {
	const { cls, tid } = useScopedStyles("code-block", buildCodeBlockStyles);
	return (
		<div className={cls("error")} data-testid={tid("error")} role="alert">
			<p className={cls("error-title")}>This {fence} block can't be read. Correct its contents to show it again.</p>
			<p className={cls("error-detail")}>{failure.error}</p>
		</div>
	);
});

/** Default recovery rendering when a code block's React subtree throws during render. */
export const CodeBlockRuntimeError = memo(function CodeBlockRuntimeError({
	fence,
	error,
	onRetry,
}: CodeBlockRuntimeErrorProps) {
	const { cls, tid } = useScopedStyles("code-block", buildCodeBlockStyles);
	return (
		<div className={cls("error")} data-testid={tid("runtime-error")} role="alert">
			<p className={cls("error-title")}>This {fence} block couldn't be rendered.</p>
			<p className={cls("error-detail")}>{formatBoundaryError(error)}</p>
			<div className={cls("error-actions")}>
				<Button onClick={onRetry} testId={tid("runtime-error-retry")}>
					Retry
				</Button>
			</div>
		</div>
	);
});
