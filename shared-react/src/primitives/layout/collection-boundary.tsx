import type { ReactNode } from "react";

export interface CollectionBoundaryProps<T> {
	items: readonly T[];
	/** Class of the wrapper; the default empty paragraph gets `${className}-empty`. */
	className: string;
	/** Test id of the wrapper; the default empty paragraph gets `${testId}-empty`. */
	testId?: string | undefined;
	/** Text of the default empty paragraph. Ignored when `renderEmpty` is given. */
	emptyText?: string | undefined;
	/** Full override of the empty state, rendered inside the wrapper. */
	renderEmpty?: (() => ReactNode) | undefined;
	/** Renders the non-empty collection, inside the wrapper. */
	children: (items: readonly T[]) => ReactNode;
}

const DEFAULT_EMPTY_TEXT = "Nothing to show";

/**
 * The empty-vs-filled switch every list-shaped view repeats, in one place — the way
 * `<Suspense>` owns the loading branch. The wrapper element is identical in both states,
 * so selectors and styles keyed on it never depend on whether the list is empty.
 */
export function CollectionBoundary<T>({
	items,
	className,
	testId,
	emptyText = DEFAULT_EMPTY_TEXT,
	renderEmpty,
	children,
}: CollectionBoundaryProps<T>) {
	const isEmpty = items.length === 0;
	return (
		<div className={className} data-testid={testId}>
			{!isEmpty
				? children(items)
				: (renderEmpty?.() ?? (
						<p className={`${className}-empty`} data-testid={testId ? `${testId}-empty` : undefined}>
							{emptyText}
						</p>
					))}
		</div>
	);
}
