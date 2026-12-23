import { useEffect, useRef, useState, type RefObject } from "react";

import { hideDragMirrors } from "../../../components/views/shared-calendar-options";
import { isPointInsideVisibleElement } from "../../../utils/dom-utils";
import { isInPhoneSidebarView, phoneSidebarShift } from "../../../utils/phone-sidebar-view";
import { encodeGroupValue, findUntrackedGroupAt, type UntrackedGroupValue } from "../../../utils/untracked-groups";

/** Pointer travel before a press on a row counts as a drag rather than a click. */
const DRAG_THRESHOLD_PX = 5;

/** Popout windows have their own `Element`, so prefer Obsidian's cross-window `instanceOf`. */
function asElement(target: EventTarget | null): Element | null {
	if (!target) return null;
	const node = target as Partial<Node>;
	if (typeof node.instanceOf === "function") return node.instanceOf(Element) ? (target as Element) : null;
	return typeof (target as Partial<Element>).closest === "function" ? (target as Element) : null;
}

export interface UntrackedGroupDragOptions {
	rowSelector: string;
	enabled: boolean;
	onDrop: (filePath: string, value: UntrackedGroupValue) => void;
	/** A calendar block is being carried, so the group under it is highlighted too. */
	calendarDragActive: boolean;
	/** FullCalendar has picked the row up: what tells a touch drag from a touch scroll. */
	isRowPickedUp: () => boolean;
	/** Where the carried block's touch events go once FullCalendar has re-rendered it out of the document. */
	getCalendarDragTarget: () => EventTarget | null;
}

/**
 * Drag a row onto another group inside the panel. Rows are also FullCalendar
 * `Draggable`s (for dropping onto the calendar), so this listens to the same
 * gesture at the document level and acts only when the release lands on a
 * group inside `panelRef` that is not the row's own. Returns the encoded group
 * currently under the pointer, for highlighting — also while
 * `calendarDragActive` says a calendar block is being carried over the panel.
 *
 * Documents are looked up per gesture: on a phone, Obsidian can move the drawer
 * into its own web view after the panel mounted. There the browser may also
 * cancel the pointer stream of a live drag, so a picked-up row is followed
 * through its touch events as well.
 * See [[spec-untracked-events-grouped-by-property]] and
 * [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
export function useUntrackedGroupDrag(
	panelRef: RefObject<HTMLElement | null>,
	options: UntrackedGroupDragOptions
): string | undefined {
	const { rowSelector, enabled, calendarDragActive } = options;
	const [hovered, setHovered] = useState<string | undefined>(undefined);
	const optionsRef = useRef(options);
	useEffect(() => {
		optionsRef.current = options;
	});

	// The drop itself is the calendar bridge's job. Touch moves are read too: a
	// touch drag's pointer stream is cancelled once FullCalendar takes the gesture.
	useEffect(() => {
		const panel = panelRef.current;
		if (!panel || !enabled || !calendarDragActive) return;
		// The gesture belongs to the calendar's document, not a phone sidebar view's.
		const source = isInPhoneSidebarView(panel) ? window.document : panel.ownerDocument;
		const follow = (x: number, y: number): void => {
			const target = findUntrackedGroupAt(panel.ownerDocument, panel, x + phoneSidebarShift(panel), y);
			setHovered(target ? encodeGroupValue(target.value) : undefined);
		};
		const onPointerMove = (e: PointerEvent): void => follow(e.clientX, e.clientY);
		const onTouchMove = (event: Event): void => {
			const e = event as TouchEvent;
			if (e.touches.length > 0) follow(e.touches[0].clientX, e.touches[0].clientY);
		};
		source.addEventListener("pointermove", onPointerMove, true);
		source.addEventListener("touchmove", onTouchMove, { capture: true, passive: true });
		const touchTarget = optionsRef.current.getCalendarDragTarget();
		touchTarget?.addEventListener("touchmove", onTouchMove, { passive: true });
		return () => {
			source.removeEventListener("pointermove", onPointerMove, true);
			source.removeEventListener("touchmove", onTouchMove, true);
			touchTarget?.removeEventListener("touchmove", onTouchMove);
			setHovered(undefined);
		};
	}, [panelRef, enabled, calendarDragActive]);

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel || !enabled) return;
		let endGesture: (() => void) | null = null;

		const follow = (filePath: string, startX: number, startY: number): void => {
			const doc = panel.ownerDocument;
			const groupAt = (x: number, y: number): string | undefined => {
				const target = findUntrackedGroupAt(doc, panel, x, y);
				return target ? encodeGroupValue(target.value) : undefined;
			};
			const from = groupAt(startX, startY);
			const listeners = new AbortController();
			let moved = false;

			const end = (): void => {
				endGesture = null;
				listeners.abort();
				setHovered(undefined);
			};
			const move = (x: number, y: number): void => {
				if (!moved && Math.hypot(x - startX, y - startY) < DRAG_THRESHOLD_PX) return;
				moved = true;
				setHovered(groupAt(x, y));
			};
			const release = (x: number, y: number): void => {
				end();
				if (!moved) return;
				const target = findUntrackedGroupAt(doc, panel, x, y);
				if (target || isPointInsideVisibleElement(x, y, panel)) {
					// ExternalDraggable runs with revertDuration = 0, so hiding the mirror
					// here avoids a visible clone lingering/snapping while FC cleans up.
					hideDragMirrors(doc, true);
				}
				if (!target || encodeGroupValue(target.value) === from) return;
				optionsRef.current.onDrop(filePath, target.value);
			};
			// A touch the browser takes over for scrolling is cancelled too; left
			// armed, the next unrelated tap would complete the drop.
			const cancel = (): void => {
				if (!optionsRef.current.isRowPickedUp()) end();
			};

			endGesture = end;
			const capture = { capture: true, signal: listeners.signal };
			doc.addEventListener("pointermove", (e) => move(e.clientX, e.clientY), capture);
			doc.addEventListener("pointerup", (e) => release(e.clientX, e.clientY), capture);
			doc.addEventListener("pointercancel", cancel, capture);
			doc.addEventListener(
				"touchmove",
				(e) => {
					if (e.touches.length > 0 && optionsRef.current.isRowPickedUp()) {
						move(e.touches[0].clientX, e.touches[0].clientY);
					}
				},
				{ ...capture, passive: true }
			);
			doc.addEventListener(
				"touchend",
				(e) => {
					if (e.changedTouches.length > 0 && optionsRef.current.isRowPickedUp()) {
						release(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
					} else {
						end();
					}
				},
				capture
			);
			doc.addEventListener("touchcancel", end, capture);
		};

		const onPointerDown = (e: PointerEvent): void => {
			endGesture?.();
			const filePath = asElement(e.target)?.closest(rowSelector)?.getAttribute("data-file-path");
			if (filePath) follow(filePath, e.clientX, e.clientY);
		};

		panel.addEventListener("pointerdown", onPointerDown, true);
		return () => {
			endGesture?.();
			panel.removeEventListener("pointerdown", onPointerDown, true);
		};
	}, [panelRef, rowSelector, enabled]);

	return hovered;
}
