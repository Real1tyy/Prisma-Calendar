interface KeptScroller {
	el: HTMLElement;
	wanted: number;
	/** Where this keeper last saw or left the scroller; anything else is the user's doing. */
	last: number;
	released: boolean;
}

const SCROLL_TOLERANCE_PX = 1;

/**
 * Holds scroll positions steady while the content underneath is cleared and
 * filled again, until the user scrolls, from which point their position wins.
 */
export class ScrollKeeper {
	private readonly scrollers: KeptScroller[];

	constructor(elements: ReadonlyArray<Element | null>) {
		this.scrollers = elements
			.filter((el): el is HTMLElement => el !== null)
			.map((el) => ({ el, wanted: el.scrollTop, last: el.scrollTop, released: false }));
	}

	/** Accepts the position shrinking content just forced, so it isn't taken for the user's. */
	settle(): void {
		for (const scroller of this.scrollers) scroller.last = scroller.el.scrollTop;
	}

	/** Moves back towards the kept position, as far as the content now allows. */
	restore(): void {
		for (const scroller of this.scrollers) {
			if (scroller.released) continue;
			if (Math.abs(scroller.el.scrollTop - scroller.last) > SCROLL_TOLERANCE_PX) {
				scroller.released = true;
				continue;
			}
			scroller.el.scrollTop = scroller.wanted;
			scroller.last = scroller.el.scrollTop;
		}
	}
}
