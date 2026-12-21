const DEFAULT_FRAME_BUDGET_MS = 50;
const DEFAULT_INITIAL_BATCH_SIZE = 25;
/**
 * However slow a batch is, the work is never cut finer than this. Most surfaces
 * pay a fixed price per batch (a render, a layout), so ever smaller batches
 * would only make the whole thing slower.
 */
const MAX_BATCHES = 50;
/** One slow or fast batch may not swing the next one further than this. */
const MAX_BATCH_GROWTH = 2;
const MAX_BATCH_SHRINK = 4;
/** A hidden window paints no frames, so the work must not wait for one. */
const HIDDEN_WINDOW_FALLBACK_MS = 250;

export interface RunProgress {
	done: number;
	total: number;
}

export interface RunProgressivelyOptions<T> {
	/** Does the work for one batch, synchronously. */
	apply: (batch: readonly T[]) => void;
	/** Aborting stops before the next batch; what was already applied stays applied. */
	signal?: AbortSignal;
	/** Called with `done: 0` up front, then after every batch. */
	onProgress?: (progress: RunProgress) => void;
	/** While true, no batch is applied (e.g. the user is mid-drag). Re-checked every frame. */
	isPaused?: () => boolean;
	/** How long one batch, its layout and its paint may take together. */
	frameBudgetMs?: number;
	initialBatchSize?: number;
}

/**
 * Resolves once the browser has painted and handled any waiting input: the
 * timer task queued inside the frame callback runs after both.
 */
export function nextPaint(): Promise<void> {
	return new Promise<void>((resolve) => {
		const fallback = window.setTimeout(resolve, HIDDEN_WINDOW_FALLBACK_MS);
		window.requestAnimationFrame(() => {
			window.setTimeout(() => {
				window.clearTimeout(fallback);
				resolve();
			}, 0);
		});
	});
}

function nextBatchSize(current: number, elapsedMs: number, budgetMs: number, smallest: number): number {
	const ideal = current * (budgetMs / Math.max(elapsedMs, 1));
	const bounded = Math.min(current * MAX_BATCH_GROWTH, Math.max(current / MAX_BATCH_SHRINK, ideal));
	return Math.max(smallest, Math.round(bounded));
}

/**
 * Works through `items` in batches, letting the window paint and take input
 * between them, so long UI work fills in visibly and can be abandoned halfway.
 * Yields before the first batch too: whatever the caller just rendered (an empty
 * grid) is on screen before the work starts.
 *
 * Returns false when aborted. See [[knowledge-progressive-loading]].
 */
export async function runProgressively<T>(items: readonly T[], options: RunProgressivelyOptions<T>): Promise<boolean> {
	const { apply, signal, onProgress, isPaused, frameBudgetMs = DEFAULT_FRAME_BUDGET_MS } = options;
	const total = items.length;
	const smallest = Math.ceil(total / MAX_BATCHES);
	let batchSize = Math.max(smallest, options.initialBatchSize ?? DEFAULT_INITIAL_BATCH_SIZE);
	let done = 0;

	if (signal?.aborted) return false;
	onProgress?.({ done, total });
	await nextPaint();

	while (done < total) {
		if (signal?.aborted) return false;
		if (isPaused?.()) {
			await nextPaint();
			continue;
		}

		const startedAt = performance.now();
		const batch = items.slice(done, done + batchSize);
		apply(batch);
		done += batch.length;
		onProgress?.({ done, total });

		// Measured across the paint: the browser's layout of a batch often costs
		// more than applying it.
		await nextPaint();
		batchSize = nextBatchSize(batchSize, performance.now() - startedAt, frameBudgetMs, smallest);
	}
	return !signal?.aborted;
}
