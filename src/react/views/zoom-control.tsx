import { useExternalSnapshot, useSchemaField, type SnapshotSubscribable } from "@real1ty/obsidian-plugins-react";
import { Menu } from "obsidian";
import { memo, useCallback, useEffect, useRef } from "react";

import type { CalendarSettingsStore } from "../../core/settings-store";
import {
	markTouchAsScroll,
	pinchZoomDirection,
	stepZoomLevel,
	touchDistance,
	type ZoomDirection,
} from "../../utils/calendar/zoom";

interface ZoomControlProps {
	settingsStore: CalendarSettingsStore;
	viewType$: SnapshotSubscribable<string>;
	container: HTMLElement;
	viewContainerEl: HTMLElement;
	hostButton: HTMLButtonElement;
	onZoomChange?: () => void;
	/** True while an event drag or resize is running; a pinch then leaves it alone. */
	isInteractionActive?: () => boolean;
}

export const ZoomControl = memo(function ZoomControl({
	settingsStore,
	viewType$,
	container,
	viewContainerEl,
	hostButton,
	onZoomChange,
	isInteractionActive,
}: ZoomControlProps) {
	const [slotDurationMinutes] = useSchemaField(settingsStore, "slotDurationMinutes");
	const viewType = useExternalSnapshot(viewType$);
	const isTimeGridView = viewType.includes("timeGrid");

	const setZoom = useCallback(
		(level: number, focalClientY?: number) => {
			if (level === settingsStore.currentSettings.slotDurationMinutes) return;
			const captured = captureScrollAnchor(viewContainerEl, focalClientY);
			void settingsStore.updateSettings((s) => ({ ...s, slotDurationMinutes: level }));
			if (captured) {
				window.requestAnimationFrame(() => restoreScrollAnchor(captured, viewContainerEl));
			}
			onZoomChange?.();
		},
		[settingsStore, viewContainerEl, onZoomChange]
	);

	// Gesture handlers read from the store directly (always fresh). React refs only
	// update on commit, leaving rapid back-to-back events with a stale closure.
	const setZoomRef = useRef(setZoom);
	setZoomRef.current = setZoom;
	const isInteractionActiveRef = useRef(isInteractionActive);
	isInteractionActiveRef.current = isInteractionActive;

	useEffect(() => {
		const isTimeGrid = (): boolean => viewType$.getValue().includes("timeGrid");

		const stepZoom = (direction: ZoomDirection, focalClientY?: number): void => {
			const current = settingsStore.currentSettings;
			const level = stepZoomLevel(current.zoomLevels, current.slotDurationMinutes, direction);
			if (level !== null) setZoomRef.current(level, focalClientY);
		};

		const wheelListener = (e: WheelEvent) => {
			if (!e.ctrlKey || !isTimeGrid()) return;
			e.preventDefault();
			e.stopPropagation();
			stepZoom(e.deltaY > 0 ? 1 : -1);
		};

		// Each step re-anchors the distance, so one long spread walks several
		// levels instead of jumping straight to the end of the list.
		let pinchAnchorDistance: number | null = null;
		// A zoom step re-renders the slots, detaching the elements the fingers
		// landed on; their later touch events then never bubble to `container`.
		// Listening on the touch targets themselves keeps the gesture alive, the
		// same retention FullCalendar and the drag edge-scroll use.
		let pinchTargets: EventTarget[] = [];
		let lastHandledMove: TouchEvent | null = null;

		const endPinch = (): void => {
			pinchAnchorDistance = null;
			for (const target of pinchTargets) {
				target.removeEventListener("touchmove", touchMoveListener);
				target.removeEventListener("touchend", touchEndListener);
				target.removeEventListener("touchcancel", touchEndListener);
			}
			pinchTargets = [];
		};

		const touchStartListener = (e: TouchEvent) => {
			endPinch();
			if (e.touches.length !== 2 || !isTimeGrid()) return;
			// A second finger on a drag already under way must not re-render the grid under it.
			if (isInteractionActiveRef.current?.()) return;
			markTouchAsScroll(container.ownerDocument.defaultView ?? window);
			pinchAnchorDistance = touchDistance(e.touches[0], e.touches[1]);
			pinchTargets = [...new Set([e.touches[0].target, e.touches[1].target])];
			for (const target of pinchTargets) {
				target.addEventListener("touchmove", touchMoveListener, { passive: false });
				target.addEventListener("touchend", touchEndListener, { passive: true });
				target.addEventListener("touchcancel", touchEndListener, { passive: true });
			}
		};

		function touchMoveListener(event: Event): void {
			const e = event as TouchEvent;
			// Bubbles through every bound target that is an ancestor of another.
			if (e === lastHandledMove) return;
			lastHandledMove = e;
			if (pinchAnchorDistance === null || e.touches.length !== 2) return;
			// Owns the gesture: without this the webview also scrolls or zooms the page.
			e.preventDefault();
			const a = e.touches[0];
			const b = e.touches[1];
			const distance = touchDistance(a, b);
			const direction = pinchZoomDirection(pinchAnchorDistance, distance);
			if (direction === 0) return;
			pinchAnchorDistance = distance;
			stepZoom(direction, (a.clientY + b.clientY) / 2);
		}

		function touchEndListener(event: Event): void {
			if ((event as TouchEvent).touches.length < 2) endPinch();
		}

		container.addEventListener("wheel", wheelListener, { passive: false });
		container.addEventListener("touchstart", touchStartListener, { passive: true });
		return () => {
			endPinch();
			container.removeEventListener("wheel", wheelListener);
			container.removeEventListener("touchstart", touchStartListener);
		};
	}, [container, settingsStore, viewType$]);

	const openMenu = useCallback(
		(e: MouseEvent) => {
			const current = settingsStore.currentSettings;
			const menu = new Menu();
			current.zoomLevels.forEach((level) => {
				menu.addItem((item) =>
					item
						.setTitle(`${level} min`)
						.setIcon(level === current.slotDurationMinutes ? "check" : "")
						.onClick(() => setZoom(level))
				);
			});
			const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
			menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
		},
		[settingsStore, setZoom]
	);

	// Wire the FullCalendar host button as the real interactive element. Using
	// the host directly avoids a button-in-button DOM (invalid HTML) and lets us
	// inherit `.fc-button.fc-button-primary` chrome without CSS resets.
	useEffect(() => {
		hostButton.addEventListener("click", openMenu);
		hostButton.setAttribute("aria-label", "Zoom level");
		return () => {
			hostButton.removeEventListener("click", openMenu);
			hostButton.removeAttribute("aria-label");
		};
	}, [hostButton, openMenu]);

	if (!isTimeGridView) return null;

	return <span>{`Zoom: ${slotDurationMinutes}min`}</span>;
});

