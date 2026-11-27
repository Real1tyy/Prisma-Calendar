import { BaseEvaluator, type BaseRule } from "./base";

export interface IconRule extends BaseRule {
	icon: string;
}

/**
 * Evaluator for determining an event icon from ordered frontmatter rules.
 * Extends BaseEvaluator so icon rules share the same safe AST parser and
 * reactive settings subscription as color rules.
 */
export class IconEvaluator<TSettings extends { iconRules: IconRule[] }> extends BaseEvaluator<IconRule, TSettings> {
	protected extractRules(settings: TSettings): IconRule[] {
		return settings.iconRules;
	}

	/**
	 * Evaluates enabled rules in order and returns the trimmed non-empty icon of
	 * the first matching rule, or undefined when no enabled rule matches.
	 */
	evaluateIcon(frontmatter: Record<string, unknown>): string | undefined {
		for (const rule of this.rules) {
			const icon = rule.icon.trim();
			if (!rule.enabled || !icon) {
				continue;
			}
			if (this.isTruthy(this.evaluateRule(rule, frontmatter))) {
				return icon;
			}
		}
		return undefined;
	}
}
