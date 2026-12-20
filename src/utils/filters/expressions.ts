import { canonicalizeRecordKeys, toCanonicalText } from "@real1ty/obsidian-plugins";

import type { SingleCalendarConfig } from "../../types/settings";

/**
 * Builds the color-rule expression that matches events whose category property
 * contains `category`, e.g. `Category.includes('Work')`.
 *
 * Backslashes and single quotes are escaped (backslash first, then quote) so the
 * value is a safe single-quoted string literal. This is the single source of
 * truth for the expression format — both the writer (color-rule creation/edit)
 * and the reader (category color resolution) call it so the equality-based rule
 * matching stays consistent.
 */
export function getCategoryExpression(category: string, categoryProp: string): string {
	const escapedCategory = category.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
	return `${categoryProp}.includes('${escapedCategory}')`;
}

/**
 * Matches the color rule that belongs to `category`. Compared in NFC, like the rule evaluator, so
 * a category shows its color in settings and statistics whenever its events do on the calendar.
 */
export function createCategoryRuleMatcher(
	category: string,
	categoryProp: string
): (rule: { expression: string }) => boolean {
	const expected = toCanonicalText(getCategoryExpression(category, categoryProp));
	return (rule) => toCanonicalText(rule.expression) === expected;
}

type ColorRules = SingleCalendarConfig["colorRules"];

// Canonical expression → color of the first enabled rule with it. Category colors are resolved
// for every category on each vault change, so the rules are canonicalized once per rules array
// instead of once per lookup. Settings updates replace the array, which retires its entry.
const categoryColorLookups = new WeakMap<ColorRules, ReadonlyMap<string, string>>();

function categoryColorLookup(colorRules: ColorRules): ReadonlyMap<string, string> {
	let lookup = categoryColorLookups.get(colorRules);
	if (!lookup) {
		const byExpression = new Map<string, string>();
		for (const rule of colorRules) {
			const expression = toCanonicalText(rule.expression);
			if (rule.enabled && !byExpression.has(expression)) byExpression.set(expression, rule.color);
		}
		lookup = byExpression;
		categoryColorLookups.set(colorRules, lookup);
	}
	return lookup;
}

export function resolveCategoryColor(
	category: string,
	settings: Pick<SingleCalendarConfig, "categoryProp" | "colorRules" | "defaultNodeColor">
): string {
	const { categoryProp, colorRules, defaultNodeColor } = settings;
	if (!categoryProp) return defaultNodeColor;
	const expression = toCanonicalText(getCategoryExpression(category, categoryProp));
	return categoryColorLookup(colorRules).get(expression) ?? defaultNodeColor;
}

// Cache for extractPropertiesFromExpressions results, keyed by joined expression strings.
// Color rules don't change between events, so we avoid re-running regex on every call.
const propertyExtractionCache = new Map<string, { arrayProperties: Set<string> }>();

/**
 * Clears the property extraction cache.
 * Call when color rules change (e.g., settings update).
 */
export function invalidatePropertyExtractionCache(): void {
	propertyExtractionCache.clear();
}

/**
 * Extracts property names from color rule expressions.
 * Identifies properties that are used with .includes() and need array defaults.
 * Results are cached by the set of expressions to avoid redundant regex work.
 */
function extractPropertiesFromExpressions(expressions: string[]): {
	arrayProperties: Set<string>;
} {
	const cacheKey = expressions.join("\0");
	const cached = propertyExtractionCache.get(cacheKey);
	if (cached) return cached;
	const arrayProperties = new Set<string>();

	for (const expression of expressions) {
		// Match patterns like "Property.includes(" or "Property?.includes(", with property names in
		// any script (`类别.includes('工作')`). The leading group stands in for `\b`, which only knows
		// ASCII letters, without a lookbehind (unsupported on older iOS).
		const includesPattern = /(?:^|[^\p{L}\p{M}\p{N}_$.])([\p{L}_$][\p{L}\p{M}\p{N}_$]*)\??\.includes\(/gu;
		for (const match of toCanonicalText(expression).matchAll(includesPattern)) {
			const propName = match[1];
			// Skip JavaScript built-in methods
			if (propName !== "Array" && propName !== "String") {
				arrayProperties.add(propName);
			}
		}
	}

	const result = { arrayProperties };
	propertyExtractionCache.set(cacheKey, result);
	return result;
}

/**
 * Normalizes frontmatter for rule evaluation (color rules, icon rules, etc.) by ensuring
 * properties used with `.includes()` exist as arrays so missing/null/scalar-string values
 * do not throw or perform substring matching at evaluation time.
 */
export function normalizeFrontmatterForRuleEvaluation(
	frontmatter: Record<string, unknown>,
	rules: Array<{ expression: string; enabled: boolean }>
): Record<string, unknown> {
	const enabledExpressions = rules.filter((rule) => rule.enabled).map((rule) => rule.expression);
	if (enabledExpressions.length === 0) {
		return frontmatter;
	}

	const { arrayProperties } = extractPropertiesFromExpressions(enabledExpressions);

	// If no properties use .includes(), no normalization needed
	if (arrayProperties.size === 0) {
		return frontmatter;
	}

	const normalized = { ...canonicalizeRecordKeys(frontmatter) };

	// Ensure properties used with .includes() default to empty array
	// This prevents "Cannot read properties of undefined (reading 'includes')" errors
	// Also handle null/undefined values by converting them to empty arrays
	for (const propName of arrayProperties) {
		const value = normalized[propName];
		if (!(propName in normalized) || value === null || value === undefined) {
			normalized[propName] = [];
		} else if (typeof value === "string") {
			// Wrap strings in arrays so .includes() does exact element matching
			// instead of substring matching (e.g., "Productivity".includes("Prod") → true,
			// but ["Productivity"].includes("Prod") → false)
			normalized[propName] = [value];
		}
	}

	return normalized;
}

/**
 * Alias kept for existing color-rule callers; delegates to {@link normalizeFrontmatterForRuleEvaluation}.
 */
export function normalizeFrontmatterForColorEvaluation(
	frontmatter: Record<string, unknown>,
	colorRules: Array<{ expression: string; enabled: boolean }>
): Record<string, unknown> {
	return normalizeFrontmatterForRuleEvaluation(frontmatter, colorRules);
}
