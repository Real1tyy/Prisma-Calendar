import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
	emptyAppearanceOverrides,
	resolveAppearance,
	setAppearanceOverride,
	type Appearance,
	type AppearanceAxis,
	type AppearanceOverrides,
} from "../../utils/appearance";
import { setOrDelete } from "../../utils/string-record";
import {
	buildState,
	getActiveChild,
	initialGroupChildState,
	moveItem,
	recalcActiveChildIndex,
	reorderList,
	resolveVisibleTabs,
	type BuildStateInput,
	type GroupChildState,
} from "./reorder";
import { isGroupTab, type TabbedContainerState, type TabDefinition, type TabEntry } from "./types";

export interface UseTabbedContainerOptions {
	tabs: TabEntry[];
	/** Persisted user customizations (from settings). When omitted, the hook starts from `defaults`. */
	currentState?: TabbedContainerState;
	/** Factory defaults restored by the tab manager's Reset button and used as the initial state when `currentState` is omitted. */
	defaults?: TabbedContainerState;
	/** See {@link TabbedContainerProps.baselineTabIds}. */
	baselineTabIds?: readonly string[];
	onStateChange?: (state: TabbedContainerState) => void;
	onTabChange?: (tabId: string, index: number) => void;
}

export interface TabbedContainerStateAccess {
	allTabs: TabEntry[];
	visibleTabs: TabEntry[];
	currentIndex: number;
	activeId: string;
	activeTab: TabDefinition | null;
	renames: Record<string, string>;
	appearance: AppearanceOverrides;
	showSettingsButton: boolean;
	groupStates: Map<string, GroupChildState>;
	rendered: Set<string>;
	getLabel: (entry: TabEntry) => string;
	/** A tab as it renders: overrides applied over the definition's own defaults. */
	getAppearance: (entry: TabEntry) => Appearance;
	getChildLabel: (groupId: string, child: TabDefinition) => string;
	getChildAppearance: (groupId: string, child: TabDefinition) => Appearance;
}

export interface TabbedContainerActions {
	switchTo: (indexOrId: number | string) => void;
	next: () => void;
	previous: () => void;
	hideTab: (id: string) => void;
	restoreTab: (id: string) => void;
	moveTab: (id: string, direction: -1 | 1) => void;
	switchGroupChild: (groupId: string, childId: string) => void;
	hideGroupChild: (groupId: string, childId: string) => void;
	restoreGroupChild: (groupId: string, childId: string) => void;
	reorderGroupChildren: (groupId: string, fromId: string, toId: string) => void;
	moveGroupChild: (groupId: string, childId: string, direction: -1 | 1) => void;
	rename: (id: string, value: string | undefined) => void;
	/** `undefined` clears the axis back to the tab's own default. */
	setAppearance: (id: string, axis: AppearanceAxis, value: string | undefined) => void;
	renameChild: (groupId: string, childId: string, value: string | undefined) => void;
	setChildAppearance: (groupId: string, childId: string, axis: AppearanceAxis, value: string | undefined) => void;
	reorderTabs: (fromId: string, toId: string) => void;
	setShowSettingsButton: (value: boolean) => void;
	resetToDefaults: () => void;
}

export interface UseTabbedContainerResult {
	state: TabbedContainerStateAccess;
	actions: TabbedContainerActions;
	getState: () => TabbedContainerState;
	getVisibleLabels: () => string[];
}

function preserveActiveChild(gs: GroupChildState, visibleChildren: TabDefinition[]): GroupChildState | null {
	if (visibleChildren === gs.visibleChildren) return null;
	const activeId = gs.visibleChildren[gs.activeChildIndex]?.id;
	return { ...gs, visibleChildren, activeChildIndex: recalcActiveChildIndex(visibleChildren, activeId) };
}

