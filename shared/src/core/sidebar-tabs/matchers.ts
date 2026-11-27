import type { SidebarTabContext, SidebarTabMatcher } from "./types";

/** A literal, or a getter read at evaluation time so a settings change applies on the next pass. */
export type ValueOrGetter<T> = T | (() => T);

function read<T>(value: ValueOrGetter<T>): T {
	return typeof value === "function" ? (value as () => T)() : value;
}

function normalizeFolder(path: string): string {
	return path.trim().replace(/^\/+|\/+$/g, "");
}

/** The main-area view is one of `types` (e.g. a plugin's calendar view, `"markdown"`). */
export function viewType(...types: string[]): SidebarTabMatcher {
	return (ctx) => ctx.viewType !== null && types.includes(ctx.viewType);
}

/**
 * The open file is inside `folder`, at any depth. Folder-boundary aware:
 * `Events` matches `Events/a.md` but not `Events Archive/a.md`. The vault root
 * (`""` or `"/"`) matches every file.
 */
export function inFolder(folder: ValueOrGetter<string>): SidebarTabMatcher {
	return (ctx) => {
		if (!ctx.file) return false;
		const root = normalizeFolder(read(folder));
		return root === "" || ctx.file.path.startsWith(`${root}/`);
	};
}

/** The open file is exactly `path` (vault-relative, extension included). */
export function filePath(path: ValueOrGetter<string>): SidebarTabMatcher {
	return (ctx) => ctx.file !== null && ctx.file.path === normalizeFolder(read(path));
}

/** The open file's name (`basename.ext`) is `name`. */
export function fileName(name: ValueOrGetter<string>): SidebarTabMatcher {
	return (ctx) => ctx.file !== null && ctx.file.name === read(name);
}

/** The open file's extension (without the dot, case-insensitive) is one of `extensions`. */
export function extension(...extensions: string[]): SidebarTabMatcher {
	const wanted = extensions.map((ext) => ext.replace(/^\./, "").toLowerCase());
	return (ctx) => ctx.file !== null && wanted.includes(ctx.file.extension.toLowerCase());
}

/**
 * The main-area view currently renders an element matching `selector` (and
 * `filter`, when given) — for tabs that belong to a component rather than a
 * view type or file, such as a Bases view or a code block embedded in a note.
 * The DOM changes without a workspace event, so the component calls the tab's
 * `refresh()` when it mounts and unmounts.
 */
export function renders(selector: string, filter?: (el: Element) => boolean): SidebarTabMatcher {
	return (ctx) => {
		const found = ctx.view?.containerEl.querySelectorAll(selector) ?? [];
		return filter ? Array.from(found).some(filter) : found.length > 0;
	};
}

/** Escape hatch: any predicate over the context. */
export function matches(predicate: (ctx: SidebarTabContext) => boolean): SidebarTabMatcher {
	return predicate;
}

export function allOf(...matchers: SidebarTabMatcher[]): SidebarTabMatcher {
	return (ctx) => matchers.every((m) => m(ctx));
}

export function anyOf(...matchers: SidebarTabMatcher[]): SidebarTabMatcher {
	return (ctx) => matchers.some((m) => m(ctx));
}

export function not(matcher: SidebarTabMatcher): SidebarTabMatcher {
	return (ctx) => !matcher(ctx);
}
