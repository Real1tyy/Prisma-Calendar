import { findFoldedMatches, foldText } from "@real1ty/obsidian-plugins";
import { AbstractInputSuggest, type App, type Scope } from "obsidian";

import { cls, tid } from "../constants";
import type { CalendarBundle } from "../core/calendar-bundle";

type Dispose = () => void;

export interface TitleInputSuggestOptions {
	// Fired when the user accepts a suggestion (Enter / click / Tab). Owner
	// is responsible for writing the value back into the input — for React,
	// that means `field.onChange(title)`.
	onAcceptTitle?: (title: string) => void;
	/** The modal the input sits in, whose shortcuts keep working while the list is open. */
	modalScope?: Scope | null;
}

export type SuggestionSource = "category" | "preset" | "name-series";

export interface TitleSuggestion {
	text: string;
	source: SuggestionSource;
	frequency?: number;
}

const SUGGESTION_LIMIT = 10;

export function collectSuggestions(query: string, bundle: CalendarBundle): TitleSuggestion[] {
	if (!query.trim()) return [];

	const lowerQuery = foldText(query);
	const seen = new Set<string>();
	const results: TitleSuggestion[] = [];

	const addMatches = (items: Iterable<{ text: string; key: string }>, source: SuggestionSource) => {
		for (const { text, key } of items) {
			if (key.includes(lowerQuery) && !seen.has(key)) {
				seen.add(key);
				results.push({ text, source });
			}
		}
	};

	const categories = bundle.categoryTracker.getCategories().map((cat) => ({ text: cat, key: foldText(cat) }));
	addMatches(categories, "category");

	const presets = bundle.settingsStore.currentSettings.eventPresets.map((p) => ({
		text: p.name,
		key: foldText(p.name),
	}));
	addMatches(presets, "preset");

	const nameSeriesMap = bundle.nameSeriesTracker.getNameSeriesMap();
	const nameEntries: { text: string; frequency: number }[] = [];
	for (const [nameKey, filePaths] of nameSeriesMap) {
		if (nameKey.includes(lowerQuery) && !seen.has(nameKey)) {
			seen.add(nameKey);
			const firstPath = [...filePaths].at(0);
			if (!firstPath) continue;
			const title = bundle.eventStore.getEventByPath(firstPath)?.title ?? nameKey;
			nameEntries.push({ text: title, frequency: filePaths.size });
		}
	}

	nameEntries.sort((a, b) => b.frequency - a.frequency);
	for (const entry of nameEntries) {
		results.push({ text: entry.text, source: "name-series", frequency: entry.frequency });
	}

	return results.slice(0, SUGGESTION_LIMIT);
}

export interface GhostMetrics {
	textAlign: string;
	clientWidth: number;
	paddingLeft: number;
	paddingRight: number;
	textWidth: number;
}

// Where the typed text ends, so the ghost completion continues right after it.
// The event modal centres its title; the active-session name is left-aligned.
export function ghostLeftOffset({
	textAlign,
	clientWidth,
	paddingLeft,
	paddingRight,
	textWidth,
}: GhostMetrics): number {
	if (textAlign === "center") {
		const availableWidth = clientWidth - paddingLeft - paddingRight;
		return paddingLeft + (availableWidth - textWidth) / 2 + textWidth;
	}
	return paddingLeft + textWidth;
}

// Adds a listener and returns its removal — lets `destroy()` tear every
// listener down via a single `disposers` array.
function listen<K extends keyof HTMLElementEventMap>(
	el: HTMLElement,
	type: K,
	handler: (event: HTMLElementEventMap[K]) => void
): Dispose {
	el.addEventListener(type, handler as EventListener);
	return () => el.removeEventListener(type, handler as EventListener);
}

export class TitleInputSuggest extends AbstractInputSuggest<TitleSuggestion> {
	private readonly disposers: Dispose[] = [];

	private bundle: CalendarBundle;
	private titleInputEl: HTMLInputElement;
	private options: TitleInputSuggestOptions;

	private ghostEl: HTMLSpanElement | null = null;
	private ghostSuffixEl: HTMLSpanElement | null = null;
	private wrapperEl: HTMLElement | null = null;

	private currentCompletion = "";
	private hasUserTyped = false;
	private measureCtx: CanvasRenderingContext2D | null = null;

	constructor(app: App, inputEl: HTMLInputElement, bundle: CalendarBundle, options: TitleInputSuggestOptions = {}) {
		super(app, inputEl);
		this.bundle = bundle;
		this.titleInputEl = inputEl;
		this.options = options;
		this.limit = SUGGESTION_LIMIT;

		// Obsidian parents the list's keymap scope to the app, past the modal: Ctrl/Cmd+Enter
		// then ends at an app-wide hotkey instead of saving. `parent` is not in the typings.
		if (options.modalScope) (this.scope as Scope & { parent?: Scope }).parent = options.modalScope;

		this.setupGhostText(inputEl);

		this.disposers.push(
			listen(inputEl, "input", () => {
				this.hasUserTyped = true;
			})
		);

		this.disposers.push(
			listen(inputEl, "keydown", (event) => {
				if (event.key !== "Tab" || !this.currentCompletion) return;
				// preventDefault keeps focus on the input — otherwise Tab
				// would commit the ghost AND jump to the next field.
				event.preventDefault();
				this.acceptTitle(inputEl.value + this.currentCompletion);
			})
		);

		this.onSelect((suggestion) => {
			this.acceptTitle(suggestion.text);
			// Reclaim focus after Obsidian's internal close path settles —
			// keeps the double-Enter (accept → submit) flow alive.
			queueMicrotask(() => inputEl.focus());
		});
	}

