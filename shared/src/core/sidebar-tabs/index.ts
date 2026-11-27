// Namespaced: bare `not` / `extension` / `filePath` would collide in consumers.
export * as sidebarTabRules from "./matchers";
export type { ValueOrGetter } from "./matchers";
export { planSidebarTab } from "./plan";
export type { SidebarTabAction, SidebarTabPlanInput } from "./plan";
export { SidebarTabRegistry } from "./registry";
export type * from "./types";
