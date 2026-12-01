/**
 * KHI rich page — shared content schema.
 *
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │ This folder is copied byte-for-byte between two repositories:         │
 * │   khi-webiste/src/rich-page/   (source of truth)                      │
 * │   khi-dashboard/lib/rich-page/ (copy)                                 │
 * │ Edit it in the website, then run `node scripts/sync-rich-page.mjs`.   │
 * │ A test in each repo fails if the copies drift (MANIFEST.json).        │
 * │ Relative imports and npm packages only — no "@/…" aliases here.       │
 * └──────────────────────────────────────────────────────────────────────┘
 *
 * The dashboard editor and the public About page both build their ProseMirror
 * schema from `createRichPageExtensions()`, so a node that exists in one exists
 * in the other with the same HTML. The editor stores `editor.getHTML()`; the
 * website re-parses that HTML with this schema and serializes it again, which
 * drops anything the schema does not know (a second allow-list after the
 * server's sanitizer).
 *
 * Stored HTML vocabulary (everything else is dropped):
 *   <span class="rc-img" data-layout data-width …>   image, 6 layouts
 *   <div class="rc-video" data-provider data-id>     YouTube / Vimeo embed
 *   <div class="rc-cards" data-columns …>            card group
 *     <article class="rc-card">                      card (image, title, text, link)
 * plus paragraphs, h2/h3, lists, quotes, <hr>, bold/italic/underline/links and
 * the text styles the existing editor already produced (font size, color).
 */
import {
	type AnyExtension,
	type Attributes,
	Extension,
	mergeAttributes,
	Node,
} from "@tiptap/core";
import Link from "@tiptap/extension-link";
import {
	Table,
	TableCell,
	TableHeader,
	TableRow,
} from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import {
	type DOMOutputSpec,
	Fragment,
	type Node as PMNode,
} from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { BLOCK_ALIGNS, HEADING_LEVELS } from "./formats";
import {
	Abbr,
	Callout,
	CustomStyle,
	DefinitionDesc,
	DefinitionList,
	DefinitionTerm,
	Highlight,
	Kbd,
	PageTextStyle,
	RichTextFormats,
	Subscript,
	Superscript,
	TextDirection,
	Tooltip,
} from "./text-formats";

// ============================================================
// Vocabulary + value ranges (shared with both sanitizers)
// ============================================================

/**
 * Word's "Wrap text" options.
 *  inline      — sits in the line like a word
 *  wrap-left   — floats left, text flows on its right
 *  wrap-right  — floats right, text flows on its left
 *  block       — "top and bottom": own line, aligned left/center/right
 *  behind      — under the text (free position)
 *  front       — over the text (free position)
 */
export const IMAGE_LAYOUTS = [
	"inline",
	"wrap-left",
	"wrap-right",
	"block",
	"behind",
	"front",
] as const;
export type ImageLayout = (typeof IMAGE_LAYOUTS)[number];

export const IMAGE_ALIGNS = ["left", "center", "right"] as const;
export type ImageAlign = (typeof IMAGE_ALIGNS)[number];

/**
 * Small-screen behaviour. "auto" is the default rule (wrapped images go full
 * width above their text; behind/front images become normal images). "keep"
 * keeps the desktop size (wrap) or the scaled free position (behind/front).
 */
export const IMAGE_MOBILE = ["auto", "keep"] as const;
export type ImageMobile = (typeof IMAGE_MOBILE)[number];

export const FREE_LAYOUTS: readonly ImageLayout[] = ["behind", "front"];
export const WRAP_LAYOUTS: readonly ImageLayout[] = ["wrap-left", "wrap-right"];

/** Inclusive ranges; every stored number is clamped into them on parse. */
export const RANGES = {
	/** Percent of the content width. */
	width: { min: 5, max: 100 },
	/** Percent of the anchor paragraph's width / height (behind + front). */
	x: { min: -100, max: 100 },
	y: { min: -200, max: 400 },
	/** Percent. Behind-text images are capped lower so text stays readable. */
	opacity: { min: 5, max: 100 },
	opacityBehindMax: 50,
	/** Intrinsic pixel size of the uploaded file (img width/height attrs). */
	pixels: { min: 1, max: 20000 },
	columns: { min: 1, max: 4 },
	/** Layout columns inside a section: how many, and each one's share in percent. */
	columnCount: { min: 2, max: 4 },
	columnWidth: { min: 10, max: 90 },
	/** Spacer height in rem. */
	spacer: { min: 0.5, max: 20 },
} as const;

export const CARD_IMAGE_POSITIONS = ["top", "side"] as const;
export type CardImagePosition = (typeof CARD_IMAGE_POSITIONS)[number];
export const CARD_LAYOUTS = ["grid", "carousel"] as const;
export type CardLayout = (typeof CARD_LAYOUTS)[number];
export const CARD_HOVERS = ["none", "lift", "zoom", "border"] as const;
export type CardHover = (typeof CARD_HOVERS)[number];
export const CARD_VARIANTS = ["border", "shadow", "plain"] as const;
export type CardVariant = (typeof CARD_VARIANTS)[number];
export const CARD_RATIOS = ["1:1", "4:3", "16:9", "original"] as const;
export type CardRatio = (typeof CARD_RATIOS)[number];

export const VIDEO_PROVIDERS = ["youtube", "vimeo"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

/**
 * One-click table designs (data-style on the <table>).
 *  grid — every cell bordered; striped — zebra rows;
 *  borderless — no lines; minimal — lines between rows only;
 *  rounded — card with corner radius + shadow; dark — dark header;
 *  brand — header in the site accent; comparison — first column reads
 *  as labels and is emphasised.
 */
export const TABLE_STYLES = [
	"grid",
	"striped",
	"borderless",
	"minimal",
	"rounded",
	"dark",
	"brand",
	"comparison",
] as const;
export type TableStyle = (typeof TABLE_STYLES)[number];

/** How a table behaves under the mobile breakpoint. */
export const TABLE_MOBILES = ["scroll", "stack"] as const;
export type TableMobile = (typeof TABLE_MOBILES)[number];

export const TABLE_ALIGNS = ["left", "center", "right"] as const;
export type TableAlign = (typeof TABLE_ALIGNS)[number];
export const TABLE_WRAPS = ["none", "around"] as const;
export type TableWrap = (typeof TABLE_WRAPS)[number];
export const TABLE_WIDTHS = [25, 33, 50, 66, 75, 100] as const;
export type TableWidth = (typeof TABLE_WIDTHS)[number];

export const TABLE_VALIGNS = ["top", "middle", "bottom"] as const;
export type TableVAlign = (typeof TABLE_VALIGNS)[number];

// ============================================================
// Sections — the page is a list of them ("text" now, "free" reserved)
// ============================================================

export const SECTION_KINDS = ["text", "free"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const SECTION_WIDTHS = ["reading", "wide", "full"] as const;
export type SectionWidth = (typeof SECTION_WIDTHS)[number];

/** Padding scale → rem (the values in --pt / --pb). */
export const SECTION_PADS = ["s", "m", "l", "xl"] as const;
export type SectionPad = (typeof SECTION_PADS)[number];
export const SECTION_PAD_REM: Record<SectionPad, number> = {
	s: 1.5,
	m: 3,
	l: 5,
	xl: 7.5,
};

/**
 * Background kinds. "site" is the site's band colour token; "color" uses
 * --bgc; "gradient" --bgc → --bg2; "image" paints --bgimg under an optional
 * overlay (--bgoc at --bgo).
 */
export const SECTION_BGS = [
	"none",
	"site",
	"color",
	"gradient",
	"image",
] as const;
export type SectionBg = (typeof SECTION_BGS)[number];

export const SECTION_HIDES = ["desktop", "tablet", "mobile"] as const;
export type SectionHide = (typeof SECTION_HIDES)[number];

// ============================================================
// Value helpers
// ============================================================

/** Clamp to [min, max] and round to `digits` decimals; NaN → fallback. */
export function clampNumber(
	value: unknown,
	min: number,
	max: number,
	fallback: number,
	digits = 1,
): number {
	const n =
		typeof value === "number" ? value : Number.parseFloat(String(value));
	if (!Number.isFinite(n)) return fallback;
	const factor = 10 ** digits;
	const rounded = Math.round(Math.min(max, Math.max(min, n)) * factor) / factor;
	// Normalise -0 so the serialized string is stable.
	return rounded === 0 ? 0 : rounded;
}

export function oneOf<T extends string>(
	value: unknown,
	allowed: readonly T[],
	fallback: T,
): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Number → CSS-safe decimal string ("12.5", "-3", "0"). */
function num(n: number): string {
	return String(n);
}

/** Browsers ignore control characters and whitespace inside a URL scheme. */
function hasControlOrSpace(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 0x20 || code === 0x7f) return true;
	}
	return /\s/.test(value);
}

const SAFE_SCHEMES = /^(?:https?:|mailto:|tel:)/i;

/**
 * Links a card or text link may point to: http(s), mailto, tel, a root-relative
 * path ("/services#4") or an in-page anchor. Protocol-relative ("//host") and
 * every other scheme (javascript:, data:, …) are refused.
 */
export function isSafeHref(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const href = value.trim();
	if (!href || href.length > 2000) return false;
	// Browsers ignore control characters and whitespace inside a scheme.
	if (hasControlOrSpace(href)) return false;
	if (href.startsWith("//")) return false;
	if (href.startsWith("/") || href.startsWith("#")) return true;
	return SAFE_SCHEMES.test(href);
}

