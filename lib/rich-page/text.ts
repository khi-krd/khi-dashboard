/**
 * Plain-text helpers for rich-page HTML (shared copy — see schema.ts).
 *
 * DOM-free on purpose: the same code runs in the migration script, the
 * website's metadata and both repos' tests, and must give identical results.
 */

/** Inline tags: removing them must not split a word ("هونەرمەند"<b>مەزهەر</b>). */
const INLINE_TAGS = new Set([
	"a",
	"abbr",
	"b",
	"bdi",
	"bdo",
	"cite",
	"code",
	"del",
	"em",
	"i",
	"ins",
	"kbd",
	"mark",
	"q",
	"s",
	"small",
	"span",
	"strike",
	"strong",
	"sub",
	"sup",
	"u",
]);

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	zwnj: "‌",
	zwj: "‍",
	lrm: "‎",
	rlm: "‏",
	shy: "­",
	ndash: "–",
	mdash: "—",
	hellip: "…",
	laquo: "«",
	raquo: "»",
};

export function decodeEntities(text: string): string {
	return text.replace(
		/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
		(match, body: string) => {
			if (body[0] === "#") {
				const code =
					body[1] === "x" || body[1] === "X"
						? Number.parseInt(body.slice(2), 16)
						: Number.parseInt(body.slice(1), 10);
				return Number.isFinite(code) ? String.fromCodePoint(code) : match;
			}
			return NAMED_ENTITIES[body.toLowerCase()] ?? match;
		},
	);
}

/**
 * Visible text of an HTML fragment, in document order. Block boundaries and
 * <br> become spaces; inline tags vanish without one. Image wrappers
 * (`.rc-img`) are boundaries too, and `<img alt>` is not visible text.
 */
export function htmlToText(html: string | null | undefined): string {
	if (!html) return "";
	const withoutHidden = html
		.replace(/<!--[\s\S]*?-->/g, " ")
		.replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
	const text = withoutHidden.replace(
		/<\/?([a-z][a-z0-9-]*)\b[^>]*>/gi,
		(tag, name: string) => {
			const lower = name.toLowerCase();
			if (lower === "span" && /class\s*=\s*["'][^"']*\brc-img\b/i.test(tag)) {
				return " ";
			}
			return INLINE_TAGS.has(lower) ? "" : " ";
		},
	);
	return decodeEntities(text)
		.replace(/[\s ]+/g, " ")
		.trim();
}

/** Whitespace-separated words, punctuation attached — the unit of comparison. */
export function htmlToWords(html: string | null | undefined): string[] {
	const text = htmlToText(html);
	return text ? text.split(" ") : [];
}

export type WordDiff = {
	ok: boolean;
	expectedCount: number;
	actualCount: number;
	/** First differing position, with a little context on both sides. */
	firstDifference: null | {
		index: number;
		expected: string[];
		actual: string[];
	};
};

/** Same words in the same order — nothing lost, nothing added, nothing moved. */
export function compareWords(expected: string[], actual: string[]): WordDiff {
	const length = Math.max(expected.length, actual.length);
	for (let i = 0; i < length; i++) {
		if (expected[i] !== actual[i]) {
			return {
				ok: false,
				expectedCount: expected.length,
				actualCount: actual.length,
				firstDifference: {
					index: i,
					expected: expected.slice(Math.max(0, i - 3), i + 4),
					actual: actual.slice(Math.max(0, i - 3), i + 4),
				},
			};
		}
	}
	return {
		ok: true,
		expectedCount: expected.length,
		actualCount: actual.length,
		firstDifference: null,
	};
}

/** First ~`max` characters, cut at a word boundary — the default meta description. */
export function excerpt(html: string | null | undefined, max = 155): string {
	const text = htmlToText(html);
	if (text.length <= max) return text;
	const cut = text.slice(0, max + 1);
	const lastSpace = cut.lastIndexOf(" ");
	return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : text.slice(0, max)).trim()}…`;
}

/** `src` of the first image in the document (card images included). */
export function firstImageSrc(html: string | null | undefined): string | null {
	const match = html?.match(/<img\b[^>]*\bsrc\s*=\s*"([^"]+)"/i);
	return match ? decodeEntities(match[1]) : null;
}

/** True when the document has no visible text and no image or video. */
export function isRichPageEmpty(html: string | null | undefined): boolean {
	if (!html?.trim()) return true;
	if (/<(img|iframe)\b/i.test(html)) return false;
	return htmlToText(html).length === 0;
}

/**
 * The page is a list of `.rc-sec` sections. Documents written before sections
 * existed are one flat flow — this wraps them into a single text section so
 * the schema (doc = pageSection+), the editor and the page all see the same
 * shape. The stored HTML itself is never rewritten: the wrap happens at load
 * time and the next save simply stores the wrapped form.
 */
export function wrapRichPageSections(html: string | null | undefined): string {
	const trimmed = html?.trim() ?? "";
	if (!trimmed) return "";
	if (/<section\b[^>]*\brc-sec\b/i.test(trimmed)) return trimmed;
	return `<section class="rc-sec"><div class="rc-sec-body">${trimmed}</div></section>`;
}
