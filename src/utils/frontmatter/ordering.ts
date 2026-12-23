import {
	enforcePropertyOrder,
	mergePropertyOrder,
	resolveOrderedPropertyNames,
	toSafeString,
} from "@real1ty/obsidian-plugins";

import type { Frontmatter, SingleCalendarConfig } from "../../types";
import { DEFAULT_PROPERTY_ORDER } from "../../types/event-metadata";

/**
 * Resolves the calendar's configured property order (settings keys, merged with the
 * semantic default for forward compatibility) to actual frontmatter property names.
 */
export const getOrderedPropertyNames = (settings: SingleCalendarConfig): string[] =>
	resolveOrderedPropertyNames(
		mergePropertyOrder(settings.propertyOrder, DEFAULT_PROPERTY_ORDER),
		(key) => toSafeString(settings[key as keyof SingleCalendarConfig]) ?? undefined
	);

/**
 * Regroups Prisma-owned keys of `fm` into the configured deterministic order
 * (foreign keys untouched). Returns true when the key order changed.
 */
export const enforceEventPropertyOrder = (fm: Frontmatter, settings: SingleCalendarConfig): boolean =>
	enforcePropertyOrder(fm, getOrderedPropertyNames(settings));