/** Image sources: https/http URLs or root-relative paths. */
export function isSafeImageSrc(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const src = value.trim();
	if (!src || src.length > 2000) return false;
	if (hasControlOrSpace(src) || /["'<>]/.test(src)) return false;
	if (src.startsWith("//")) return false;
	if (src.startsWith("/")) return true;
	return /^https?:\/\//i.test(src);
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{6,12}$/;

/**
 * Accepts the URLs an editor pastes (watch, share, embed, shorts, Vimeo page or
 * player URL) and returns the provider + id, or null for anything else.
 */
export function parseVideoUrl(
	input: unknown,
): { provider: VideoProvider; id: string } | null {
	if (typeof input !== "string") return null;
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") return null;
	const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
	const parts = url.pathname.split("/").filter(Boolean);
	let id: string | undefined;
	if (host === "youtu.be") {
		id = parts[0];
	} else if (
		host === "youtube.com" ||
		host === "youtube-nocookie.com" ||
		host === "music.youtube.com"
	) {
		if (parts[0] === "watch") id = url.searchParams.get("v") ?? undefined;
		else if (["embed", "shorts", "live", "v"].includes(parts[0] ?? ""))
			id = parts[1];
		else if (!parts.length) id = url.searchParams.get("v") ?? undefined;
	} else if (host === "vimeo.com" || host === "player.vimeo.com") {
		id = parts.find((p) => VIMEO_ID.test(p));
		return id ? { provider: "vimeo", id } : null;
	}
	return id && YOUTUBE_ID.test(id) ? { provider: "youtube", id } : null;
}

export function isValidVideoId(provider: unknown, id: unknown): boolean {
	if (provider === "youtube")
		return typeof id === "string" && YOUTUBE_ID.test(id);
	if (provider === "vimeo") return typeof id === "string" && VIMEO_ID.test(id);
	return false;
}

/** Player URL for a validated provider + id — the only iframe src we emit. */
export function videoEmbedSrc(provider: VideoProvider, id: string): string {
	return provider === "vimeo"
		? `https://player.vimeo.com/video/${id}`
		: `https://www.youtube-nocookie.com/embed/${id}`;
}

// ============================================================
// Section attributes → stored HTML
// ============================================================

export type SectionAttrs = {
	kind: SectionKind;
	width: SectionWidth;
	padTop: SectionPad;
	padBot: SectionPad;
	bg: SectionBg;
	/** Custom background / gradient start / overlay colour (hex or rgb()). */
	bgColor: string;
	bgColor2: string;
	bgImage: string | null;
	bgOverlay: string;
	/** Overlay strength, percent. */
	bgOpacity: number;
	/** Minimum height in vh; 0 = unset. */
	minH: number;
	anchor: string;
	hide: SectionHide[];
	/**
	 * Free sections only: body aspect-ratio (width / height) per device,
	 * measured by the editor so absolutely placed items always fit. 0 = unset
	 * (height collapses to padding until the editor measures it).
	 */
	freeAr: number;
	freeArT: number;
	freeArM: number;
};

export const DEFAULT_SECTION_ATTRS: SectionAttrs = {
	kind: "text",
	width: "reading",
	padTop: "m",
	padBot: "m",
	bg: "none",
	bgColor: "",
	bgColor2: "",
	bgImage: null,
	bgOverlay: "",
	bgOpacity: 60,
	minH: 0,
	anchor: "",
	hide: [],
	freeAr: 0,
	freeArT: 0,
	freeArM: 0,
};

const COLOR_VALUE =
	/^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\))$/i;
const ANCHOR_VALUE = /^[a-zA-Z][a-zA-Z0-9_-]{0,59}$/;

const colorOrEmpty = (v: unknown) =>
	typeof v === "string" && COLOR_VALUE.test(v.trim()) ? v.trim() : "";

/** Aspect-ratio attr: 0 / missing / junk stays unset, else clamped. */
const freeArValue = (v: unknown) => {
	const n = typeof v === "number" ? v : Number.parseFloat(String(v));
	return Number.isFinite(n) && n > 0 ? clampNumber(n, 0.3, 8, 0, 2) : 0;
};

export function normalizeSectionAttrs(
	raw: Partial<Record<string, unknown>>,
): SectionAttrs {
	const hides = String(raw.hide ?? "")
		.split(/[\s,]+/)
		.filter((h): h is SectionHide =>
			(SECTION_HIDES as readonly string[]).includes(h),
		);
	return {
		kind: oneOf(raw.kind, SECTION_KINDS, "text"),
		width: oneOf(raw.width, SECTION_WIDTHS, "reading"),
		padTop: oneOf(raw.padTop, SECTION_PADS, "m"),
		padBot: oneOf(raw.padBot, SECTION_PADS, "m"),
		bg: oneOf(raw.bg, SECTION_BGS, "none"),
		bgColor: colorOrEmpty(raw.bgColor),
		bgColor2: colorOrEmpty(raw.bgColor2),
		bgImage: isSafeImageSrc(raw.bgImage) ? String(raw.bgImage).trim() : null,
		bgOverlay: colorOrEmpty(raw.bgOverlay),
		bgOpacity: clampNumber(raw.bgOpacity, 0, 90, 60, 0),
		minH: clampNumber(raw.minH, 0, 100, 0, 0),
		anchor:
			typeof raw.anchor === "string" && ANCHOR_VALUE.test(raw.anchor.trim())
				? raw.anchor.trim()
				: "",
		hide: [...new Set(hides)],
		// 0 / missing stays unset; real values are clamped to a sane ratio.
		freeAr: freeArValue(raw.freeAr),
		freeArT: freeArValue(raw.freeArT),
		freeArM: freeArValue(raw.freeArM),
	};
}

/** Canonical style for a section — custom props only, rebuilt from data-*. */
export function sectionStyle(a: SectionAttrs): string {
	const parts = [
		`--pt: ${num(SECTION_PAD_REM[a.padTop])}rem;`,
		`--pb: ${num(SECTION_PAD_REM[a.padBot])}rem;`,
	];
	if (
		a.bg === "color" ||
		a.bg === "gradient" ||
		(a.bg === "image" && a.bgOverlay)
	) {
		parts.push(`--bgc: ${a.bgColor || a.bgOverlay};`);
	}
	if (a.bg === "gradient" && a.bgColor2) parts.push(`--bg2: ${a.bgColor2};`);
	if (a.bg === "image" && a.bgImage) {
		parts.push(`--bgimg: url("${a.bgImage}");`);
		if (a.bgOverlay)
			parts.push(
				`--bgo: ${num(a.bgOpacity / 100)};`,
				`--bgoc: ${a.bgOverlay};`,
			);
	}
	if (a.minH > 0) parts.push(`--minh: ${num(a.minH)}vh;`);
	if (a.freeAr > 0) parts.push(`--far: ${num(a.freeAr)};`);
	if (a.freeArT > 0) parts.push(`--fart: ${num(a.freeArT)};`);
	if (a.freeArM > 0) parts.push(`--farm: ${num(a.freeArM)};`);
	return parts.join(" ");
}

/** `<section>` attributes, in a fixed order (data-* only, no style key). */
export function sectionWrapperAttrs(a: SectionAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-sec",
		"data-kind": a.kind,
		"data-width": a.width,
		"data-pad-top": a.padTop,
		"data-pad-bot": a.padBot,
		"data-bg": a.bg,
	};
	if (a.bg === "color" || a.bg === "gradient") {
		if (a.bgColor) out["data-bg-color"] = a.bgColor;
		if (a.bg === "gradient" && a.bgColor2) out["data-bg-color2"] = a.bgColor2;
	}
	if (a.bg === "image") {
		if (a.bgImage) out["data-bg-image"] = a.bgImage;
		if (a.bgOverlay) {
			out["data-bg-overlay"] = a.bgOverlay;
			out["data-bg-opacity"] = num(a.bgOpacity);
		}
	}
	if (a.minH > 0) out["data-min-h"] = num(a.minH);
	if (a.freeAr > 0) out["data-free-ar"] = num(a.freeAr);
	if (a.freeArT > 0) out["data-free-art"] = num(a.freeArT);
	if (a.freeArM > 0) out["data-free-arm"] = num(a.freeArM);
	if (a.anchor) out.id = a.anchor;
	if (a.hide.length) out["data-hide"] = a.hide.join(" ");
	out.style = sectionStyle(a);
	return out;
}

