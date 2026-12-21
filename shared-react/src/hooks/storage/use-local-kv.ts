import type { KVValue, LocalKV } from "@real1ty/obsidian-plugins";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type LocalKVUpdater<T> = T | ((prev: T) => T);

/**
 * `useState` whose value is the entry at `scope` in a {@link LocalKV}. Components using
 * the same entry stay in step, and a change of `kv` or `scope` is read in that same
 * render. Returns `[value, setValue, clearValue]`; clearing goes back to `defaultValue`.
 *
 * With `scope` undefined nothing is stored: plain component state.
 */
export function useLocalKVState<T extends KVValue>(
	kv: LocalKV<T>,
	scope: string | undefined,
	defaultValue: T
): readonly [T, (next: LocalKVUpdater<T>) => void, () => void] {
	const read = (): T => (scope === undefined ? defaultValue : kv.getOrDefault(scope, defaultValue));
	const [state, setState] = useState(() => ({ kv, scope, value: read() }));

	let { value } = state;
	if (state.kv !== kv || state.scope !== scope) {
		value = read();
		setState({ kv, scope, value });
	}

	const latest = useRef({ value, defaultValue });
	useLayoutEffect(() => {
		latest.current = { value, defaultValue };
	}, [value, defaultValue]);

	const apply = useCallback(
		(next: T) => {
			latest.current.value = next;
			setState({ kv, scope, value: next });
		},
		[kv, scope]
	);

	useEffect(() => {
		if (scope === undefined) return;
		return kv.subscribe(scope, (stored) => apply(stored ?? latest.current.defaultValue));
	}, [kv, scope, apply]);

	const setValue = useCallback(
		(next: LocalKVUpdater<T>) => {
			const resolved = typeof next === "function" ? (next as (prev: T) => T)(latest.current.value) : next;
			apply(resolved);
			if (scope !== undefined) kv.set(scope, resolved);
		},
		[kv, scope, apply]
	);

	const clearValue = useCallback(() => {
		apply(latest.current.defaultValue);
		if (scope !== undefined) kv.delete(scope);
	}, [kv, scope, apply]);

	return [value, setValue, clearValue];
}