export function useTabbedContainer({
	tabs,
	currentState,
	defaults,
	baselineTabIds,
	onStateChange,
	onTabChange,
}: UseTabbedContainerOptions): UseTabbedContainerResult {
	const initial = useMemo(
		() =>
			resolveVisibleTabs(tabs, currentState ?? defaults, {
				defaultVisibleIds: defaults?.visibleTabIds,
				baselineTabIds,
			}),
		[tabs, currentState, defaults, baselineTabIds]
	);
	const defaultsResolved = useMemo(() => resolveVisibleTabs(tabs, defaults), [tabs, defaults]);

	const [visibleTabs, setVisibleTabs] = useState<TabEntry[]>(initial.visibleTabs);
	const [currentIndex, setCurrentIndex] = useState(0);
	const [renames, setRenames] = useState<Record<string, string>>(initial.renames);
	const [appearance, setAppearanceOverrides] = useState<AppearanceOverrides>(initial.appearance);
	const [showSettingsButton, setShowSettingsButton] = useState(initial.showSettingsButton);

	const [groupStates, setGroupStates] = useState<Map<string, GroupChildState>>(() => {
		const map = new Map<string, GroupChildState>();
		const saved = (currentState ?? defaults)?.groupState;
		for (const entry of tabs) {
			if (!isGroupTab(entry)) continue;
			map.set(entry.id, initialGroupChildState(entry, saved?.[entry.id]));
		}
		return map;
	});

	const [previouslyRendered, setPreviouslyRendered] = useState<Set<string>>(() => new Set());

	const onStateChangeRef = useRef(onStateChange);
	const onTabChangeRef = useRef(onTabChange);
	useEffect(() => {
		onStateChangeRef.current = onStateChange;
		onTabChangeRef.current = onTabChange;
	});

	const allTabs = tabs;

	const getLabel = useCallback((entry: TabEntry): string => renames[entry.id] ?? entry.label, [renames]);
	const getAppearance = useCallback(
		(entry: TabEntry): Appearance => resolveAppearance(entry, appearance, entry.id),
		[appearance]
	);

	const getChildLabel = useCallback(
		(groupId: string, child: TabDefinition): string => groupStates.get(groupId)?.childRenames[child.id] ?? child.label,
		[groupStates]
	);
	const getChildAppearance = useCallback(
		(groupId: string, child: TabDefinition): Appearance =>
			resolveAppearance(child, groupStates.get(groupId)?.childAppearance ?? emptyAppearanceOverrides(), child.id),
		[groupStates]
	);

	type EmitOverrides = Partial<Omit<BuildStateInput, "allTabs">>;
	const emit = useCallback(
		(overrides: EmitOverrides = {}): void => {
			onStateChangeRef.current?.(
				buildState({
					allTabs,
					visibleTabs,
					renames,
					appearance,
					showSettingsButton,
					groupStates,
					...overrides,
				})
			);
		},
		[allTabs, visibleTabs, renames, appearance, showSettingsButton, groupStates]
	);

	const activeEntry: TabEntry | undefined = visibleTabs.at(currentIndex);
	const activeTab: TabDefinition | null = useMemo(
		() => (activeEntry ? getActiveChild(activeEntry, groupStates) : null),
		[activeEntry, groupStates]
	);
	const activeId = activeTab?.id ?? "";

	const markRendered = useCallback((id: string): void => {
		setPreviouslyRendered((prev) => {
			if (prev.has(id)) return prev;
			const next = new Set(prev);
			next.add(id);
			return next;
		});
	}, []);

	// Adjust state during render to mark the current tab as rendered. The set
	// re-renders next frame; consumers read it immediately via the derived
	// `rendered` below so the tab body still mounts on first paint.
	if (activeTab && !previouslyRendered.has(activeTab.id)) {
		markRendered(activeTab.id);
	}
	const rendered =
		activeTab && !previouslyRendered.has(activeTab.id)
			? new Set([...previouslyRendered, activeTab.id])
			: previouslyRendered;

	const commitVisibleTabs = useCallback(
		(updated: TabEntry[]): void => {
			const activeId = visibleTabs[currentIndex]?.id;
			const idx = updated.findIndex((t) => t.id === activeId);
			setVisibleTabs(updated);
			setCurrentIndex(idx >= 0 ? idx : 0);
			emit({ visibleTabs: updated });
		},
		[visibleTabs, currentIndex, emit]
	);

	const switchToIndex = useCallback(
		(index: number): void => {
			if (index < 0 || index >= visibleTabs.length || index === currentIndex) return;
			setCurrentIndex(index);
			const entry = visibleTabs[index];
			const tab = getActiveChild(entry, groupStates);
			markRendered(tab.id);
			onTabChangeRef.current?.(entry.id, index);
			emit();
		},
		[visibleTabs, currentIndex, groupStates, emit, markRendered]
	);

	const switchTo = useCallback(
		(indexOrId: number | string): void => {
			const index = typeof indexOrId === "number" ? indexOrId : visibleTabs.findIndex((t) => t.id === indexOrId);
			switchToIndex(index);
		},
		[visibleTabs, switchToIndex]
	);

	const next = useCallback((): void => {
		if (visibleTabs.length === 0) return;
		switchToIndex((currentIndex + 1) % visibleTabs.length);
	}, [visibleTabs.length, currentIndex, switchToIndex]);

	const previous = useCallback((): void => {
		if (visibleTabs.length === 0) return;
		switchToIndex((currentIndex - 1 + visibleTabs.length) % visibleTabs.length);
	}, [visibleTabs.length, currentIndex, switchToIndex]);

	const hideTab = useCallback(
		(id: string): void => {
			if (visibleTabs.length <= 1) return;
			const wasActive = visibleTabs[currentIndex]?.id === id;
			const updated = visibleTabs.filter((t) => t.id !== id);
			if (wasActive) {
				setVisibleTabs(updated);
				setCurrentIndex(Math.min(currentIndex, updated.length - 1));
				emit({ visibleTabs: updated });
			} else {
				commitVisibleTabs(updated);
			}
		},
		[visibleTabs, currentIndex, emit, commitVisibleTabs]
	);

	const restoreTab = useCallback(
		(id: string): void => {
			const tab = allTabs.find((t) => t.id === id);
			if (!tab || visibleTabs.find((t) => t.id === id)) return;
			commitVisibleTabs([...visibleTabs, tab]);
		},
		[allTabs, visibleTabs, commitVisibleTabs]
	);

	const moveTab = useCallback(
		(id: string, direction: -1 | 1): void => {
			const updated = moveItem(visibleTabs, id, direction);
			if (updated !== visibleTabs) commitVisibleTabs(updated);
		},
		[visibleTabs, commitVisibleTabs]
	);

	const reorderTabs = useCallback(
		(fromId: string, toId: string): void => {
			const updated = reorderList(visibleTabs, fromId, toId);
			if (updated !== visibleTabs) commitVisibleTabs(updated);
		},
		[visibleTabs, commitVisibleTabs]
	);

	const updateGroupState = useCallback(
		(groupId: string, transform: (gs: GroupChildState) => GroupChildState | null): void => {
			const current = groupStates.get(groupId);
			if (!current) return;
			const next = transform(current);
			if (!next) return;
			const updated = new Map(groupStates);
			updated.set(groupId, next);
			setGroupStates(updated);
			emit({ groupStates: updated });
		},
		[groupStates, emit]
	);

	const switchGroupChild = useCallback(
		(groupId: string, childId: string): void => {
			updateGroupState(groupId, (gs) => {
				const idx = gs.visibleChildren.findIndex((c) => c.id === childId);
				if (idx < 0) return null;
				return { ...gs, activeChildIndex: idx };
			});
			const groupIdx = visibleTabs.findIndex((t) => t.id === groupId);
			if (groupIdx >= 0 && groupIdx !== currentIndex) {
				setCurrentIndex(groupIdx);
				onTabChangeRef.current?.(groupId, groupIdx);
			}
		},
		[updateGroupState, visibleTabs, currentIndex]
	);

	const hideGroupChild = useCallback(
		(groupId: string, childId: string): void => {
			updateGroupState(groupId, (gs) => {
				if (gs.visibleChildren.length <= 1) return null;
				const activeId = gs.visibleChildren[gs.activeChildIndex]?.id;
				const visibleChildren = gs.visibleChildren.filter((c) => c.id !== childId);
				const activeChildIndex =
					activeId === childId
						? Math.min(gs.activeChildIndex, visibleChildren.length - 1)
						: recalcActiveChildIndex(visibleChildren, activeId);
				return { ...gs, visibleChildren, activeChildIndex };
			});
		},
		[updateGroupState]
	);

	const restoreGroupChild = useCallback(
		(groupId: string, childId: string): void => {
			const group = allTabs.find((t) => t.id === groupId);
			if (!group || !isGroupTab(group)) return;
			const child = group.children.find((c) => c.id === childId);
			if (!child) return;
			updateGroupState(groupId, (gs) => {
				if (gs.visibleChildren.find((c) => c.id === childId)) return null;
				return { ...gs, visibleChildren: [...gs.visibleChildren, child] };
			});
		},
		[allTabs, updateGroupState]
	);

	const reorderGroupChildren = useCallback(
		(groupId: string, fromId: string, toId: string): void => {
			updateGroupState(groupId, (gs) => preserveActiveChild(gs, reorderList(gs.visibleChildren, fromId, toId)));
		},
		[updateGroupState]
	);

	const moveGroupChild = useCallback(
		(groupId: string, childId: string, direction: -1 | 1): void => {
			updateGroupState(groupId, (gs) => preserveActiveChild(gs, moveItem(gs.visibleChildren, childId, direction)));
		},
		[updateGroupState]
	);

	const rename = useCallback(
		(id: string, value: string | undefined): void => {
			const updated = setOrDelete(renames, id, value);
			setRenames(updated);
			emit({ renames: updated });
		},
		[renames, emit]
	);

	const setAppearance = useCallback(
		(id: string, axis: AppearanceAxis, value: string | undefined): void => {
			const updated = setAppearanceOverride(appearance, axis, id, value);
			if (!updated) return;
			setAppearanceOverrides(updated);
			emit({ appearance: updated });
		},
		[appearance, emit]
	);

	const renameChild = useCallback(
		(groupId: string, childId: string, value: string | undefined): void => {
			updateGroupState(groupId, (gs) => ({ ...gs, childRenames: setOrDelete(gs.childRenames, childId, value) }));
		},
		[updateGroupState]
	);

	const setChildAppearance = useCallback(
		(groupId: string, childId: string, axis: AppearanceAxis, value: string | undefined): void => {
			updateGroupState(groupId, (gs) => {
				const updated = setAppearanceOverride(gs.childAppearance, axis, childId, value);
				return updated ? { ...gs, childAppearance: updated } : null;
			});
		},
		[updateGroupState]
	);

	const setShowSettingsButtonAction = useCallback(
		(value: boolean): void => {
			setShowSettingsButton(value);
			emit({ showSettingsButton: value });
		},
		[emit]
	);

	const resetToDefaults = useCallback((): void => {
		const freshGroupStates = new Map<string, GroupChildState>();
		for (const entry of tabs) {
			if (isGroupTab(entry)) {
				freshGroupStates.set(entry.id, initialGroupChildState(entry, defaults?.groupState?.[entry.id]));
			}
		}
		setVisibleTabs(defaultsResolved.visibleTabs);
		setCurrentIndex(0);
		setRenames(defaultsResolved.renames);
		setAppearanceOverrides(defaultsResolved.appearance);
		setShowSettingsButton(defaultsResolved.showSettingsButton);
		setGroupStates(freshGroupStates);
		emit({
			visibleTabs: defaultsResolved.visibleTabs,
			renames: defaultsResolved.renames,
			appearance: defaultsResolved.appearance,
			showSettingsButton: defaultsResolved.showSettingsButton,
			groupStates: freshGroupStates,
		});
	}, [tabs, defaults, defaultsResolved, emit]);

	const getState = useCallback(
		() => buildState({ allTabs, visibleTabs, renames, appearance, showSettingsButton, groupStates }),
		[allTabs, visibleTabs, renames, appearance, showSettingsButton, groupStates]
	);

	const getVisibleLabels = useCallback((): string[] => visibleTabs.map(getLabel), [visibleTabs, getLabel]);

	const state: TabbedContainerStateAccess = {
		allTabs,
		visibleTabs,
		currentIndex,
		activeId,
		activeTab,
		renames,
		appearance,
		showSettingsButton,
		groupStates,
		rendered,
		getLabel,
		getAppearance,
		getChildLabel,
		getChildAppearance,
	};

	const actions: TabbedContainerActions = {
		switchTo,
		next,
		previous,
		hideTab,
		restoreTab,
		moveTab,
		switchGroupChild,
		hideGroupChild,
		restoreGroupChild,
		reorderGroupChildren,
		moveGroupChild,
		rename,
		setAppearance,
		renameChild,
		setChildAppearance,
		reorderTabs,
		setShowSettingsButton: setShowSettingsButtonAction,
		resetToDefaults,
	};

	return { state, actions, getState, getVisibleLabels };
}
