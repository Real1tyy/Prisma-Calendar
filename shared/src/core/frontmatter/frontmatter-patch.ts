import { deepEqualJsonLike } from "../../utils/deep-equal";
import { compareFrontmatter, type Frontmatter } from "./frontmatter-diff";
import { enforcePropertyOrder } from "./property-order";

type FieldChange = { key: string; present: false } | { key: string; present: true; value: unknown };

export function customFrontmatter<T>(values: Record<string, T>, reserved: ReadonlySet<string>): Record<string, T> {
	return Object.fromEntries(Object.entries(values).filter(([key]) => !reserved.has(key)));
}

/** [[knowledge-frontmatter-patch-dsl]]: a patch owns changes, never an entire note snapshot. */
export class FrontmatterPatch {
	private constructor(
		private readonly resolve: (current: Frontmatter) => FieldChange[],
		private readonly keyOrder?: readonly string[]
	) {}

	static fields(values: Frontmatter, remove: Iterable<string> = []): FrontmatterPatch {
		const captured = structuredClone(values);
		const changes = new Map<string, FieldChange>();
		for (const [key, value] of Object.entries(captured)) changes.set(key, { key, present: true, value });
		for (const key of remove) changes.set(key, { key, present: false });
		return new FrontmatterPatch(() => [...changes.values()]);
	}

	static fromForm(baseline: Frontmatter, submitted: Frontmatter): FrontmatterPatch {
		const changes = compareFrontmatter(baseline, submitted).changes.map(
			({ key }): FieldChange =>
				Object.hasOwn(submitted, key)
					? { key, present: true, value: structuredClone(submitted[key]) }
					: { key, present: false }
		);
		return new FrontmatterPatch(() => changes);
	}

	static custom(values: Frontmatter, originalKeys: Iterable<string>, reserved: ReadonlySet<string>): FrontmatterPatch {
		return FrontmatterPatch.fields(
			customFrontmatter(values, reserved),
			[...originalKeys].filter((key) => !reserved.has(key) && !Object.hasOwn(values, key))
		);
	}

	static owned(keys: Iterable<string>, update: (draft: Frontmatter) => void): FrontmatterPatch {
		const owned = new Set(keys);
		return new FrontmatterPatch((current) => {
			const draft = structuredClone(current);
			const result: unknown = update(draft);
			if (result !== undefined) {
				if (result instanceof Promise) void result.catch(() => {});
				throw new Error("FrontmatterPatch calculations must be synchronous and return no value");
			}
			const changes = compareFrontmatter(current, draft).changes;
			for (const { key } of changes) {
				if (!owned.has(key)) throw new Error(`FrontmatterPatch cannot change unowned field: ${key}`);
			}
			return changes.map(
				({ key }): FieldChange =>
					Object.hasOwn(draft, key) ? { key, present: true, value: draft[key] } : { key, present: false }
			);
		});
	}

	ordered(keys: readonly string[]): FrontmatterPatch {
		return new FrontmatterPatch(this.resolve, [...keys]);
	}

	applyTo(current: Frontmatter): FrontmatterPatch {
		const originalOrder = this.keyOrder ? Object.keys(current) : undefined;
		// Resolve and clone every value before touching disk's object: a bad ownership
		// declaration, throwing callback or uncloneable value must leave it untouched.
		const changes = structuredClone(this.resolve(current));
		const inverse: FieldChange[] = [];
		for (const change of changes) {
			const present = Object.hasOwn(current, change.key);
			if (change.present === present && (!change.present || deepEqualJsonLike(current[change.key], change.value))) {
				continue;
			}
			inverse.push(
				present
					? { key: change.key, present: true, value: structuredClone(current[change.key]) }
					: { key: change.key, present: false }
			);
		}
		for (const change of changes) {
			if (change.present) {
				Object.defineProperty(current, change.key, {
					value: change.value,
					writable: true,
					enumerable: true,
					configurable: true,
				});
			} else Reflect.deleteProperty(current, change.key);
		}
		if (this.keyOrder) {
			const known = new Set(this.keyOrder);
			enforcePropertyOrder(current, [...this.keyOrder, ...Object.keys(current).filter((key) => !known.has(key))]);
		}
		return new FrontmatterPatch(() => inverse, originalOrder);
	}
}