export const PageSection = Node.create({
	name: "pageSection",
	// Columns ("rcLayout") live only directly in a section — never inside a
	// list, a quote or another column.
	content: "(block | rcLayout)+",
	isolating: true,
	defining: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_SECTION_ATTRS).map(([key, value]) => [
				key,
				attr(value),
			]),
		);
	},

	parseHTML() {
		const getAttrs = (element: HTMLElement) =>
			normalizeSectionAttrs({
				kind: element.getAttribute("data-kind"),
				width: element.getAttribute("data-width"),
				padTop: element.getAttribute("data-pad-top"),
				padBot: element.getAttribute("data-pad-bot"),
				bg: element.getAttribute("data-bg"),
				bgColor: element.getAttribute("data-bg-color"),
				bgColor2: element.getAttribute("data-bg-color2"),
				bgImage: element.getAttribute("data-bg-image"),
				bgOverlay: element.getAttribute("data-bg-overlay"),
				bgOpacity: element.getAttribute("data-bg-opacity"),
				minH: element.getAttribute("data-min-h"),
				freeAr: element.getAttribute("data-free-ar"),
				freeArT: element.getAttribute("data-free-art"),
				freeArM: element.getAttribute("data-free-arm"),
				anchor: element.getAttribute("id"),
				hide: element.getAttribute("data-hide"),
			});
		return [
			{ tag: "section.rc-sec", contentElement: ".rc-sec-body", getAttrs },
			// A section without the body wrapper still keeps its children.
			{ tag: "section.rc-sec", getAttrs },
		];
	},

	renderHTML({ node }) {
		const a = normalizeSectionAttrs(node.attrs);
		return [
			"section",
			sectionWrapperAttrs(a),
			["div", { class: "rc-sec-body" }, 0],
		];
	},

	addCommands() {
		return {
			insertPageSection:
				(pos) =>
				({ commands }) =>
					commands.insertContentAt(pos, {
						type: this.name,
						attrs: { ...DEFAULT_SECTION_ATTRS },
						content: [{ type: "paragraph" }],
					}),
		};
	},
});

/**
 * The document is a list of sections: `pageSection+`. Legacy flat documents
 * are wrapped into one text section on load (`wrapRichPageSections`), so no
 * stored HTML needs migrating.
 */
export const RichPageDocument = Node.create({
	name: "doc",
	topNode: true,
	content: "pageSection+",
});

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		pageSection: {
			/** Insert a fresh text section after the section holding `pos`. */
			insertPageSection: (pos: number) => ReturnType;
		};
	}
}

// ============================================================
// Columns — 2–4 side by side in a Text section; they stack on phones
// ============================================================

export const COLUMN_STACKS = ["normal", "reverse"] as const;
export type ColumnStack = (typeof COLUMN_STACKS)[number];

/** What a column holds: every block except columns themselves (no nesting). */
export const COLUMN_CONTENT =
	"(paragraph | heading | bulletList | orderedList | definitionList | blockquote | callout | codeBlock | horizontalRule | cardGroup | videoEmbed | spacer)+";

export type ColumnsAttrs = {
	/** Percent per column, in document order; adds up to 100. */
	widths: number[];
	/** On phones the columns stack; "reverse" puts the last one first. */
	stack: ColumnStack;
};

export function equalColumnWidths(count: number): number[] {
	const n = clampNumber(
		count,
		RANGES.columnCount.min,
		RANGES.columnCount.max,
		RANGES.columnCount.min,
		0,
	);
	const each = Math.round(1000 / n) / 10;
	return Array.from({ length: n }, (_, i) =>
		i === n - 1 ? Math.round((100 - each * (n - 1)) * 10) / 10 : each,
	);
}

/**
 * One width per column (`count`), each clamped to RANGES.columnWidth and
 * rescaled to add up to exactly 100. A wrong count or bad numbers give equal
 * columns.
 */
export function normalizeColumnWidths(raw: unknown, count: number): number[] {
	const fallback = equalColumnWidths(count);
	const n = fallback.length;
	const list = (
		Array.isArray(raw)
			? raw
			: String(raw ?? "")
					.trim()
					.split(/[\s,]+/)
	)
		.map((v) => Number.parseFloat(String(v)))
		.filter((v) => Number.isFinite(v));
	if (list.length !== n) return fallback;
	const clamped = list.map((v) =>
		Math.min(RANGES.columnWidth.max, Math.max(RANGES.columnWidth.min, v)),
	);
	const total = clamped.reduce((a, b) => a + b, 0);
	const out = clamped.map((v) => Math.round((v / total) * 1000) / 10);
	// Rounding drift goes to the last column so the sum stays exactly 100.
	const rest = out.slice(0, -1).reduce((a, b) => a + b, 0);
	out[n - 1] = Math.round((100 - rest) * 10) / 10;
	return out;
}

export function normalizeColumnsAttrs(
	raw: Partial<Record<string, unknown>>,
	count: number,
): ColumnsAttrs {
	return {
		widths: normalizeColumnWidths(raw.widths, count),
		stack: oneOf(raw.stack, COLUMN_STACKS, "normal"),
	};
}

/** Canonical style: the grid track list, rebuilt from the widths only. */
export function columnsStyle(a: ColumnsAttrs): string {
	return `--cols: ${a.widths.map((w) => `${num(w)}fr`).join(" ")};`;
}

export function columnsWrapperAttrs(a: ColumnsAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-cols",
		"data-widths": a.widths.map(num).join(" "),
	};
	if (a.stack === "reverse") out["data-stack"] = "reverse";
	out.style = columnsStyle(a);
	return out;
}

const columnChildren = (el: HTMLElement) =>
	Array.from(el.children).filter((c) => c.classList.contains("rc-col")).length;

export const Columns = Node.create({
	name: "columns",
	group: "rcLayout",
	content: "column{2,4}",
	isolating: true,
	defining: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return {
			widths: attr([50, 50]),
			stack: attr("normal"),
		};
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-cols",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					return normalizeColumnsAttrs(
						{
							widths: el.getAttribute("data-widths"),
							stack: el.getAttribute("data-stack"),
						},
						columnChildren(el),
					);
				},
			},
		];
	},

	renderHTML({ node }) {
		return [
			"div",
			columnsWrapperAttrs(normalizeColumnsAttrs(node.attrs, node.childCount)),
			0,
		];
	},
});

export const Column = Node.create({
	name: "column",
	content: COLUMN_CONTENT,
	isolating: true,
	defining: true,

	parseHTML() {
		return [{ tag: "div.rc-col" }];
	},

	renderHTML() {
		return ["div", { class: "rc-col" }, 0];
	},
});

// ============================================================
// Spacer — empty space of a set height
// ============================================================

export const DEFAULT_SPACER_REM = 3;

export function normalizeSpacerHeight(value: unknown): number {
	return clampNumber(
		value,
		RANGES.spacer.min,
		RANGES.spacer.max,
		DEFAULT_SPACER_REM,
		2,
	);
}

export function spacerAttrs(height: number): Record<string, string> {
	const h = num(normalizeSpacerHeight(height));
	// style last: browsers serialize it last (ProseMirror sets it via cssText).
	return {
		class: "rc-spacer",
		"data-h": h,
		"aria-hidden": "true",
		style: `--h: ${h}rem;`,
	};
}

export const Spacer = Node.create({
	name: "spacer",
	group: "block",
	atom: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return { height: attr(DEFAULT_SPACER_REM) };
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-spacer",
				getAttrs: (element) => ({
					height: normalizeSpacerHeight(
						(element as HTMLElement).getAttribute("data-h"),
					),
				}),
			},
		];
	},

	renderHTML({ node }) {
		return ["div", spacerAttrs(node.attrs.height)];
	},
});

// ============================================================
// Image attributes → stored HTML
// ============================================================

export type PageImageAttrs = {
	src: string | null;
	alt: string;
	decorative: boolean;
	caption: string;
	layout: ImageLayout;
	align: ImageAlign;
	width: number;
	x: number;
	y: number;
	opacity: number;
	rounded: boolean;
	mobile: ImageMobile;
	naturalWidth: number | null;
	naturalHeight: number | null;
	/** Focal point (%) — keeps this spot visible when the frame crops. */
	fx: number;
	fy: number;
	rotate: number;
	shadow: boolean;
	border: boolean;
	lightbox: boolean;
};

export const DEFAULT_IMAGE_ATTRS: PageImageAttrs = {
	src: null,
	alt: "",
	decorative: false,
	caption: "",
	layout: "block",
	align: "center",
	width: 100,
	x: 0,
	y: 0,
	opacity: 100,
	rounded: false,
	mobile: "auto",
	naturalWidth: null,
	naturalHeight: null,
	fx: 50,
	fy: 50,
	rotate: 0,
	shadow: false,
	border: false,
	lightbox: false,
};

/** Opacity actually painted — behind-text images are capped. */
export function effectiveOpacity(layout: ImageLayout, opacity: number): number {
	return layout === "behind"
		? Math.min(opacity, RANGES.opacityBehindMax)
		: opacity;
}

/**
 * The only inline style the rich page ever emits: CSS custom properties built
 * from validated numbers. Both sanitizers rebuild it from the data-* attributes
 * and discard whatever `style` arrived.
 */
export function imageStyle(a: PageImageAttrs): string {
	const parts = [`--w: ${num(a.width)}%;`];
	if (FREE_LAYOUTS.includes(a.layout)) {
		parts.push(`--x: ${num(a.x)}%;`, `--y: ${num(a.y)}%;`);
	}
	const opacity = effectiveOpacity(a.layout, a.opacity);
	if (opacity < 100) parts.push(`--o: ${num(opacity / 100)};`);
	if (a.fx !== 50 || a.fy !== 50) {
		parts.push(`--fx: ${num(a.fx)}%;`, `--fy: ${num(a.fy)}%;`);
	}
	if (a.rotate !== 0) parts.push(`--rot: ${num(a.rotate)}deg;`);
	// "--w: 40%; --x: 10%;" — the canonical form browsers and happy-dom both
	// serialize unchanged, so editor and website HTML stay byte-identical.
	return parts.join(" ");
}

