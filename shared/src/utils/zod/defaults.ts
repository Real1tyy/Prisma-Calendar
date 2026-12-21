import { z } from "zod";

/** Wrappers that decide their own value for `undefined`: a default, a catch, or "absent". */
const SELF_DEFAULTING = new Set(["default", "prefault", "catch", "optional"]);

function noZero(type: string): never {
	throw new Error(`schemaDefaults: a ${type} has no zero value; give the field a .default()`);
}

function zeroOf(schema: z.core.$ZodType): unknown {
	const def = (schema as z.core.$ZodTypes)._zod.def;
	if (SELF_DEFAULTING.has(def.type)) {
		const result = z.safeParse(schema, undefined);
		return result.success ? result.data : noZero(def.type);
	}

	switch (def.type) {
		case "string":
		case "template_literal":
			return "";
		case "number":
			return 0;
		case "bigint":
			return 0n;
		case "boolean":
			return false;
		case "null":
		case "nullable":
			return null;
		case "undefined":
		case "void":
		case "any":
		case "unknown":
			return undefined;
		case "array":
			return [];
		case "record":
			return {};
		case "map":
			return new Map();
		case "set":
			return new Set();
		case "enum":
			return Object.values(def.entries)[0];
		case "literal":
			return def.values[0];
		case "tuple":
			return def.items.map(zeroOf);
		case "union":
			return zeroOf(def.options[0]);
		case "pipe":
			return zeroOf(def.in);
		case "readonly":
		case "nonoptional":
			return zeroOf(def.innerType);
		case "lazy":
			return zeroOf(def.getter());
		case "object": {
			const out: Record<string, unknown> = {};
			for (const [key, field] of Object.entries(def.shape)) {
				const value = zeroOf(field);
				if (value !== undefined) out[key] = value;
			}
			return out;
		}
		default:
			return noZero(def.type);
	}
}

/**
 * The starting value of a schema: each field's own `.default()` or `.catch()`,
 * otherwise the zero of its type — `0`, `""`, `false`, `null` for nullable,
 * `[]`, an empty map or set. Optional fields are left out. A fresh value on
 * every call, so it can be mutated, e.g. as counters.
 *
 * Throws where no zero exists (a date, an opaque `z.custom`) or where the zero
 * fails the schema's own checks, rather than inventing a value.
 * See [[decision-defaults-come-from-the-schema]].
 */
export function schemaDefaults<S extends z.core.$ZodType>(schema: S): z.output<S> {
	const value = zeroOf(schema);
	const checked = z.safeParse(schema, value);
	if (!checked.success) {
		throw new Error(`schemaDefaults: the zero value fails the schema; give the field a .default()`);
	}
	return value as z.output<S>;
}
