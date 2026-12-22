import { z } from "zod";

type EnumKey<TEntries extends Record<string, unknown>> = Extract<keyof TEntries, string>;

export type EnumLabels<TEntries extends Record<string, unknown>> =
	TEntries extends Record<string, string>
		? Readonly<Record<EnumKey<TEntries>, string>>
		: TEntries extends Record<string, { label: string }>
			? Readonly<Record<EnumKey<TEntries>, string>>
			: undefined;

export interface EnumDefinition<TEntries extends Record<string, unknown>> {
	/** Ordered tuple of valid enum keys. */
	readonly keys: readonly [EnumKey<TEntries>, ...EnumKey<TEntries>[]];
	/** Original definition map for direct `entries[key]` lookup without a `switch`. */
	readonly entries: Readonly<TEntries>;
	/** Display labels derived from string values or each entry's `.label` field, when present. */
	readonly labels: EnumLabels<TEntries>;
	/** Zod enum schema derived from `keys` (carrying `enumLabels` metadata when labels exist). */
	readonly schema: z.ZodEnum<{ [K in EnumKey<TEntries>]: K }>;
	/** Type guard checking whether an unknown value is a key in this enum. */
	has(value: unknown): value is EnumKey<TEntries>;
}

/** Extract the string union type from a `defineEnum(...)` definition. */
export type EnumValue<TDef extends { keys: readonly string[] }> = TDef["keys"][number];

function isLabeledObject(value: unknown): value is { label: string } {
	return typeof value === "object" && value !== null && "label" in value && typeof value.label === "string";
}

function extractLabels<TEntries extends Record<string, unknown>>(entries: TEntries): EnumLabels<TEntries> {
	const pairs = Object.entries(entries);
	if (pairs.every(([, value]) => typeof value === "string")) {
		return Object.freeze(Object.fromEntries(pairs)) as EnumLabels<TEntries>;
	}
	if (pairs.every(([, value]) => isLabeledObject(value))) {
		return Object.freeze(
			Object.fromEntries(pairs.map(([key, value]) => [key, (value as { label: string }).label]))
		) as EnumLabels<TEntries>;
	}
	return undefined as EnumLabels<TEntries>;
}

/**
 * Declare an enum once as a record mapping keys to either display labels or
 * descriptor objects (`{ label, ... }`). Derives `keys`, `labels`, `schema`
 * (`z.enum` with `enumLabels` metadata), `entries` lookup, and `has()` from
 * that single source of truth.
 */
export function defineEnum<const TEntries extends Record<string, unknown>>(
	entries: TEntries
): EnumDefinition<TEntries> {
	const rawKeys = Object.keys(entries) as EnumKey<TEntries>[];
	if (rawKeys.length === 0) {
		throw new Error("defineEnum requires at least one entry");
	}
	const keys = Object.freeze(rawKeys) as unknown as readonly [EnumKey<TEntries>, ...EnumKey<TEntries>[]];
	const labels = extractLabels(entries);
	const baseSchema = z.enum(keys as unknown as [EnumKey<TEntries>, ...EnumKey<TEntries>[]]);
	const schema = (
		labels ? baseSchema.meta({ enumLabels: labels as Record<string, string> }) : baseSchema
	) as z.ZodEnum<{ [K in EnumKey<TEntries>]: K }>;

	return Object.freeze({
		keys,
		entries: Object.freeze({ ...entries }),
		labels,
		schema,
		has: (value: unknown): value is EnumKey<TEntries> => typeof value === "string" && Object.hasOwn(entries, value),
	});
}