/** Normalise raw attribute values (from HTML, JSON or the editor). */
export function normalizeImageAttrs(
	raw: Partial<Record<string, unknown>>,
): PageImageAttrs {
	const layout = oneOf(raw.layout, IMAGE_LAYOUTS, DEFAULT_IMAGE_ATTRS.layout);
	const pixels = (v: unknown) =>
		v == null || v === ""
			? null
			: clampNumber(v, RANGES.pixels.min, RANGES.pixels.max, Number.NaN, 0) ||
				null;
	return {
		src: isSafeImageSrc(raw.src) ? String(raw.src).trim() : null,
		alt: typeof raw.alt === "string" ? raw.alt.slice(0, 500) : "",
		decorative: raw.decorative === true || raw.decorative === "true",
		caption: typeof raw.caption === "string" ? raw.caption.slice(0, 1000) : "",
		layout,
		align: oneOf(raw.align, IMAGE_ALIGNS, DEFAULT_IMAGE_ATTRS.align),
		width: clampNumber(raw.width, RANGES.width.min, RANGES.width.max, 100),
		x: clampNumber(raw.x, RANGES.x.min, RANGES.x.max, 0),
		y: clampNumber(raw.y, RANGES.y.min, RANGES.y.max, 0),
		opacity: clampNumber(
			raw.opacity,
			RANGES.opacity.min,
			RANGES.opacity.max,
			100,
			0,
		),
		rounded: raw.rounded === true || raw.rounded === "true",
		mobile: oneOf(raw.mobile, IMAGE_MOBILE, "auto"),
		naturalWidth: pixels(raw.naturalWidth),
		naturalHeight: pixels(raw.naturalHeight),
		fx: clampNumber(raw.fx, 0, 100, 50),
		fy: clampNumber(raw.fy, 0, 100, 50),
		rotate: clampNumber(raw.rotate, -15, 15, 0),
		shadow: raw.shadow === true || raw.shadow === "true",
		border: raw.border === true || raw.border === "true",
		lightbox: raw.lightbox === true || raw.lightbox === "true",
	};
}

/** `<span class="rc-img">` attributes, in a fixed order. */
export function imageWrapperAttrs(a: PageImageAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-img",
		"data-layout": a.layout,
	};
	if (a.layout === "block") out["data-align"] = a.align;
	out["data-width"] = num(a.width);
	if (FREE_LAYOUTS.includes(a.layout)) {
		out["data-x"] = num(a.x);
		out["data-y"] = num(a.y);
	}
	if (a.opacity < 100) out["data-opacity"] = num(a.opacity);
	if (a.rounded) out["data-rounded"] = "true";
	if (a.mobile !== "auto") out["data-mobile"] = a.mobile;
	if (a.decorative) out["data-decorative"] = "true";
	if (a.fx !== 50 || a.fy !== 50) {
		out["data-fx"] = num(a.fx);
		out["data-fy"] = num(a.fy);
	}
	if (a.rotate !== 0) out["data-rotate"] = num(a.rotate);
	if (a.shadow) out["data-shadow"] = "true";
	if (a.border) out["data-border"] = "true";
	if (a.lightbox) out["data-lightbox"] = "true";
	out.style = imageStyle(a);
	return out;
}

/** `<img>` attributes, in a fixed order. */
export function imageTagAttrs(a: PageImageAttrs): Record<string, string> {
	const out: Record<string, string> = {
		src: a.src ?? "",
		alt: a.decorative ? "" : a.alt,
	};
	if (a.naturalWidth && a.naturalHeight) {
		out.width = num(a.naturalWidth);
		out.height = num(a.naturalHeight);
	}
	out.loading = "lazy";
	out.decoding = "async";
	return out;
}

function readImageFromElement(
	element: HTMLElement,
): Partial<Record<string, unknown>> {
	const img =
		element.tagName === "IMG"
			? (element as HTMLImageElement)
			: element.querySelector("img");
	return {
		src: img?.getAttribute("src"),
		alt: img?.getAttribute("alt") ?? "",
		naturalWidth: img?.getAttribute("width"),
		naturalHeight: img?.getAttribute("height"),
	};
}

// ============================================================
// Page image — inline atom, 6 layouts
// ============================================================

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		pageImage: {
			insertPageImage: (
				attrs: Partial<PageImageAttrs> & { src: string },
			) => ReturnType;
			updatePageImage: (attrs: Partial<PageImageAttrs>) => ReturnType;
		};
		videoEmbed: {
			insertVideoEmbed: (attrs: {
				provider: VideoProvider;
				id: string;
				title?: string;
			}) => ReturnType;
		};
		cardGroup: {
			insertCardGroup: () => ReturnType;
			updateCardGroup: (attrs: Partial<CardGroupAttrs>) => ReturnType;
		};
		textBox: {
			insertTextBox: (attrs?: Partial<TextBoxAttrs>) => ReturnType;
			setTextBox: (attrs: Partial<TextBoxAttrs>) => ReturnType;
		};
		freeItem: {
			insertFreeItem: (attrs?: Partial<FreeItemAttrs>) => ReturnType;
			setFreeItem: (attrs: Partial<FreeItemAttrs>) => ReturnType;
		};
	}
}

/**
 * Attribute spec whose value is read/written only by the node itself: the
 * node's parse rule (getAttrs) and renderHTML own the HTML. TipTap lets an
 * attribute-level parseHTML override getAttrs unless it returns null.
 */
function attr(defaultValue: unknown): Attributes[string] {
	return {
		default: defaultValue,
		renderHTML: () => ({}),
		parseHTML: () => null,
	};
}

export const PageImage = Node.create({
	name: "pageImage",
	inline: true,
	group: "inline",
	atom: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_IMAGE_ATTRS).map(([key, value]) => [
				key,
				attr(value),
			]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "span.rc-img",
				priority: 60,
				getAttrs: (element) => {
					const el = element as HTMLElement;
					const a = normalizeImageAttrs({
						...readImageFromElement(el),
						caption: el.querySelector(".rc-img-cap")?.textContent ?? "",
						layout: el.getAttribute("data-layout"),
						align: el.getAttribute("data-align"),
						width: el.getAttribute("data-width"),
						x: el.getAttribute("data-x"),
						y: el.getAttribute("data-y"),
						opacity: el.getAttribute("data-opacity") ?? 100,
						rounded: el.getAttribute("data-rounded"),
						mobile: el.getAttribute("data-mobile"),
						decorative: el.getAttribute("data-decorative"),
						fx: el.getAttribute("data-fx"),
						fy: el.getAttribute("data-fy"),
						rotate: el.getAttribute("data-rotate"),
						shadow: el.getAttribute("data-shadow"),
						border: el.getAttribute("data-border"),
						lightbox: el.getAttribute("data-lightbox"),
					});
					return a.src ? a : false;
				},
			},
			// The existing editor's figure (other forms, pasted content).
			{
				tag: "figure.rt-figure",
				priority: 55,
				getAttrs: (element) => {
					const el = element as HTMLElement;
					const align = el.getAttribute("data-align");
					const a = normalizeImageAttrs({
						...readImageFromElement(el),
						caption: el.querySelector("figcaption")?.textContent ?? "",
						layout:
							align === "left"
								? "wrap-left"
								: align === "right"
									? "wrap-right"
									: "block",
						width: el.getAttribute("data-width") ?? 100,
					});
					return a.src ? a : false;
				},
			},
			{
				tag: "img[src]",
				getAttrs: (element) => {
					const a = normalizeImageAttrs(
						readImageFromElement(element as HTMLElement),
					);
					return a.src ? a : false;
				},
			},
		];
	},

	renderHTML({ node }) {
		const a = normalizeImageAttrs(node.attrs);
		const children: DOMOutputSpec[] = [["img", imageTagAttrs(a)]];
		if (a.caption) children.push(["span", { class: "rc-img-cap" }, a.caption]);
		return ["span", imageWrapperAttrs(a), ...children];
	},

	renderText({ node }) {
		return node.attrs.caption ? ` ${node.attrs.caption} ` : "";
	},

	addCommands() {
		return {
			insertPageImage:
				(attrs) =>
				({ commands }) =>
					commands.insertContent({
						type: this.name,
						attrs: normalizeImageAttrs({ ...DEFAULT_IMAGE_ATTRS, ...attrs }),
					}),
			updatePageImage:
				(attrs) =>
				({ commands }) =>
					commands.updateAttributes(this.name, attrs),
		};
	},
});

// ============================================================
// Video embed — YouTube / Vimeo only
// ============================================================