	override getSuggestions(query: string): TitleSuggestion[] {
		if (!this.hasUserTyped) return [];
		const suggestions = collectSuggestions(query, this.bundle);
		this.updateGhostText(query, suggestions);
		return suggestions;
	}

	override renderSuggestion(suggestion: TitleSuggestion, el: HTMLElement): void {
		el.addClass(cls("suggest-item"));
		el.setAttribute("data-testid", tid("title-suggest-item"));
		el.setAttribute("data-suggest-source", suggestion.source);
		el.setAttribute("data-suggest-text", suggestion.text);

		el.createSpan({ text: suggestion.text });

		const badge = el.createSpan({ cls: cls("suggest-source-badge") });
		badge.textContent = getSuggestionBadge(suggestion);
	}

	// Hand off the chosen value AND close the popup. Without close+reset,
	// React re-renders the input with the accepted value, getSuggestions
	// matches it back, the popup stays open, and the next Enter re-selects
	// the same row instead of submitting the form.
	private acceptTitle(title: string): void {
		this.clearGhost();
		this.hasUserTyped = false;
		this.options.onAcceptTitle?.(title);
		this.close();
	}

	private setupGhostText(inputEl: HTMLInputElement): void {
		const parent = inputEl.parentElement;
		if (!parent) return;

		// appendChild defocuses the element it moves — preserve focus so
		// the form's focus-on-open survives the reparent.
		const wasFocused = inputEl.ownerDocument.activeElement === inputEl;

		this.wrapperEl = parent.createDiv(cls("title-input-wrapper"));
		inputEl.before(this.wrapperEl);
		this.wrapperEl.appendChild(inputEl);

		this.ghostEl = this.wrapperEl.createSpan(cls("title-ghost-text"));
		this.ghostEl.createSpan(cls("title-ghost-prefix"));
		this.ghostSuffixEl = this.ghostEl.createSpan(cls("title-ghost-suffix"));

		if (wasFocused) inputEl.focus();
	}

	private updateGhostText(query: string, suggestions: TitleSuggestion[]): void {
		if (!this.ghostEl || !this.ghostSuffixEl) return;

		if (!query || suggestions.length === 0) {
			this.clearGhost();
			return;
		}

		const top = suggestions[0];
		// The typed prefix can be a different length in the suggestion (`strasse` against `Straße`,
		// or another accent encoding), so the completion starts where the match ends, not at query.length.
		const prefix = findFoldedMatches(top.text, query).at(0);

		if (prefix?.[0] === 0) {
			const completion = top.text.slice(prefix[1]);
			this.ghostSuffixEl.textContent = completion;
			this.currentCompletion = completion;
			this.positionGhost(this.titleInputEl);
		} else {
			this.clearGhost();
		}
	}

	// One canvas context per suggester — avoids re-creating it per keystroke.
	private getMeasureCtx(): CanvasRenderingContext2D | null {
		if (this.measureCtx) return this.measureCtx;
		const canvas = createEl("canvas");
		this.measureCtx = canvas.getContext("2d");
		return this.measureCtx;
	}

	private positionGhost(inputEl: HTMLInputElement): void {
		if (!this.ghostEl) return;

		const ctx = this.getMeasureCtx();
		if (!ctx) return;

		const style = getComputedStyle(inputEl);
		ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

		const left = ghostLeftOffset({
			textAlign: style.textAlign,
			clientWidth: inputEl.clientWidth,
			paddingLeft: parseFloat(style.paddingLeft) || 0,
			paddingRight: parseFloat(style.paddingRight) || 0,
			textWidth: ctx.measureText(inputEl.value).width,
		});
		this.ghostEl.style.setProperty("--ghost-left", `${left}px`);
	}

	private clearGhost(): void {
		if (this.ghostSuffixEl) this.ghostSuffixEl.textContent = "";
		this.currentCompletion = "";
	}

	override close(): void {
		super.close();
		this.clearGhost();
	}

	destroy(): void {
		for (const dispose of this.disposers.splice(0)) {
			dispose();
		}

		this.clearGhost();

		if (this.wrapperEl) {
			const inputEl = this.wrapperEl.querySelector("input");
			if (inputEl) {
				this.wrapperEl.before(inputEl);
			}
			this.wrapperEl.remove();
		}

		this.ghostEl = null;
		this.ghostSuffixEl = null;
		this.wrapperEl = null;
		this.measureCtx = null;
	}
}

function getSuggestionBadge(suggestion: TitleSuggestion): string {
	switch (suggestion.source) {
		case "category":
			return "Category";
		case "preset":
			return "Preset";
		case "name-series":
			return suggestion.frequency === undefined ? "" : `×${suggestion.frequency}`;
	}
}
