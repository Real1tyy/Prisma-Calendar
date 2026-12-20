/**
 * Text helpers that treat every script the same way. Compare, search, cut and slug text through
 * these instead of `===`, `toLowerCase().includes`, `slice` or `[a-z0-9]`. They are what
 * [[spec-category-colors-and-rules-ignore-accented-text-stored-in-a-different-unicode-form]] exists for.
 *
 * Two facts drive them:
 * - The same letter can be stored as one code point (NFC) or as a base letter plus combining
 *   marks (NFD), depending on the device or app that wrote it. Obsidian normalizes vault paths and
 *   link text to NFC, so NFC is the canonical form here too.
 * - A character the reader sees can span several UTF-16 code units (emoji, flags, accented
 *   letters in NFD, CJK extension characters), so length and slicing count graphemes.
 */

// eslint-disable-next-line no-control-regex -- the fast path is exactly "every code unit is ASCII"
const ASCII_ONLY = /^[\x00-\x7f]*$/;

export function toCanonicalText(text: string): string {
	return ASCII_ONLY.test(text) ? text : text.normalize("NFC");
}

/** {@link toCanonicalText} for a frontmatter value: strings and the strings inside lists. */
export function canonicalizeValue(value: unknown): unknown {
	if (typeof value === "string") return toCanonicalText(value);
	if (Array.isArray(value)) return value.map(canonicalizeValue);
	return value;
}

/**
 * A case-insensitive comparison key. `toLowerCase` alone is not case folding: it keeps final `ς`
 * apart from `σ`, `ß` apart from `SS` and `İ` apart from `I`, so those are folded explicitly.
 */
export function foldText(text: string): string {
	if (ASCII_ONLY.test(text)) return text.toLowerCase();
	return text
		.normalize("NFC")
		.toLowerCase()
		.replace(/i\u0307/g, "i")
		.replace(/ς/g, "σ")
		.replace(/ß/g, "ss")
		.normalize("NFC");
}

export function equalsFolded(a: string, b: string): boolean {
	return foldText(a) === foldText(b);
}

export function includesFolded(haystack: string, needle: string): boolean {
	return foldText(haystack).includes(foldText(needle));
}

export function startsWithFolded(text: string, prefix: string): boolean {
	return foldText(text).startsWith(foldText(prefix));
}

function graphemes(text: string): string[] {
	if (typeof Intl.Segmenter === "function") {
		return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
	}
	return Array.from(text);
}

/**
 * Where `query` occurs in `text`, case- and encoding-insensitively, as `[start, end)` offsets into
 * the original `text`. Folding can change a string's length (`İ`, `ß`, NFD to NFC), so offsets into
 * the folded copy would highlight the wrong characters; a match must also cover whole graphemes.
 */
export function findFoldedMatches(text: string, query: string): Array<[number, number]> {
	const needle = foldText(query);
	if (needle === "") return [];

	let folded = "";
	const foldedStarts: number[] = [];
	const originalStarts: number[] = [];
	let offset = 0;
	for (const grapheme of graphemes(text)) {
		foldedStarts.push(folded.length);
		originalStarts.push(offset);
		folded += foldText(grapheme);
		offset += grapheme.length;
	}
	foldedStarts.push(folded.length);
	originalStarts.push(offset);

	const boundary = new Map(foldedStarts.map((foldedIndex, i) => [foldedIndex, originalStarts[i]]));
	const matches: Array<[number, number]> = [];
	let from = 0;
	for (let hit = folded.indexOf(needle, from); hit !== -1; hit = folded.indexOf(needle, from)) {
		const start = boundary.get(hit);
		const end = boundary.get(hit + needle.length);
		if (start !== undefined && end !== undefined) {
			matches.push([start, end]);
			from = hit + needle.length;
		} else {
			from = hit + 1;
		}
	}
	return matches;
}

/** Cuts `text` to at most `maxGraphemes` visible characters, never through the middle of one. */
export function truncateText(text: string, maxGraphemes: number, ellipsis = "…"): string {
	if (text.length <= maxGraphemes) return text;
	const parts = graphemes(text);
	if (parts.length <= maxGraphemes) return text;
	return parts.slice(0, Math.max(0, maxGraphemes)).join("") + ellipsis;
}

/** Uppercases the first character, whatever its script or however many code units it takes. */
export function capitalizeFirst(text: string): string {
	const first = text.codePointAt(0);
	if (first === undefined) return text;
	const firstChar = String.fromCodePoint(first);
	return firstChar.toUpperCase() + text.slice(firstChar.length);
}

/**
 * A lowercase, hyphen-separated identifier that keeps letters and digits of every script. An
 * ASCII-only slug turns `会议` and `学习` into the same empty string.
 */
export function toUnicodeSlug(text: string): string {
	const slug = text
		.normalize("NFC")
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-");
	let start = 0;
	let end = slug.length;
	while (start < end && slug[start] === "-") start++;
	while (end > start && slug[end - 1] === "-") end--;
	return slug.slice(start, end);
}

/**
 * The Unicode counterpart of `\w` for one character. A lone surrogate counts as a word character:
 * callers looking at the code unit before an index see half of an astral character, and the astral
 * planes are overwhelmingly letters (CJK extensions, historic scripts).
 */
export function isWordChar(char: string): boolean {
	return /^(?:[\p{L}\p{M}\p{N}_]|[\uD800-\uDFFF])$/u.test(char);
}

/** Link text the way Obsidian resolves it: no-break spaces as spaces, trimmed, NFC. */
export function normalizeLinkText(link: string): string {
	return toCanonicalText(link.replace(/\u00a0/g, " ").trim());
}

/**
 * `record` with every key in NFC, so a property written as `Kategória` on one device and in its
 * decomposed form on another is one property. When both forms are present, the first value that
 * is not null or undefined wins. Returns `record` itself when no key needs changing.
 */
export function canonicalizeRecordKeys<T>(record: Record<string, T>): Record<string, T> {
	const keys = Object.keys(record);
	if (keys.every((key) => toCanonicalText(key) === key)) return record;
	const out: Record<string, T> = {};
	for (const key of keys) {
		const canonical = toCanonicalText(key);
		if (!(canonical in out) || out[canonical] == null) out[canonical] = record[key];
	}
	return out;
}

/**
 * The longest prefix of `text` that fits in `maxCodeUnits` UTF-16 code units without splitting a
 * character. For limits counted in `.length`, such as a server's field cap.
 */
export function clampTextLength(text: string, maxCodeUnits: number): string {
	if (text.length <= maxCodeUnits) return text;
	let out = "";
	for (const grapheme of graphemes(text)) {
		if (out.length + grapheme.length > maxCodeUnits) break;
		out += grapheme;
	}
	return out;
}
