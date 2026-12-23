import { useEffect, useRef, useState, type RefObject } from "react";

import { hideDragMirrors } from "../../../components/views/shared-calendar-options";
import { isPointInsideVisibleElement } from "../../../utils/dom-utils";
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

interface PendingDrag {
	filePath: string;
	from: string | undefined;
	startX: number;
	startY: number;
	moved: boolean;
}

/**
 * Drag a row onto another group inside the panel. Rows are also FullCalendar
 * `Draggable`s (for dropping onto the calendar), so this listens to the same
 * gesture at the document level and acts only when the release lands on a
 * group inside `panelRef` that is not the row's own. Returns the encoded group
 * currently under the pointer, for highlighting — also while
 * `calendarDragActive` says a calendar block is being carried over the panel.
 * See [[spec-untracked-events-grouped-by-property]] and
 * [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
export function useUntrackedGroupDrag(
	panelRef: RefObject<HTMLElement | null>,
	rowSelector: string,
	enabled: boolean,
	onDrop: (filePath: string, value: UntrackedGroupValue) => void,
	calendarDragActive = false
): string | undefined {
	const [hovered, setHovered] = useState<string | undefined>(undefined);
	const onDropRef = useRef(onDrop);
	useEffect(() => {
		onDropRef.current = onDrop;
	});

	// A calendar block carried over the panel gets the same group highlight as a
	// row dragged inside it; the drop itself is the calendar bridge's job. Touch
	// moves are read too: a touch drag's pointer stream is cancelled once
	// FullCalendar takes the gesture.
	useEffect(() => {
		const panel = panelRef.current;
		if (!panel || !enabled || !calendarDragActive) return;
		const doc = panel.ownerDocument;
		const follow = (x: number, y: number): void => {
			const target = findUntrackedGroupAt(doc, panel, x, y);
			setHovered(target ? encodeGroupValue(target.value) : undefined);
		};
		const onPointerMove = (e: PointerEvent): void => follow(e.clientX, e.clientY);
		const onTouchMove = (e: TouchEvent): void => {
			if (e.touches.length > 0) follow(e.touches[0].clientX, e.touches[0].clientY);
		};
		doc.addEventListener("pointermove", onPointerMove, true);
		doc.addEventListener("touchmove", onTouchMove, { capture: true, passive: true });
		return () => {
			doc.removeEventListener("pointermove", onPointerMove, true);
			doc.removeEventListener("touchmove", onTouchMove, true);
			setHovered(undefined);
		};
	}, [panelRef, enabled, calendarDragActive]);

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel || !enabled) return;
		const doc = panel.ownerDocument;
		let drag: PendingDrag | null = null;

		const groupAt = (x: number, y: number) => findUntrackedGroupAt(doc, panel, x, y);

		const onPointerDown = (e: PointerEvent) => {
			const row = asElement(e.target)?.closest(rowSelector);
			const filePath = row?.getAttribute("data-file-path");
			if (!filePath) return;
			const from = groupAt(e.clientX, e.clientY);
			drag = {
				filePath,
				from: from ? encodeGroupValue(from.value) : undefined,
				startX: e.clientX,
				startY: e.clientY,
				moved: false,
			};
		};

		const onPointerMove = (e: PointerEvent) => {
			if (!drag) return;
			if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD_PX) return;
			drag.moved = true;
			const target = groupAt(e.clientX, e.clientY);
			setHovered(target ? encodeGroupValue(target.value) : undefined);
		};

		const onPointerUp = (e: PointerEvent) => {
			const current = drag;
			drag = null;
			setHovered(undefined);
			if (!current?.moved) return;
			const target = groupAt(e.clientX, e.clientY);
			if (target || isPointInsideVisibleElement(e.clientX, e.clientY, panel)) {
				// ExternalDraggable runs with revertDuration = 0, so hiding the mirror
				// here avoids a visible clone lingering/snapping while FC cleans up.
				hideDragMirrors(doc, true);
			}
			if (!target || encodeGroupValue(target.value) === current.from) return;
			onDropRef.current(current.filePath, target.value);
		};

		// A touch the browser takes over for scrolling ends in pointercancel, not
		// pointerup; left armed, the next unrelated tap would complete the drop.
		const onPointerCancel = () => {
			drag = null;
			setHovered(undefined);
		};

		panel.addEventListener("pointerdown", onPointerDown, true);
		doc.addEventListener("pointermove", onPointerMove, true);
		doc.addEventListener("pointerup", onPointerUp, true);
		doc.addEventListener("pointercancel", onPointerCancel, true);
		return () => {
			panel.removeEventListener("pointerdown", onPointerDown, true);
			doc.removeEventListener("pointermove", onPointerMove, true);
			doc.removeEventListener("pointerup", onPointerUp, true);
			doc.removeEventListener("pointercancel", onPointerCancel, true);
		};
	}, [panelRef, rowSelector, enabled]);

	return hovered;
}