export const VideoEmbed = Node.create({
	name: "videoEmbed",
	group: "block",
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return { provider: attr("youtube"), id: attr(null), title: attr("") };
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-video",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					const provider = el.getAttribute("data-provider");
					const id = el.getAttribute("data-id");
					if (!isValidVideoId(provider, id)) return false;
					return {
						provider,
						id,
						title: (
							el.querySelector("iframe")?.getAttribute("title") ?? ""
						).slice(0, 300),
					};
				},
			},
			// A bare player iframe (pasted embed code) from an approved host.
			{
				tag: "iframe[src]",
				getAttrs: (element) => {
					const parsed = parseVideoUrl(
						(element as HTMLElement).getAttribute("src"),
					);
					return parsed ? { ...parsed, title: "" } : false;
				},
			},
		];
	},

	renderHTML({ node }) {
		const provider = oneOf(node.attrs.provider, VIDEO_PROVIDERS, "youtube");
		const id = String(node.attrs.id ?? "");
		const title =
			String(node.attrs.title ?? "").trim() ||
			(provider === "vimeo" ? "Vimeo" : "YouTube");
		return [
			"div",
			{ class: "rc-video", "data-provider": provider, "data-id": id },
			[
				"iframe",
				{
					src: isValidVideoId(provider, id)
						? videoEmbedSrc(provider, id)
						: "about:blank",
					title,
					loading: "lazy",
					allow:
						"accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
					allowfullscreen: "true",
					referrerpolicy: "strict-origin-when-cross-origin",
				},
			],
		];
	},

	addCommands() {
		return {
			insertVideoEmbed:
				(attrs) =>
				({ commands }) =>
					isValidVideoId(attrs.provider, attrs.id)
						? commands.insertContent({ type: this.name, attrs })
						: false,
		};
	},
});

// ============================================================
// Cards — group of (image, title, description, optional link)
// ============================================================

export type CardGroupAttrs = {
	columns: number;
	image: CardImagePosition;
	variant: CardVariant;
	ratio: CardRatio;
	layout: CardLayout;
	hover: CardHover;
};

export const DEFAULT_CARD_GROUP: CardGroupAttrs = {
	columns: 3,
	image: "top",
	variant: "border",
	ratio: "4:3",
	layout: "grid",
	hover: "none",
};

export type CardAttrs = {
	src: string | null;
	alt: string;
	decorative: boolean;
	naturalWidth: number | null;
	naturalHeight: number | null;
	href: string | null;
	newTab: boolean;
	icon: CardIcon;
	badge: string;
	btnLabel: string;
	btnHref: string | null;
	btnVariant: ButtonVariant;
};

export const DEFAULT_CARD: CardAttrs = {
	src: null,
	alt: "",
	decorative: false,
	naturalWidth: null,
	naturalHeight: null,
	href: null,
	newTab: false,
	icon: "none",
	badge: "",
	btnLabel: "",
	btnHref: null,
	btnVariant: "primary",
};

export function normalizeCardGroupAttrs(
	raw: Partial<Record<string, unknown>>,
): CardGroupAttrs {
	return {
		columns: clampNumber(
			raw.columns,
			RANGES.columns.min,
			RANGES.columns.max,
			3,
			0,
		),
		image: oneOf(raw.image, CARD_IMAGE_POSITIONS, "top"),
		variant: oneOf(raw.variant, CARD_VARIANTS, "border"),
		ratio: oneOf(raw.ratio, CARD_RATIOS, "4:3"),
		layout: oneOf(raw.layout, CARD_LAYOUTS, "grid"),
		hover: oneOf(raw.hover, CARD_HOVERS, "none"),
	};
}

export function normalizeCardAttrs(
	raw: Partial<Record<string, unknown>>,
): CardAttrs {
	const img = normalizeImageAttrs(raw);
	return {
		src: img.src,
		alt: img.alt,
		decorative: img.decorative,
		naturalWidth: img.naturalWidth,
		naturalHeight: img.naturalHeight,
		href: isSafeHref(raw.href) ? String(raw.href).trim() : null,
		newTab: raw.newTab === true || raw.newTab === "true",
		icon: oneOf(raw.icon, CARD_ICONS, "none"),
		badge: typeof raw.badge === "string" ? raw.badge.slice(0, 60) : "",
		btnLabel:
			typeof raw.btnLabel === "string" ? raw.btnLabel.slice(0, 80) : "",
		btnHref: isSafeHref(raw.btnHref) ? String(raw.btnHref).trim() : null,
		btnVariant: oneOf(raw.btnVariant, BUTTON_VARIANTS, "primary"),
	};
}

export function cardGroupWrapperAttrs(
	a: CardGroupAttrs,
): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-cards",
		"data-columns": num(a.columns),
		"data-image": a.image,
		"data-variant": a.variant,
		"data-ratio": a.ratio,
	};
	if (a.layout !== "grid") out["data-layout"] = a.layout;
	if (a.hover !== "none") out["data-hover"] = a.hover;
	return out;
}

export function cardImageAttrs(a: CardAttrs): Record<string, string> {
	return imageTagAttrs({
		...DEFAULT_IMAGE_ATTRS,
		src: a.src,
		alt: a.alt,
		decorative: a.decorative,
		naturalWidth: a.naturalWidth,
		naturalHeight: a.naturalHeight,
	});
}

/** Inline SVG chrome for a card icon (same allow-list as buttons). */
export function cardIconAttrs(icon: CardIcon): Record<string, string> {
	return {
		class: "rc-card-icon",
		"data-icon": icon,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "2",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
	};
}

/** The stretched link that makes a whole card clickable. */
export function cardLinkAttrs(
	a: CardAttrs,
	label: string,
): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-card-link",
		href: a.href ?? "#",
	};
	if (a.newTab) {
		out.target = "_blank";
		out.rel = "noopener noreferrer";
	}
	out["aria-label"] = label.slice(0, 300);
	return out;
}

export const CardGroup = Node.create({
	name: "cardGroup",
	group: "block",
	content: "card+",
	isolating: true,
	defining: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_CARD_GROUP).map(([key, value]) => [
				key,
				attr(value),
			]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-cards",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					return normalizeCardGroupAttrs({
						columns: el.getAttribute("data-columns"),
						image: el.getAttribute("data-image"),
						variant: el.getAttribute("data-variant"),
						ratio: el.getAttribute("data-ratio"),
						layout: el.getAttribute("data-layout"),
						hover: el.getAttribute("data-hover"),
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		return [
			"div",
			cardGroupWrapperAttrs(normalizeCardGroupAttrs(node.attrs)),
			0,
		];
	},

	addCommands() {
		return {
			insertCardGroup:
				() =>
				({ commands }) =>
					commands.insertContent({
						type: this.name,
						attrs: { ...DEFAULT_CARD_GROUP },
						content: [
							{
								type: "card",
								attrs: { ...DEFAULT_CARD },
								content: [{ type: "cardTitle" }, { type: "cardText" }],
							},
						],
					}),
			updateCardGroup:
				(attrs) =>
				({ commands }) =>
					commands.updateAttributes(this.name, attrs),
		};
	},
});