interface ScrollAnchor {
	scrollable: HTMLElement;
	/** Fraction of the slots table under the focal line. */
	slotsRatio: number;
	/** Focal line's offset from the top of the scrollable viewport. */
	viewportOffset: number;
}

/** Anchors on `focalClientY` (a pinch midpoint) or, without one, the viewport centre. */
function captureScrollAnchor(viewContainerEl: HTMLElement, focalClientY?: number): ScrollAnchor | null {
	const scrollable =
		viewContainerEl.querySelector<HTMLElement>(".prisma-tab-content") ??
		viewContainerEl.querySelector<HTMLElement>(".view-content");
	const slotsTable = viewContainerEl.querySelector<HTMLElement>(".fc-timegrid-slots");
	if (!scrollable || !slotsTable) return null;

	const slotsRect = slotsTable.getBoundingClientRect();
	const scrollableRect = scrollable.getBoundingClientRect();
	const focalY = focalClientY ?? scrollableRect.top + scrollableRect.height / 2;
	const slotsRatio = (focalY - slotsRect.top) / slotsRect.height;
	return { scrollable, slotsRatio, viewportOffset: focalY - scrollableRect.top };
}

function restoreScrollAnchor(
	{ scrollable, slotsRatio, viewportOffset }: ScrollAnchor,
	viewContainerEl: HTMLElement
): void {
	const newSlotsTable = viewContainerEl.querySelector(".fc-timegrid-slots");
	if (!newSlotsTable) return;

	const newSlotsRect = newSlotsTable.getBoundingClientRect();
	const newScrollableRect = scrollable.getBoundingClientRect();
	const targetSlotsY = slotsRatio * newSlotsRect.height;
	const slotsOffsetFromScrollable = newSlotsRect.top - newScrollableRect.top + scrollable.scrollTop;
	scrollable.scrollTop = slotsOffsetFromScrollable + targetSlotsY - viewportOffset;
}
