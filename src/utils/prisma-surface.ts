const SURFACE_ATTR = "data-prisma-surface";

/**
 * Marks a container Prisma renders into but does not style with a `prisma-`
 * class (its settings tab lives in Obsidian's own settings pane), so the fields
 * inside still count as Prisma's.
 */
export function markPrismaSurface(el: HTMLElement): void {
	el.setAttribute(SURFACE_ATTR, "");
}

/** Whether `el` sits in Prisma's own UI: a view, modal, control or marked container. */
export function isPrismaSurface(el: Element): boolean {
	return el.closest(`[class*="prisma-"], [${SURFACE_ATTR}]`) !== null;
}
