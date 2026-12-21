import type { LocalKV } from "@real1ty/obsidian-plugins";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type LocalKVUpdater<T> = T | ((prev: T) => T);

/**
 * React state synchronized with a {@link LocalKV} store for `scope`.
 *
 * When `scope` is `undefined`, operates strictly in memory starting from
 * `defaultValue`. Returns `[value, setValue, clearValue]` for full
 * read / write / delete CRUD without side effects inside React state updaters
 * (safe under `<StrictMode>`).
 */
export function useLocalKVState<T>(
	kv: LocalKV<T>,
	scope: string | undefined,
	defaultValue: T
): readonly [T, (next: LocalKVUpdater<T>) => void, () => void] {
	const [value, setState] = useState<T>(() =>
		scope === undefined ? defaultValue : kv.getOrDefault(scope, defaultValue)
	);
	const valueRef = useRef(value);
	useLayoutEffect(() => {
		valueRef.current = value;
	}, [value]);

	const seededRef = useRef<{ kv: LocalKV<T>; scope: string | undefined }>({ kv, scope });
	useEffect(() => {
		if (seededRef.current.kv === kv && seededRef.current.scope === scope) return;
		seededRef.current = { kv, scope };
		const next = scope === undefined ? defaultValue : kv.getOrDefault(scope, defaultValue);
		valueRef.current = next;
		setState(next);
	}, [kv, scope, defaultValue]);

	const setValue = useCallback(
		(nextOrUpdater: LocalKVUpdater<T>) => {
			const next =
				typeof nextOrUpdater === "function" ? (nextOrUpdater as (prev: T) => T)(valueRef.current) : nextOrUpdater;
			valueRef.current = next;
			setState(next);
			if (scope !== undefined) kv.set(scope, next);
		},
		[kv, scope]
	);

	const clearValue = useCallback(() => {
		valueRef.current = defaultValue;
		setState(defaultValue);
		if (scope !== undefined) kv.delete(scope);
	}, [kv, scope, defaultValue]);

	return [value, setValue, clearValue] as const;
}
