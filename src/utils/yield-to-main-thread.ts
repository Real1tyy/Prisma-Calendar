/** Gives the browser a turn to paint and handle input before long-running work continues. */
export async function yieldToMainThread(): Promise<void> {
	if ("scheduler" in window && window.scheduler) {
		const scheduler = window.scheduler as { yield?: () => Promise<void> };
		if (scheduler.yield) {
			await scheduler.yield();
			return;
		}
	}
	await new Promise((resolve) => window.setTimeout(resolve, 0));
}
