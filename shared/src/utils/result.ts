/** Discriminated outcome for operations whose expected failures are values rather than thrown exceptions. */
export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

/** Constructs a successful `Result`. */
export function ok<T>(value: T): { ok: true; value: T } {
	return { ok: true, value };
}

/** Constructs a failed `Result`. */
export function err<E>(error: E): { ok: false; error: E } {
	return { ok: false, error };
}