export const Card = Node.create({
	name: "card",
	content: "cardTitle cardText",
	isolating: true,
	defining: true,
	// Cards drag between groups (cross-group drag) — same kind everywhere.
	draggable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_CARD).map(([key, value]) => [key, attr(value)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "article.rc-card",
				contentElement: ".rc-card-body",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					const img = el.querySelector(".rc-card-media img");
					const link = el.querySelector("a.rc-card-link");
					const badge = el.querySelector(".rc-card-badge");
					const icon = el.querySelector("svg.rc-card-icon");
					const btn = el.querySelector("a.rc-card-btn");
					return normalizeCardAttrs({
						src: img?.getAttribute("src"),
						alt: img?.getAttribute("alt") ?? "",
						naturalWidth: img?.getAttribute("width"),
						naturalHeight: img?.getAttribute("height"),
						decorative: el.getAttribute("data-decorative"),
						href: link?.getAttribute("href"),
						newTab: link?.getAttribute("target") === "_blank",
						icon: icon?.getAttribute("data-icon"),
						badge: badge?.textContent ?? "",
						btnLabel: btn?.textContent ?? "",
						btnHref: btn?.getAttribute("href"),
						btnVariant: btn?.getAttribute("data-variant"),
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		const a = normalizeCardAttrs(node.attrs);
		const children: DOMOutputSpec[] = [];
		if (a.badge) {
			children.push([
				"span",
				{ class: "rc-card-badge" },
				a.badge,
			]);
		}
		if (a.src) {
			children.push([
				"div",
				{ class: "rc-card-media" },
				["img", cardImageAttrs(a)],
			]);
		}
		if (a.icon !== "none") {
			children.push([
				"svg",
				cardIconAttrs(a.icon),
				["path", { d: BUTTON_ICON_PATHS[a.icon] }],
			]);
		}
		children.push(["div", { class: "rc-card-body" }, 0]);
		if (a.btnLabel && a.btnHref) {
			children.push([
				"a",
				{
					class: "rc-btn rc-card-btn",
					"data-variant": a.btnVariant,
					href: a.btnHref,
				},
				a.btnLabel,
			]);
		}
		if (a.href) {
			const label = node.firstChild?.textContent?.trim() || a.href;
			children.push(["a", cardLinkAttrs(a, label)]);
		}
		const wrapper: Record<string, string> = { class: "rc-card" };
		if (a.decorative) wrapper["data-decorative"] = "true";
		return ["article", wrapper, ...children];
	},
});

export const CardTitle = Node.create({
	name: "cardTitle",
	content: "text*",
	marks: "",
	defining: true,

	parseHTML() {
		return [{ tag: "h3.rc-card-title", priority: 100 }];
	},

	renderHTML() {
		return ["h3", { class: "rc-card-title" }, 0];
	},
});

export const CardText = Node.create({
	name: "cardText",
	content: "text*",
	marks: "bold italic link",
	defining: true,

	parseHTML() {
		return [{ tag: "p.rc-card-text", priority: 100 }];
	},

	renderHTML() {
		return ["p", { class: "rc-card-text" }, 0];
	},
});

// ============================================================
// Free layout — <div class="rc-free-item" data-d="x y w r z" data-t data-m>
// ============================================================

/** A placed box: x/y/width in % of the section, rotation °, stacking z. */
export type FreeBox = { x: number; y: number; w: number; r: number; z: number };

export const FREE_BOX_DEFAULT: FreeBox = { x: 0, y: 0, w: 50, r: 0, z: 1 };
const BOX_RE = /^-?\d{1,3}(?:\.\d{1,2})?$/;

export function parseFreeBox(raw: unknown): FreeBox | null {
	if (typeof raw !== "string") return null;
	const t = raw.trim().split(/\s+/);
	if (t.length !== 5 || !t.every((v) => BOX_RE.test(v))) return null;
	const [x, y, w, r, z] = t.map(Number);
	return {
		x: Math.min(150, Math.max(-50, x)),
		y: Math.min(400, Math.max(-50, y)),
		w: Math.min(100, Math.max(5, w)),
		r: Math.min(180, Math.max(-180, r)),
		z: Math.min(50, Math.max(0, Math.round(z))),
	};
}

export function freeBoxToString(b: FreeBox): string {
	return `${num(b.x)} ${num(b.y)} ${num(b.w)} ${num(b.r)} ${num(b.z)}`;
}

export type FreeItemAttrs = {
	/** Desktop box — always present. */
	d: string;
	/** Tablet box — absent = same as desktop. */
	t: string;
	/** Phone box — absent = automatic (full width, in flow order). */
	m: string;
	lock: boolean;
	hidden: string; // space list of "desktop" | "tablet" | "mobile"
	name: string;
};

export const DEFAULT_FREE_ITEM: FreeItemAttrs = {
	d: freeBoxToString(FREE_BOX_DEFAULT),
	t: "",
	m: "",
	lock: false,
	hidden: "",
	name: "",
};

const FREE_HIDES = ["desktop", "tablet", "mobile"] as const;

export function normalizeFreeItemAttrs(
	raw: Partial<Record<string, unknown>>,
): FreeItemAttrs {
	const d = parseFreeBox(raw.d) ?? FREE_BOX_DEFAULT;
	const t = parseFreeBox(raw.t);
	const m = parseFreeBox(raw.m);
	const hidden =
		typeof raw.hidden === "string"
			? raw.hidden
					.split(/\s+/)
					.filter((v): v is (typeof FREE_HIDES)[number] =>
						(FREE_HIDES as readonly string[]).includes(v),
					)
					.join(" ")
			: "";
	return {
		d: freeBoxToString(d),
		t: t ? freeBoxToString(t) : "",
		m: m ? freeBoxToString(m) : "",
		lock: raw.lock === true || raw.lock === "true",
		hidden,
		name: typeof raw.name === "string" ? raw.name.slice(0, 60) : "",
	};
}

function freeBoxStyle(prefix: string, b: FreeBox): string {
	return `--${prefix}x: ${num(b.x)}%; --${prefix}y: ${num(b.y)}%; --${prefix}w: ${num(b.w)}%; --${prefix}r: ${num(b.r)}deg; --${prefix}z: ${num(b.z)};`;
}

export function freeItemAttrs(
	a: FreeItemAttrs,
): Record<string, string> {
	const d = parseFreeBox(a.d) ?? FREE_BOX_DEFAULT;
	const out: Record<string, string> = {
		class: "rc-free-item",
		"data-d": freeBoxToString(d),
		style: freeBoxStyle("d", d),
	};
	const t = parseFreeBox(a.t);
	if (t) {
		out["data-t"] = freeBoxToString(t);
		out.style += " " + freeBoxStyle("t", t);
	}
	const m = parseFreeBox(a.m);
	if (m) {
		out["data-m"] = freeBoxToString(m);
		out.style += " " + freeBoxStyle("m", m);
	}
	if (a.lock) out["data-lock"] = "true";
	if (a.hidden) out["data-hide"] = a.hidden;
	if (a.name) out["data-name"] = a.name;
	return out;
}

export const FreeItem = Node.create({
	name: "freeItem",
	// Joins "block" so it can sit inside a section; only a free-kind section
	// positions it — elsewhere it renders as a normal (full-width) block.
	// "block+" (not rcLayout): columns never nest inside a placed box.
	group: "block",
	content: "block+",
	isolating: true,
	defining: true,
	selectable: true,
	draggable: false, // moved by its own drag handle (position = attr)

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_FREE_ITEM).map(([key, value]) => [
				key,
				attr(value),
			]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-free-item",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					return normalizeFreeItemAttrs({
						d: el.getAttribute("data-d"),
						t: el.getAttribute("data-t"),
						m: el.getAttribute("data-m"),
						lock: el.getAttribute("data-lock"),
						hidden: el.getAttribute("data-hide"),
						name: el.getAttribute("data-name"),
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		return [
			"div",
			freeItemAttrs(normalizeFreeItemAttrs(node.attrs)),
			0,
		];
	},

	addCommands() {
		return {
			insertFreeItem:
				(attrs?: Partial<FreeItemAttrs>) =>
				({ commands }) =>
					commands.insertContent({
						type: this.name,
						attrs: { ...DEFAULT_FREE_ITEM, ...attrs },
						content: [{ type: "paragraph" }],
					}),
			setFreeItem:
				(attrs: Partial<FreeItemAttrs>) =>
				({ commands }) =>
					commands.updateAttributes(this.name, attrs),
		};
	},
});

// ============================================================
// Text box — <div class="rc-tbox" data-tbox="note|info|success|warning|tip">
// ============================================================

export const TEXT_BOX_STYLES = [
	"note",
	"info",
	"success",
	"warning",
	"tip",
] as const;
export type TextBoxStyle = (typeof TEXT_BOX_STYLES)[number];

export type TextBoxAttrs = {
	tbox: TextBoxStyle;
	title: string;
};

export const DEFAULT_TEXT_BOX: TextBoxAttrs = { tbox: "note", title: "" };

export function normalizeTextBoxAttrs(
	raw: Partial<Record<string, unknown>>,
): TextBoxAttrs {
	return {
		tbox: oneOf(raw.tbox, TEXT_BOX_STYLES, "note"),
		title: typeof raw.title === "string" ? raw.title.slice(0, 120) : "",
	};
}

export const TextBox = Node.create({
	name: "textBox",
	group: "block",
	content: "block+",
	isolating: true,
	defining: true,
	draggable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_TEXT_BOX).map(([key, value]) => [
				key,
				attr(value),
			]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-tbox",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					return normalizeTextBoxAttrs({
						tbox: el.getAttribute("data-tbox"),
						title: el.getAttribute("data-title"),
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		const a = normalizeTextBoxAttrs(node.attrs);
		const wrapper: Record<string, string> = {
			class: "rc-tbox",
			"data-tbox": a.tbox,
		};
		// Shown via CSS ::before — the content hole must be the only child.
		if (a.title) wrapper["data-title"] = a.title;
		return ["div", wrapper, 0];
	},

	addCommands() {
		return {
			insertTextBox:
				(attrs?: Partial<TextBoxAttrs>) =>
				({ commands }) =>
					commands.insertContent({
						type: this.name,
						attrs: { ...DEFAULT_TEXT_BOX, ...attrs },
						content: [{ type: "paragraph" }],
					}),
			setTextBox:
				(attrs: Partial<TextBoxAttrs>) =>
				({ commands }) =>
					commands.updateAttributes(this.name, attrs),
		};
	},
});

// ============================================================
// Tables — <figure class="rc-table"><table data-style>…</table><figcaption>
// ============================================================

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		pageTable: {
			insertPageTable: (opts?: {
				rows?: number;
				cols?: number;
				withHeaderRow?: boolean;
			}) => ReturnType;
			setTableStyle: (style: TableStyle | null) => ReturnType;
			setTableCaption: (caption: string) => ReturnType;
			setTableAlign: (align: TableAlign) => ReturnType;
			setTableWrap: (wrap: TableWrap) => ReturnType;
			setTableWidth: (width: TableWidth) => ReturnType;
			setTableMobile: (mobile: TableMobile) => ReturnType;
			toggleTableSticky: () => ReturnType;
			setCellBackground: (color: string | null) => ReturnType;
			setCellVAlign: (vAlign: TableVAlign | null) => ReturnType;
			sortTableRows: (colIndex: number, dir: "asc" | "desc") => ReturnType;
		};
	}
}

export type PageTableAttrs = {
	caption: string;
	tableStyle: TableStyle;
	align: TableAlign;
	wrap: TableWrap;
	width: TableWidth;
	mobile: TableMobile;
	sticky: boolean;
};

export const DEFAULT_PAGE_TABLE: PageTableAttrs = {
	caption: "",
	tableStyle: "grid",
	align: "left",
	wrap: "none",
	width: 100,
	mobile: "scroll",
	sticky: false,
};

export function normalizeTableAttrs(
	raw: Record<string, unknown>,
): PageTableAttrs {
	const enumOf = <T extends readonly string[]>(
		list: T,
		value: unknown,
		fallback: T[number],
	): T[number] =>
		typeof value === "string" && (list as readonly string[]).includes(value)
			? (value as T[number])
			: fallback;
	const width = Number(raw.width);
	return {
		caption: typeof raw.caption === "string" ? raw.caption.trim() : "",
		tableStyle: enumOf(TABLE_STYLES, raw.tableStyle, "grid"),
		align: enumOf(TABLE_ALIGNS, raw.align, "left"),
		wrap: enumOf(TABLE_WRAPS, raw.wrap, "none"),
		width: (TABLE_WIDTHS as readonly number[]).includes(width)
			? (width as TableWidth)
			: 100,
		mobile: enumOf(TABLE_MOBILES, raw.mobile, "scroll"),
		sticky: raw.sticky === true || raw.sticky === "true" || raw.sticky === "",
	};
}

