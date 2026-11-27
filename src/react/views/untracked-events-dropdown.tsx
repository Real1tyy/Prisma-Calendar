import { useEscapeKey, useFocusOnMount, useOutsideClick } from "@real1ty/obsidian-plugins-react";
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { cls, tid } from "../../constants";
import type { CalendarBundle } from "../../core/calendar-bundle";
import { useDropdownDragInteraction } from "./hooks/use-dropdown-drag-interaction";
import { UntrackedEventsPanel } from "./untracked-events-panel";

const SEARCH_FOCUS_DELAY_MS = 50;

export interface UntrackedEventsDropdownHandle {
	toggle(): void;
	restoreIfTemporarilyHidden(): void;
	ignoreOutsideClicksFor(ms: number): void;
}

interface UntrackedEventsDropdownProps {
	bundle: CalendarBundle;
}

export const UntrackedEventsDropdown = memo(
	forwardRef<UntrackedEventsDropdownHandle, UntrackedEventsDropdownProps>(function UntrackedEventsDropdown(
		{ bundle },
		ref
	) {
		const [isOpen, setIsOpen] = useState(false);
		const [searchQuery, setSearchQuery] = useState("");

		const dropdownRef = useRef<HTMLDivElement>(null);
		const buttonRef = useRef<HTMLButtonElement>(null);
		const searchInputRef = useRef<HTMLInputElement>(null);

		const interaction = useDropdownDragInteraction({ dropdownRef, isOpen });

		const close = useCallback(() => {
			interaction.resetTempHide();
			setIsOpen(false);
			setSearchQuery("");
		}, [interaction]);

		const toggle = useCallback(() => {
			interaction.resetTempHide();
			setIsOpen((prev) => {
				if (prev) setSearchQuery("");
				return !prev;
			});
		}, [interaction]);

		useImperativeHandle(
			ref,
			() => ({
				toggle,
				restoreIfTemporarilyHidden: interaction.resetTempHide,
				ignoreOutsideClicksFor: interaction.ignoreOutsideClicksFor,
			}),
			[toggle, interaction]
		);

		useOutsideClick([dropdownRef, buttonRef], close, {
			event: "click",
			enabled: isOpen,
			shouldIgnore: interaction.shouldIgnoreOutsideClick,
		});

		useEscapeKey(
			useCallback(
				(e: KeyboardEvent) => {
					if (!isOpen) return;
					e.preventDefault();
					e.stopPropagation();
					if (activeDocument.activeElement === searchInputRef.current && searchQuery) {
						setSearchQuery("");
						return;
					}
					close();
				},
				[isOpen, searchQuery, close]
			)
		);

		useFocusOnMount(searchInputRef, { policy: "desktop", delayMs: SEARCH_FOCUS_DELAY_MS, enabled: isOpen });

		useEffect(() => {
			if (!isOpen) return;
			const dropEl = dropdownRef.current;
			const calCont = dropEl?.closest(".prisma-calendar-container");
			if (dropEl && calCont) {
				const available = calCont.getBoundingClientRect().right - dropEl.getBoundingClientRect().left;
				dropEl.style.setProperty("--dropdown-max-width", `${available}px`);
			}
		}, [isOpen]);

		const handleOpenSidebar = useCallback(() => {
			close();
			void bundle.openUntrackedSidebar();
		}, [bundle, close]);

		return (
			<>
				<button
					ref={buttonRef}
					type="button"
					className={`${cls("untracked-dropdown-button", isOpen ? "active" : "")} fc-button fc-button-primary`}
					title="Untracked events"
					data-testid={tid("untracked-dropdown-button")}
					onClick={(e) => {
						e.stopPropagation();
						toggle();
					}}
				>
					⋮
				</button>

				{isOpen && (
					<div ref={dropdownRef} className={cls("untracked-dropdown")} data-testid={tid("untracked-dropdown")}>
						<button
							type="button"
							className={cls("untracked-dropdown-sidebar-btn")}
							title="Open the untracked events panel in the sidebar"
							data-testid={tid("untracked-open-sidebar")}
							onClick={(e) => {
								e.stopPropagation();
								handleOpenSidebar();
							}}
						>
							Open in sidebar
						</button>

						<UntrackedEventsPanel
							bundle={bundle}
							variant="dropdown"
							searchQuery={searchQuery}
							onSearchQueryChange={setSearchQuery}
							searchInputRef={searchInputRef}
							onEventsRefreshed={interaction.bumpAfterRefresh}
							onDismissHost={close}
						/>
					</div>
				)}
			</>
		);
	})
);
