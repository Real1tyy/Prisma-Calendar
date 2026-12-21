import { deepEqualJsonLike } from "../../utils/deep-equal";
import { compareFrontmatter, type Frontmatter } from "./frontmatter-diff";
import { enforcePropertyOrder } from "./property-order";

type FieldChange = { key: string; present: false } | { key: string; present: true; value: unknown };

const patchState: unique symbol = Symbol("frontmatterPatch");

export type FrontmatterPatch = {
	readonly [patchState]: {
		readonly resolve: (current: Frontmatter) => FieldChange[];
		readonly keyOrder: readonly string[] | undefined;
	};
};

function createPatch(resolve: (current: Frontmatter) => FieldChange[], keyOrder?: readonly string[]): FrontmatterPatch {
	return Object.freeze({ [patchState]: Object.freeze({ resolve, keyOrder }) });
}

export function customFrontmatter<T>(values: Record<string, T>, reserved: ReadonlySet<string>): Record<string, T> {
	return Object.fromEntries(Object.entries(values).filter(([key]) => !reserved.has(key)));
}

/** [[knowledge-frontmatter-patch-dsl]]: a patch owns changes, never an entire note snapshot. */
export function frontmatterFields(values: Frontmatter, remove: Iterable<string> = []): FrontmatterPatch {
	const captured = structuredClone(values);
	const changes = new Map<string, FieldChange>();
	for (const [key, value] of Object.entries(captured)) changes.set(key, { key, present: true, value });
	for (const key of remove) changes.set(key, { key, present: false });
	return createPatch(() => [...changes.values()]);
}

export function frontmatterFormChanges(baseline: Frontmatter, submitted: Frontmatter): FrontmatterPatch {
	const changes = compareFrontmatter(baseline, submitted).changes.map(
		({ key }): FieldChange =>
			Object.hasOwn(submitted, key)
				? { key, present: true, value: structuredClone(submitted[key]) }
				: { key, present: false }
	);
	return createPatch(() => changes);
}

export function frontmatterCustomChanges(
	values: Frontmatter,
	originalKeys: Iterable<string>,
	reserved: ReadonlySet<string>
): FrontmatterPatch {
	return frontmatterFields(
		customFrontmatter(values, reserved),
		[...originalKeys].filter((key) => !reserved.has(key) && !Object.hasOwn(values, key))
	);
}

export function frontmatterOwnedChanges(
	keys: Iterable<string>,
	update: (draft: Frontmatter) => void
): FrontmatterPatch {
	const owned = new Set(keys);
	return createPatch((current) => {
		const draft = structuredClone(current);
		const result: unknown = update(draft);
		if (result !== undefined) {
			if (result instanceof Promise) void result.catch(() => {});
			throw new Error("Frontmatter patch calculations must be synchronous and return no value");
		}
		const changes = compareFrontmatter(current, draft).changes;
		for (const { key } of changes) {
			if (!owned.has(key)) throw new Error(`Frontmatter patch cannot change unowned field: ${key}`);
		}
		return changes.map(
			({ key }): FieldChange =>
				Object.hasOwn(draft, key) ? { key, present: true, value: draft[key] } : { key, present: false }
		);
	});
}

export function orderFrontmatterPatch(patch: FrontmatterPatch, keys: readonly string[]): FrontmatterPatch {
	return createPatch(patch[patchState].resolve, [...keys]);
}

export function applyFrontmatterPatch(patch: FrontmatterPatch, current: Frontmatter): FrontmatterPatch {
	const { resolve, keyOrder } = patch[patchState];
	const originalOrder = keyOrder ? Object.keys(current) : undefined;
	// Resolve and clone every value before touching disk's object: a bad ownership
	// declaration, throwing callback or uncloneable value must leave it untouched.
	const changes = structuredClone(resolve(current));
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
	if (keyOrder) {
		const known = new Set(keyOrder);
		enforcePropertyOrder(current, [...keyOrder, ...Object.keys(current).filter((key) => !known.has(key))]);
	}
	return createPatch(() => inverse, originalOrder);
}
