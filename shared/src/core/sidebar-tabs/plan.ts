import type { LeafLocation, SidebarSide } from "./types";

export type SidebarTabAction = "create" | "move" | "detach" | "keep" | "none";

export interface SidebarTabPlanInput {
	/** `when` matched and the tab is enabled. */
	matched: boolean;
	side: SidebarSide;
	/** Where the tab's leaf is now, or `null` with no leaf. */
	existing: LeafLocation | null;
	/** The user closed the tab during the current matching episode. */
	dismissed: boolean;
}

/**
 * The one decision the registry makes per tab per pass, kept pure so every
 * combination is table-testable without a workspace.
 *
 * A dismissed tab that somehow has a leaf again is kept: the user brought it
 * back, which ends the dismissal.
 */
export function planSidebarTab({ matched, side, existing, dismissed }: SidebarTabPlanInput): SidebarTabAction {
	if (!matched) return existing === null ? "none" : "detach";
	if (existing === null) return dismissed ? "none" : "create";
	if (dismissed) return "keep";
	return existing === side ? "keep" : "move";
}