/** The canonical attribute set on the <figure class="rc-table"> wrapper. */
export function tableWrapperAttrs(a: PageTableAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-table",
		"data-style": a.tableStyle,
		"data-align": a.align,
		"data-width": num(a.width),
		"data-wrap": a.wrap,
		"data-mobile": a.mobile,
	};
	if (a.sticky) out["data-sticky"] = "true";
	return out;
}

export const PageTable = Table.extend({
	// The whole table can be picked up and dropped elsewhere.
	draggable: true,

	addAttributes() {
		// Attribute parsers receive either <figure class="rc-table"> (our own
		// output) or a bare <table> (legacy / pasted HTML); a null result keeps
		// the default rather than overriding the rule's getAttrs.
		const fig = (element: HTMLElement) =>
			element.tagName === "FIGURE"
				? element
				: element.closest("figure.rc-table");
		const figAttr = (name: string) => (element: HTMLElement) =>
			fig(element)?.getAttribute(name);
		return {
			...this.parent?.(),
			caption: {
				default: "",
				parseHTML: (element: HTMLElement) =>
					fig(element)
						?.querySelector(":scope > figcaption")
						?.textContent?.trim() || null,
				renderHTML: () => ({}),
			},
			tableStyle: {
				default: "grid" as TableStyle,
				parseHTML: (element: HTMLElement) => {
					const table =
						element.tagName === "TABLE"
							? element
							: element.querySelector("table");
					return TABLE_STYLES.includes(
						table?.getAttribute("data-style") as TableStyle,
					)
						? table?.getAttribute("data-style")
						: null;
				},
				renderHTML: () => ({}),
			},
			align: {
				default: "left" as TableAlign,
				parseHTML: figAttr("data-align"),
				renderHTML: () => ({}),
			},
			wrap: {
				default: "none" as TableWrap,
				parseHTML: figAttr("data-wrap"),
				renderHTML: () => ({}),
			},
			width: {
				default: 100 as TableWidth,
				parseHTML: figAttr("data-width"),
				renderHTML: () => ({}),
			},
			mobile: {
				default: "scroll" as TableMobile,
				parseHTML: figAttr("data-mobile"),
				renderHTML: () => ({}),
			},
			sticky: {
				default: false,
				parseHTML: (element: HTMLElement) =>
					fig(element)?.getAttribute("data-sticky") === "true",
				renderHTML: () => ({}),
			},
		};
	},

	parseHTML() {
		return [
			{ tag: "figure.rc-table", contentElement: "table" },
			{ tag: "table" },
		];
	},

	renderHTML(props) {
		const a = normalizeTableAttrs(props.node.attrs);
		return [
			"figure",
			tableWrapperAttrs(a),
			["table", { "data-style": a.tableStyle }, ["tbody", 0]],
			["figcaption", {}, a.caption],
		];
	},

	addCommands() {
		return {
			...this.parent?.(),
			insertPageTable:
				({ rows = 3, cols = 3, withHeaderRow = true } = {}) =>
				({ chain }) =>
					chain().insertTable({ rows, cols, withHeaderRow }).run(),
			setTableStyle:
				(style: TableStyle | null) =>
				({ commands }) =>
					commands.updateAttributes("table", {
						tableStyle: style ?? "grid",
					}),
			setTableCaption:
				(caption: string) =>
				({ commands }) =>
					commands.updateAttributes("table", { caption }),
			setTableAlign:
				(align: TableAlign) =>
				({ commands }) =>
					commands.updateAttributes("table", { align }),
			setTableWrap:
				(wrap: TableWrap) =>
				({ commands }) =>
					commands.updateAttributes("table", { wrap }),
			setTableWidth:
				(width: TableWidth) =>
				({ commands }) =>
					commands.updateAttributes("table", { width }),
			setTableMobile:
				(mobile: TableMobile) =>
				({ commands }) =>
					commands.updateAttributes("table", { mobile }),
			toggleTableSticky:
				() =>
				({ commands, editor }) =>
					commands.updateAttributes("table", {
						sticky: !editor.getAttributes("table").sticky,
					}),
			setCellBackground:
				(color: string | null) =>
				({ commands }) =>
					["tableCell", "tableHeader"]
						.map((type) =>
							commands.updateAttributes(type, { backgroundColor: color }),
						)
						.some(Boolean),
			setCellVAlign:
				(vAlign: TableVAlign | null) =>
				({ commands }) =>
					["tableCell", "tableHeader"]
						.map((type) => commands.updateAttributes(type, { vAlign }))
						.some(Boolean),
			sortTableRows:
				(colIndex: number, dir: "asc" | "desc") =>
				({ tr, state, dispatch }) => {
					// Locate the table around the selection.
					const { $from } = state.selection;
					let tablePos = -1;
					let table: PMNode | null = null;
					for (let d = $from.depth; d >= 0; d--) {
						const n = $from.node(d);
						if (n.type.name === "table") {
							table = n;
							tablePos = $from.before(d);
							break;
						}
					}
					if (!table || tablePos < 0) return false;
					// Rows whose every cell is a header stay on top.
					const header: PMNode[] = [];
					const body: PMNode[] = [];
					table.forEach((row) => {
						let allTh = row.childCount > 0;
						row.forEach((cell) => {
							if (cell.type.name !== "tableHeader") allTh = false;
						});
						(allTh ? header : body).push(row);
					});
					const collator = new Intl.Collator(undefined, {
						numeric: true,
						sensitivity: "base",
					});
					const cellText = (row: PMNode) =>
						row.child(colIndex)?.textContent ?? "";
					body.sort((r1, r2) => {
						const c = collator.compare(cellText(r1), cellText(r2));
						return dir === "asc" ? c : -c;
					});
					if (dispatch) {
						tr.replaceWith(
							tablePos + 1,
							tablePos + 1 + table.content.size,
							Fragment.from([...header, ...body]),
						);
					}
					return true;
				},
		};
	},
});

const cellAttributes = {
	backgroundColor: {
		default: null,
		parseHTML: (element: HTMLElement) =>
			element.getAttribute("data-bg") || element.style.backgroundColor || null,
		renderHTML: (attributes: Record<string, unknown>) => {
			const value = attributes.backgroundColor;
			return typeof value === "string" && colorOrEmpty(value)
				? { "data-bg": value, style: `--cbg: ${value};` }
				: {};
		},
	},
	vAlign: {
		default: null,
		parseHTML: (element: HTMLElement) => {
			const v = element.getAttribute("data-valign");
			return TABLE_VALIGNS.includes(v as TableVAlign) ? v : null;
		},
		renderHTML: (attributes: Record<string, unknown>) =>
			attributes.vAlign ? { "data-valign": attributes.vAlign } : {},
	},
	num: {
		default: null,
		parseHTML: (element: HTMLElement) =>
			element.getAttribute("data-num") === "true" ? true : null,
		renderHTML: (attributes: Record<string, unknown>) =>
			attributes.num ? { "data-num": "true" } : {},
	},
};

export const PageTableCell = TableCell.extend({
	addAttributes() {
		return { ...this.parent?.(), ...cellAttributes };
	},
});

export const PageTableHeader = TableHeader.extend({
	addAttributes() {
		return { ...this.parent?.(), ...cellAttributes };
	},
});

export const PageTableRow = TableRow;

// ============================================================
// Links — "open in new tab" per link, safe schemes only
// ============================================================

export const PageLink = Link.extend({
	addAttributes() {
		return {
			href: {
				default: null,
				parseHTML: (element) => {
					const href = element.getAttribute("href");
					return isSafeHref(href) ? href : null;
				},
			},
			target: {
				default: null,
				parseHTML: (element) =>
					element.getAttribute("target") === "_blank" ? "_blank" : null,
			},
			title: {
				default: null,
				parseHTML: (element) => element.getAttribute("title"),
			},
			nofollow: {
				default: null,
				parseHTML: (element) =>
					/\bnofollow\b/.test(element.getAttribute("rel") ?? "") ? true : null,
				renderHTML: () => ({}),
			},
		};
	},

	parseHTML() {
		return [
			{
				tag: "a[href]",
				getAttrs: (element) =>
					isSafeHref((element as HTMLElement).getAttribute("href"))
						? null
						: false,
			},
		];
	},

	renderHTML({ mark, HTMLAttributes }) {
		const attrs: Record<string, string> = { href: HTMLAttributes.href ?? "#" };
		if (HTMLAttributes.target === "_blank") attrs.target = "_blank";
		if (HTMLAttributes.title) attrs.title = HTMLAttributes.title;
		const rel: string[] = [];
		if (HTMLAttributes.target === "_blank") rel.push("noopener", "noreferrer");
		if (mark.attrs.nofollow) rel.push("nofollow");
		if (rel.length) attrs.rel = rel.join(" ");
		return ["a", attrs, 0];
	},
}).configure({
	openOnClick: false,
	autolink: true,
	linkOnPaste: true,
	defaultProtocol: "https",
	HTMLAttributes: { target: null, rel: null, class: null },
	isAllowedUri: (url) => isSafeHref(url),
});

