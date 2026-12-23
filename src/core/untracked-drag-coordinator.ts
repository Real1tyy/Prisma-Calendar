import type { SidebarTabHandle } from "@real1ty/obsidian-plugins";
import { BehaviorSubject } from "rxjs";

/** How long a drag stays from paging the week after the sidebar collapsed out from under it. */
export const SIDEBAR_COLLAPSE_GRACE_MS = 3000;

export interface ExternalUntrackedDrag {
	/** The dragged row or group header — touch events keep targeting it while the sidebar is collapsed. */
	sourceEl: Element;
}

/**
 * Per-calendar, in-memory glue between the untracked sidebar panel and the
 * Calendar tab during drags: the mobile Lock, the row drag in flight out of the
 * sidebar, and the grace window after the sidebar auto-collapsed under it.
 * Nothing here is persisted — the Lock is deliberately a session flag.
 * See [[spec-untracked-sidebar-mobile-drag-interaction]].
 */
export class UntrackedDragCoordinator {
	readonly locked$ = new BehaviorSubject(false);
	readonly externalDrag$ = new BehaviorSubject<ExternalUntrackedDrag | null>(null);
	/** A file-backed calendar block is being dragged — the panel highlights the group under it. */
	readonly calendarDrag$ = new BehaviorSubject(false);
	private graceUntilMs = 0;

	constructor(private readonly sidebar: () => SidebarTabHandle | null) {}

	get locked(): boolean {
		return this.locked$.value;
	}

	get graceUntil(): number {
		return this.graceUntilMs;
	}

	setLocked(locked: boolean): void {
		if (locked !== this.locked$.value) this.locked$.next(locked);
	}

	setCalendarDrag(active: boolean): void {
		if (active !== this.calendarDrag$.value) this.calendarDrag$.next(active);
	}

	startExternalDrag(sourceEl: Element): void {
		if (this.externalDrag$.value) return;
		this.externalDrag$.next({ sourceEl });
	}

	endExternalDrag(): void {
		this.graceUntilMs = 0;
		if (this.externalDrag$.value) this.externalDrag$.next(null);
	}

	beginGrace(now: number): void {
		this.graceUntilMs = now + SIDEBAR_COLLAPSE_GRACE_MS;
	}

	clearGrace(): void {
		this.graceUntilMs = 0;
	}

	revealSidebar(): void {
		void this.sidebar()?.focus({ takeFocus: false });
	}

	collapseSidebar(): void {
		this.sidebar()?.collapse();
	}

	destroy(): void {
		this.endExternalDrag();
		this.setCalendarDrag(false);
		this.locked$.complete();
		this.externalDrag$.complete();
		this.calendarDrag$.complete();
	}
}
