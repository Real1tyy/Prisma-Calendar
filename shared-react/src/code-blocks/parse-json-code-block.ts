import type { z } from "zod";

export interface CodeBlockFailure {
	raw: string;
	error: string;
}

export type CodeBlockRead<T> = ({ kind: "invalid" } & CodeBlockFailure) | { kind: "ok"; value: T };

/**
 * Parses a code block body as JSON and validates it against `schema`. A blank body is
 * `emptyValue` when one is given, otherwise invalid — a block that should hold data but
 * holds nothing is a problem worth showing, not an empty list.
 */
export function parseJsonCodeBlock<T>(raw: string, schema: z.ZodType<T>, emptyValue?: T): CodeBlockRead<T> {
	if (raw.trim() === "" && emptyValue !== undefined) return { kind: "ok", value: emptyValue };

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (error) {
		return { kind: "invalid", raw, error: error instanceof Error ? error.message : String(error) };
	}

	const result = schema.safeParse(parsed);
	if (result.success) return { kind: "ok", value: result.data };

	const issue = result.error.issues.at(0);
	const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
	return { kind: "invalid", raw, error: `${where}${issue?.message ?? "invalid block"}` };
}