// ============================================================
// Buttons — <div class="rc-btns"> wrapping <a class="rc-btn"> atoms
// ============================================================

export const BUTTON_VARIANTS = [
	"primary",
	"secondary",
	"outline",
	"text",
] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

export const BUTTON_SIZES = ["sm", "md", "lg"] as const;
export type ButtonSize = (typeof BUTTON_SIZES)[number];

export const BUTTON_GROUP_ALIGNS = ["start", "center", "end"] as const;
export type ButtonGroupAlign = (typeof BUTTON_GROUP_ALIGNS)[number];

export const BUTTON_ICONS = [
	"arrow",
	"download",
	"external",
	"phone",
	"mail",
] as const;
export type ButtonIcon = (typeof BUTTON_ICONS)[number];

// Cards reuse the same icon allow-list, plus "none" (declared here to keep
// the value array after BUTTON_ICONS for module-init order).
export const CARD_ICONS = ["none", ...BUTTON_ICONS] as const;
export type CardIcon = (typeof CARD_ICONS)[number];

export const BUTTON_ICON_PATHS: Record<ButtonIcon, string> = {
	arrow: "M5 12h14m0 0-6-6m6 6-6 6",
	download: "M12 4v10m0 0 4-4m-4 4-4-4M5 19h14",
	external: "M14 4h6v6m0-6-9 9M19 13v6H5V6h7",
	phone:
		"M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
	mail: "M4 6h16v12H4zM4 7l8 6 8-6",
};

export type PageButtonAttrs = {
	label: string;
	href: string;
	target: "_blank" | null;
	variant: ButtonVariant;
	size: ButtonSize;
	icon: ButtonIcon | null;
};

export function normalizeButtonAttrs(
	raw: Record<string, unknown>,
): PageButtonAttrs {
	const enumOf = <T extends readonly string[]>(
		list: T,
		value: unknown,
		fallback: T[number],
	): T[number] =>
		typeof value === "string" && (list as readonly string[]).includes(value)
			? (value as T[number])
			: fallback;
	return {
		label: typeof raw.label === "string" ? raw.label.trim().slice(0, 120) : "",
		href: isSafeHref(raw.href) ? String(raw.href).trim() : "",
		target: raw.target === "_blank" ? "_blank" : null,
		variant: enumOf(BUTTON_VARIANTS, raw.variant, "primary"),
		size: enumOf(BUTTON_SIZES, raw.size, "md"),
		icon: enumOf(BUTTON_ICONS, raw.icon, "arrow"),
	};
}

export const ButtonGroup = Node.create({
	name: "buttonGroup",
	group: "block",
	content: "pageButton+",
	// A row of buttons — picked up and moved as one block.
	draggable: true,

	addAttributes() {
		return {
			align: {
				default: "start" as ButtonGroupAlign,
				parseHTML: (element) => {
					const v = element.getAttribute("data-align");
					return BUTTON_GROUP_ALIGNS.includes(v as ButtonGroupAlign) ? v : null;
				},
				renderHTML: (attributes) => ({ "data-align": attributes.align }),
			},
		};
	},

	parseHTML() {
		return [{ tag: "div.rc-btns" }];
	},

	renderHTML({ HTMLAttributes }) {
		// class first — the canonical attribute order the sanitizers also emit.
		return ["div", mergeAttributes({ class: "rc-btns" }, HTMLAttributes), 0];
	},
});

export const PageButton = Node.create({
	name: "pageButton",
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return {
			label: {
				default: "",
				parseHTML: (element) => element.textContent?.trim() || null,
				renderHTML: () => ({}),
			},
			href: {
				default: "",
				parseHTML: (element) => {
					const href = element.getAttribute("href");
					return isSafeHref(href) ? href : null;
				},
				renderHTML: () => ({}),
			},
			target: {
				default: null,
				parseHTML: (element) =>
					element.getAttribute("target") === "_blank" ? "_blank" : null,
				renderHTML: () => ({}),
			},
			variant: {
				default: "primary" as ButtonVariant,
				parseHTML: (element) =>
					BUTTON_VARIANTS.includes(
						element.getAttribute("data-variant") as ButtonVariant,
					)
						? element.getAttribute("data-variant")
						: null,
				renderHTML: () => ({}),
			},
			size: {
				default: "md" as ButtonSize,
				parseHTML: (element) =>
					BUTTON_SIZES.includes(element.getAttribute("data-size") as ButtonSize)
						? element.getAttribute("data-size")
						: null,
				renderHTML: () => ({}),
			},
			icon: {
				default: null,
				parseHTML: (element) =>
					BUTTON_ICONS.includes(element.getAttribute("data-icon") as ButtonIcon)
						? element.getAttribute("data-icon")
						: null,
				renderHTML: () => ({}),
			},
		};
	},

	parseHTML() {
		return [{ tag: "a.rc-btn" }];
	},

	renderHTML({ node }) {
		const a = normalizeButtonAttrs(node.attrs);
		const attrs: Record<string, string> = {
			class: "rc-btn",
			"data-variant": a.variant,
			"data-size": a.size,
			href: a.href || "#",
		};
		if (a.icon) attrs["data-icon"] = a.icon;
		if (a.target === "_blank") {
			attrs.target = "_blank";
			attrs.rel = "noopener noreferrer";
		}
		const children: DOMOutputSpec[] = [];
		if (a.icon) {
			children.push([
				"svg",
				{
					viewBox: "0 0 24 24",
					fill: "none",
					stroke: "currentColor",
					"stroke-width": "2",
					"stroke-linecap": "round",
					"stroke-linejoin": "round",
					"aria-hidden": "true",
				},
				["path", { d: BUTTON_ICON_PATHS[a.icon] }],
			]);
		}
		children.push(a.label as unknown as DOMOutputSpec);
		return ["a", attrs, ...children];
	},
});

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		richButtons: {
			insertButtonGroup: () => ReturnType;
		};
	}
}

const ButtonGroupCommands = Extension.create({
	name: "richButtons",

	addCommands() {
		return {
			insertButtonGroup:
				() =>
				({ chain, state }) => {
					const group = state.schema.nodes.buttonGroup;
					const button = state.schema.nodes.pageButton;
					if (!group || !button) return false;
					return chain()
						.insertContent(group.create(null, [button.create()]))
						.run();
				},
		};
	},
});

// ============================================================
// Extension set
// ============================================================

/**
 * H1–H6. The hero's page title is already the H1, so the designer warns when
 * another one is added (allowed, but bad for SEO); a heading's look can
 * differ from its level ("Style as H2").
 */
export const RICH_PAGE_HEADING_LEVELS = HEADING_LEVELS;

export function createRichPageExtensions(): AnyExtension[] {
	return [
		RichPageDocument,
		PageSection,
		StarterKit.configure({
			// The document's own node (content "pageSection+") replaces the
			// starter one — both are named "doc", so the starter one must go.
			document: false,
			heading: { levels: [...RICH_PAGE_HEADING_LEVELS] },
			link: false,
			// No automatic empty paragraph after a final card group / video: it
			// would be saved as a blank line the admin never typed. The gap
			// cursor still lets them click below and start a new paragraph.
			trailingNode: false,
		}),
		PageLink,
		TextAlign.configure({
			types: ["heading", "paragraph"],
			// Logical start / end follow the language direction; left / right
			// stay readable for content written before.
			alignments: [...BLOCK_ALIGNS],
		}),
		// Font size / color / family: the existing editor's text styles, kept
		// so content written with it (e.g. the 18px founder name) still renders.
		TextStyleKit.configure({
			lineHeight: false,
			backgroundColor: false,
			textStyle: false,
		}),
		PageTextStyle,
		RichTextFormats,
		Superscript,
		Subscript,
		Highlight,
		Kbd,
		Tooltip,
		Abbr,
		TextDirection,
		CustomStyle,
		Callout,
		DefinitionList,
		DefinitionTerm,
		DefinitionDesc,
		PageImage,
		VideoEmbed,
		CardGroup,
		Card,
		CardTitle,
		CardText,
		Columns,
		Column,
		Spacer,
		PageTable.configure({ resizable: false }),
		PageTableRow,
		PageTableHeader,
		PageTableCell,
		ButtonGroup,
		PageButton,
		ButtonGroupCommands,
		TextBox,
		FreeItem,
	];
}

/** Lookup used by tests and the sanitizers' docs — every class the schema emits. */
export const RICH_PAGE_CLASSES = [
	"rc-sec",
	"rc-sec-body",
	"rc-lead",
	"rc-small",
	"rc-caption",
	"rc-callout",
	"rc-callout-body",
	"rc-tip",
	"rc-cols",
	"rc-col",
	"rc-spacer",
	"rc-img",
	"rc-img-cap",
	"rc-video",
	"rc-cards",
	"rc-card",
	"rc-card-media",
	"rc-card-body",
	"rc-card-title",
	"rc-card-text",
	"rc-card-link",
	"rc-table",
	"rc-table-scroll",
	"rc-btns",
	"rc-btn",
	"rc-tbox",
	"rc-tbox-title",
	"rc-card-badge",
	"rc-card-icon",
	"rc-card-btn",
	"rc-free-item",
] as const;

export { mergeAttributes };
