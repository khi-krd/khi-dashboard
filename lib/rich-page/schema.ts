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
	type Schema,
} from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import {
	EXTRA_BLOCK_KINDS,
	EXTRA_COLUMN_BLOCKS,
	EXTRA_EXTENSIONS,
	type ExtraBlockKind,
	extraSkeleton,
} from "./extras";
import { BLOCK_ALIGNS, HEADING_LEVELS, normalizeNote } from "./formats";
import { hotspotAttr, normalizeHotspots } from "./hotspots";
import { ICON_NAMES } from "./icons";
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
	/** A card picture's share of a box with its own height, in percent (0 = automatic). */
	pic: { min: 10, max: 90 },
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

export const SECTION_WIDTHS = ["reading", "wide", "full", "custom"] as const;
export type SectionWidth = (typeof SECTION_WIDTHS)[number];

/**
 * "custom" is the Word-style page margin: the text area is the page minus a
 * start and an end margin, each a percentage of the page width. The start
 * margin is the right one in RTL, so a page keeps its shape in both languages.
 */
export const SECTION_MARGIN = { min: 0, max: 45, fallback: 8 } as const;

/**
 * Shape divider on a section's bottom (or top) edge (spec §16.4): a wave,
 * curve, slant or triangle painted in the NEXT section's colour so the two
 * join smoothly. One per section.
 */
export const SECTION_DIVIDERS = [
	"none",
	"wave",
	"curve",
	"slant",
	"triangle",
] as const;
export type SectionDivider = (typeof SECTION_DIVIDERS)[number];
export const DIVIDER_POSITIONS = ["bottom", "top"] as const;
export const DIVIDER_HEIGHT = { min: 24, max: 200, fallback: 72 } as const;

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

/** Section background videos: an image-style URL that points at a video file. */
const BG_VIDEO_FILE = /\.(?:mp4|webm|ogv|m4v)(?:\?[\w=&%.,-]*)?$/i;
export function isSafeBgVideo(value: unknown): value is string {
	return isSafeImageSrc(value) && BG_VIDEO_FILE.test((value as string).trim());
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
// Animations (spec §12) — entrance animation per section / free item,
// plus hover variants for images and table rows. Off by default;
// the stylesheet and the prefers-reduced-motion rule keep content
// visible when JS or motion is unavailable.
// ============================================================

export const ANIM_KINDS = [
	"none",
	"fade",
	"up",
	"down",
	"start",
	"end",
	"zoom",
] as const;
export type AnimKind = (typeof ANIM_KINDS)[number];

export const ANIM_DUR = { min: 0.2, max: 2, fallback: 0.6 } as const;
export const ANIM_DELAY_MAX = 3;

/**
 * Image look extras (spec §16.3): a shape mask and five filters. The filters
 * are percentages (blur in px) so every value is a whole number the sanitizers
 * can range-check; defaults emit nothing.
 */
export const IMAGE_MASKS = [
	"none",
	"circle",
	"rounded",
	"arch",
	"blob",
] as const;
export type ImageMask = (typeof IMAGE_MASKS)[number];
export const IMAGE_FILTERS = {
	fb: { min: 50, max: 150, fallback: 100 }, // brightness %
	fc: { min: 50, max: 150, fallback: 100 }, // contrast %
	fs: { min: 0, max: 200, fallback: 100 }, // saturation %
	fg: { min: 0, max: 100, fallback: 0 }, // grayscale %
	fbl: { min: 0, max: 10, fallback: 0 }, // blur px
} as const;

export const IMAGE_HOVERS = ["none", "zoom", "lift"] as const;
export type ImageHover = (typeof IMAGE_HOVERS)[number];
export const TABLE_HOVERS = ["none", "row"] as const;
export type TableHover = (typeof TABLE_HOVERS)[number];

export type AnimAttrs = {
	anim: AnimKind;
	/** Seconds. */
	animDur: number;
	/** Seconds. */
	animDelay: number;
};

export const DEFAULT_ANIM: AnimAttrs = {
	anim: "none",
	animDur: ANIM_DUR.fallback,
	animDelay: 0,
};

export function normalizeAnimAttrs(
	raw: Partial<Record<string, unknown>>,
): AnimAttrs {
	return {
		anim: oneOf(raw.anim, ANIM_KINDS, "none"),
		animDur: clampNumber(
			raw.animDur,
			ANIM_DUR.min,
			ANIM_DUR.max,
			ANIM_DUR.fallback,
			1,
		),
		animDelay: clampNumber(raw.animDelay, 0, ANIM_DELAY_MAX, 0, 1),
	};
}

/** `data-anim*` attributes — emitted only while an animation is chosen. */
export function animDataAttrs(a: AnimAttrs): Record<string, string> {
	if (a.anim === "none") return {};
	const out: Record<string, string> = {
		"data-anim": a.anim,
		"data-anim-dur": num(a.animDur),
	};
	if (a.animDelay > 0) out["data-anim-delay"] = num(a.animDelay);
	return out;
}

/**
 * `--ad` / `--add` custom properties appended to an element's style string —
 * the only channel CSS has for the duration/delay values.
 */
export function animStyleVars(a: AnimAttrs): string {
	if (a.anim === "none") return "";
	const parts = [`--ad: ${num(a.animDur)}s;`];
	if (a.animDelay > 0) parts.push(`--add: ${num(a.animDelay)}s;`);
	return parts.join(" ");
}

// ============================================================
// Section attributes → stored HTML
// ============================================================

export type SectionAttrs = {
	kind: SectionKind;
	width: SectionWidth;
	/** Start / end margins in % of the page width — only read when width is "custom". */
	marginStart: number;
	marginEnd: number;
	padTop: SectionPad;
	padBot: SectionPad;
	bg: SectionBg;
	/** Custom background / gradient start / overlay colour (hex or rgb()). */
	bgColor: string;
	bgColor2: string;
	bgImage: string | null;
	/** Muted looping video behind the section (the background image is its poster). */
	bgVideo: string | null;
	/** Subtle parallax of the background image (off with "reduce motion"). */
	bgParallax: boolean;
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
	/** Entrance animation (spec §12) — "none" emits nothing. */
	anim: AnimKind;
	animDur: number;
	animDelay: number;
	/** Shape divider on the bottom / top edge. */
	divider: SectionDivider;
	dividerPos: (typeof DIVIDER_POSITIONS)[number];
	/** The colour of the shape (hex / rgb); empty = the site surface colour. */
	dividerColor: string;
	dividerH: number;
	dividerFlip: boolean;
	/** Private admin note (§16.8): saved with the draft, never shown on the website. */
	note: string;
};

export const DEFAULT_SECTION_ATTRS: SectionAttrs = {
	kind: "text",
	width: "reading",
	marginStart: SECTION_MARGIN.fallback,
	marginEnd: SECTION_MARGIN.fallback,
	padTop: "m",
	padBot: "m",
	bg: "none",
	bgColor: "",
	bgColor2: "",
	bgImage: null,
	bgVideo: null,
	bgParallax: false,
	bgOverlay: "",
	bgOpacity: 60,
	minH: 0,
	anchor: "",
	hide: [],
	freeAr: 0,
	freeArT: 0,
	freeArM: 0,
	anim: "none",
	animDur: ANIM_DUR.fallback,
	animDelay: 0,
	divider: "none",
	dividerPos: "bottom",
	dividerColor: "",
	dividerH: DIVIDER_HEIGHT.fallback,
	dividerFlip: false,
	note: "",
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
		marginStart: clampNumber(
			raw.marginStart,
			SECTION_MARGIN.min,
			SECTION_MARGIN.max,
			SECTION_MARGIN.fallback,
			1,
		),
		marginEnd: clampNumber(
			raw.marginEnd,
			SECTION_MARGIN.min,
			SECTION_MARGIN.max,
			SECTION_MARGIN.fallback,
			1,
		),
		padTop: oneOf(raw.padTop, SECTION_PADS, "m"),
		padBot: oneOf(raw.padBot, SECTION_PADS, "m"),
		bg: oneOf(raw.bg, SECTION_BGS, "none"),
		bgColor: colorOrEmpty(raw.bgColor),
		bgColor2: colorOrEmpty(raw.bgColor2),
		bgImage: isSafeImageSrc(raw.bgImage) ? String(raw.bgImage).trim() : null,
		bgVideo: isSafeBgVideo(raw.bgVideo) ? String(raw.bgVideo).trim() : null,
		bgParallax: raw.bgParallax === true || raw.bgParallax === "true",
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
		...normalizeAnimAttrs(raw),
		divider: oneOf(raw.divider, SECTION_DIVIDERS, "none"),
		dividerPos: oneOf(raw.dividerPos, DIVIDER_POSITIONS, "bottom"),
		dividerColor: colorOrEmpty(raw.dividerColor),
		dividerH: clampNumber(
			raw.dividerH,
			DIVIDER_HEIGHT.min,
			DIVIDER_HEIGHT.max,
			DIVIDER_HEIGHT.fallback,
			0,
		),
		dividerFlip: raw.dividerFlip === true || raw.dividerFlip === "true",
		note: normalizeNote(raw.note) ?? "",
	};
}

/** Canonical style for a section — custom props only, rebuilt from data-*. */
export function sectionStyle(a: SectionAttrs): string {
	const parts = [
		`--pt: ${num(SECTION_PAD_REM[a.padTop])}rem;`,
		`--pb: ${num(SECTION_PAD_REM[a.padBot])}rem;`,
	];
	if (a.width === "custom") {
		parts.push(`--ms: ${num(a.marginStart)};`, `--me: ${num(a.marginEnd)};`);
	}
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
	const animVars = animStyleVars(a);
	if (animVars) parts.push(animVars);
	if (a.divider !== "none") {
		parts.push(`--dvh: ${num(a.dividerH)}px;`);
		if (a.dividerColor) parts.push(`--dvc: ${a.dividerColor};`);
	}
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
	if (a.width === "custom") {
		out["data-ms"] = num(a.marginStart);
		out["data-me"] = num(a.marginEnd);
	}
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
		if (a.bgVideo) out["data-bg-video"] = a.bgVideo;
		if (a.bgParallax) out["data-bg-parallax"] = "true";
	}
	if (a.minH > 0) out["data-min-h"] = num(a.minH);
	if (a.freeAr > 0) out["data-free-ar"] = num(a.freeAr);
	if (a.freeArT > 0) out["data-free-art"] = num(a.freeArT);
	if (a.freeArM > 0) out["data-free-arm"] = num(a.freeArM);
	if (a.anchor) out.id = a.anchor;
	if (a.hide.length) out["data-hide"] = a.hide.join(" ");
	Object.assign(out, animDataAttrs(a));
	if (a.divider !== "none") {
		out["data-divider"] = a.divider;
		if (a.dividerPos === "top") out["data-divider-pos"] = "top";
		if (a.dividerH !== DIVIDER_HEIGHT.fallback) {
			out["data-divider-h"] = num(a.dividerH);
		}
		if (a.dividerFlip) out["data-divider-flip"] = "true";
		if (a.dividerColor) out["data-divider-color"] = a.dividerColor;
	}
	out.style = sectionStyle(a);
	if (a.note) out["data-note"] = a.note;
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
				marginStart: element.getAttribute("data-ms"),
				marginEnd: element.getAttribute("data-me"),
				padTop: element.getAttribute("data-pad-top"),
				padBot: element.getAttribute("data-pad-bot"),
				bg: element.getAttribute("data-bg"),
				bgColor: element.getAttribute("data-bg-color"),
				bgColor2: element.getAttribute("data-bg-color2"),
				bgImage: element.getAttribute("data-bg-image"),
				bgVideo: element.getAttribute("data-bg-video"),
				bgParallax: element.getAttribute("data-bg-parallax"),
				bgOverlay: element.getAttribute("data-bg-overlay"),
				bgOpacity: element.getAttribute("data-bg-opacity"),
				minH: element.getAttribute("data-min-h"),
				freeAr: element.getAttribute("data-free-ar"),
				freeArT: element.getAttribute("data-free-art"),
				freeArM: element.getAttribute("data-free-arm"),
				anchor: element.getAttribute("id"),
				hide: element.getAttribute("data-hide"),
				anim: element.getAttribute("data-anim"),
				animDur: element.getAttribute("data-anim-dur"),
				animDelay: element.getAttribute("data-anim-delay"),
				divider: element.getAttribute("data-divider"),
				dividerPos: element.getAttribute("data-divider-pos"),
				dividerColor: element.getAttribute("data-divider-color"),
				dividerH: element.getAttribute("data-divider-h"),
				dividerFlip: element.getAttribute("data-divider-flip"),
				note: element.getAttribute("data-note"),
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
export const COLUMN_CONTENT = `(paragraph | heading | bulletList | orderedList | definitionList | blockquote | callout | codeBlock | horizontalRule | cardGroup | videoEmbed | spacer | aboutTimeline | aboutStats | aboutQuote | aboutFaq | aboutLogos | aboutGallery | aboutMap | aboutSocial | aboutIcon | aboutShape | aboutToc | ${EXTRA_COLUMN_BLOCKS.join(" | ")})+`;

export type ColumnsAttrs = {
	/** Percent per column, in document order; adds up to 100. */
	widths: number[];
	/** On phones the columns stack; "reverse" puts the last one first. */
	stack: ColumnStack;
	/** 1-based column that stays in view while the others scroll (desktop only); 0 = none. */
	sticky: number;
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
		sticky: clampNumber(raw.sticky, 0, count, 0, 0),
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
	if (a.sticky > 0) out["data-sticky"] = num(a.sticky);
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
			sticky: attr(0),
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
							sticky: el.getAttribute("data-sticky"),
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
	/** Hover effect (spec §12) — "none" emits nothing. */
	hover: ImageHover;
	mask: ImageMask;
	fb: number;
	fc: number;
	fs: number;
	fg: number;
	fbl: number;
	/** Hotspots (§16.3) in their canonical stored form — see hotspots.ts. "" = none. */
	hs: string;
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
	hover: "none",
	mask: "none",
	fb: 100,
	fc: 100,
	fs: 100,
	fg: 0,
	fbl: 0,
	hs: "",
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
	if (a.fb !== 100) parts.push(`--fb: ${num(a.fb / 100)};`);
	if (a.fc !== 100) parts.push(`--fc: ${num(a.fc / 100)};`);
	if (a.fs !== 100) parts.push(`--fs: ${num(a.fs / 100)};`);
	if (a.fg !== 0) parts.push(`--fg: ${num(a.fg / 100)};`);
	if (a.fbl !== 0) parts.push(`--fbl: ${num(a.fbl)}px;`);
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
		hover: oneOf(raw.hover, IMAGE_HOVERS, "none"),
		mask: oneOf(raw.mask, IMAGE_MASKS, "none"),
		fb: filterValue(raw.fb, "fb"),
		fc: filterValue(raw.fc, "fc"),
		fs: filterValue(raw.fs, "fs"),
		fg: filterValue(raw.fg, "fg"),
		fbl: filterValue(raw.fbl, "fbl"),
		hs: hotspotAttr(raw.hs, isSafeHref),
	};
}

/** The picture's hotspots, ready for the editor and the renderer. */
export const hotspotsOf = (a: { hs?: unknown }) =>
	normalizeHotspots(a.hs, isSafeHref);

function filterValue(value: unknown, key: keyof typeof IMAGE_FILTERS) {
	const f = IMAGE_FILTERS[key];
	return clampNumber(value, f.min, f.max, f.fallback, 0);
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
	if (a.hover !== "none") out["data-hover"] = a.hover;
	if (a.mask !== "none") out["data-mask"] = a.mask;
	if (a.fb !== 100) out["data-fb"] = num(a.fb);
	if (a.fc !== 100) out["data-fc"] = num(a.fc);
	if (a.fs !== 100) out["data-fs"] = num(a.fs);
	if (a.fg !== 0) out["data-fg"] = num(a.fg);
	if (a.fbl !== 0) out["data-fbl"] = num(a.fbl);
	if (a.hs) out["data-hs"] = a.hs;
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
			insertVideoEmbed: (
				attrs: Partial<VideoEmbedAttrs> & {
					provider: VideoProvider;
					id: string;
				},
			) => ReturnType;
			/** A player for an uploaded or direct video file (mp4, webm…). */
			insertVideoFile: (
				attrs: Partial<VideoEmbedAttrs> & { file: string },
			) => ReturnType;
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
		aboutBlockInserts: {
			insertAboutBlock: (kind: AboutBlockKind) => ReturnType;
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
						hover: el.getAttribute("data-hover"),
						mask: el.getAttribute("data-mask"),
						fb: el.getAttribute("data-fb"),
						fc: el.getAttribute("data-fc"),
						fs: el.getAttribute("data-fs"),
						fg: el.getAttribute("data-fg"),
						fbl: el.getAttribute("data-fbl"),
						hs: el.getAttribute("data-hs"),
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

export type VideoEmbedAttrs = {
	provider: VideoProvider;
	id: string | null;
	title: string;
	/** Uploaded video file URL — when set, renders <video> not an iframe. */
	file: string | null;
	poster: string | null;
	autoplay: boolean;
	/** Player width in percent of the content width (RANGES.width). 100 = the whole line. */
	width: number;
	/** Where a narrower player sits on its line — physical, like a picture's. */
	align: ImageAlign;
};

export const DEFAULT_VIDEO_EMBED: VideoEmbedAttrs = {
	provider: "youtube",
	id: null,
	title: "",
	file: null,
	poster: null,
	autoplay: false,
	width: 100,
	align: "center",
};

export function normalizeVideoEmbed(
	raw: Partial<Record<string, unknown>>,
): VideoEmbedAttrs {
	return {
		provider: oneOf(raw.provider, VIDEO_PROVIDERS, "youtube"),
		id: typeof raw.id === "string" ? raw.id : null,
		title: aboutText(raw.title, 300),
		file: isSafeImageSrc(raw.file) ? String(raw.file).trim() : null,
		poster: isSafeImageSrc(raw.poster) ? String(raw.poster).trim() : null,
		autoplay: aboutBool(raw.autoplay),
		width: clampNumber(raw.width, RANGES.width.min, RANGES.width.max, 100),
		align: oneOf(raw.align, IMAGE_ALIGNS, "center"),
	};
}

/**
 * `<div class="rc-video">` size attributes. A full-width player (the default, and every video
 * stored before players could be resized) writes nothing, so old pages stay byte-identical.
 * Both sanitizers rebuild the style from the data attributes and discard whatever arrived.
 */
export function videoSizeAttrs(a: VideoEmbedAttrs): Record<string, string> {
	const out: Record<string, string> = {};
	if (a.width < 100) {
		out["data-width"] = num(a.width);
		if (a.align !== "center") out["data-align"] = a.align;
		out.style = `--w: ${num(a.width)}%;`;
	}
	return out;
}

/** The address a player came from — what "show as a link" writes back into the text. */
export function videoPageUrl(a: VideoEmbedAttrs): string | null {
	if (a.file) return a.file;
	if (!isValidVideoId(a.provider, a.id)) return null;
	return a.provider === "vimeo"
		? `https://vimeo.com/${a.id}`
		: `https://www.youtube.com/watch?v=${a.id}`;
}

/** Direct video files the player can show without a provider (mp4, webm, ogv, m4v). */
export function isVideoFileUrl(value: unknown): value is string {
	return isSafeBgVideo(value);
}

/** Embed URL with the autoplay flags the provider understands. */
export function videoEmbedSrcAuto(
	provider: VideoProvider,
	id: string,
	autoplay: boolean,
): string {
	const base = videoEmbedSrc(provider, id);
	if (!autoplay) return base;
	const sep = base.includes("?") ? "&" : "?";
	return provider === "vimeo"
		? `${base}${sep}autoplay=1&muted=1&loop=1`
		: `${base}${sep}autoplay=1&mute=1&loop=1&playlist=${id}`;
}

export const VideoEmbed = Node.create({
	name: "videoEmbed",
	group: "block",
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_VIDEO_EMBED).map(([key, value]) => [
				key,
				attr(value),
			]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-video",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					const provider = el.getAttribute("data-provider");
					const id = el.getAttribute("data-id");
					const file = el.getAttribute("data-file");
					const iframe = el.querySelector("iframe");
					const video = el.querySelector("video");
					return normalizeVideoEmbed({
						provider: isValidVideoId(provider, id) ? provider : undefined,
						id: isValidVideoId(provider, id) ? id : undefined,
						file: file ?? video?.getAttribute("src"),
						poster:
							el.getAttribute("data-poster") ?? video?.getAttribute("poster"),
						autoplay:
							el.getAttribute("data-autoplay") === "true" ||
							video?.hasAttribute("autoplay") === true,
						title: (
							iframe?.getAttribute("title") ??
							el.getAttribute("data-title") ??
							""
						).slice(0, 300),
						width: el.getAttribute("data-width") ?? 100,
						align: el.getAttribute("data-align"),
					});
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
		const a = normalizeVideoEmbed(node.attrs);
		if (a.file) {
			const kid: DOMOutputSpec = [
				"video",
				{
					class: "rc-video-player",
					controls: "true",
					preload: "metadata",
					playsinline: "true",
					src: a.file,
					...(a.poster ? { poster: a.poster } : {}),
					...(a.autoplay
						? { autoplay: "true", muted: "true", loop: "true" }
						: {}),
				},
			];
			return [
				"div",
				{
					class: "rc-video rc-video-file",
					"data-file": a.file,
					...(a.poster ? { "data-poster": a.poster } : {}),
					...(a.autoplay ? { "data-autoplay": "true" } : {}),
					...videoSizeAttrs(a),
				},
				kid,
			];
		}
		const provider = oneOf(a.provider, VIDEO_PROVIDERS, "youtube");
		const id = String(a.id ?? "");
		const title =
			a.title.trim() || (provider === "vimeo" ? "Vimeo" : "YouTube");
		return [
			"div",
			{
				class: "rc-video",
				"data-provider": provider,
				"data-id": id,
				...(a.poster ? { "data-poster": a.poster } : {}),
				...(a.autoplay ? { "data-autoplay": "true" } : {}),
				...videoSizeAttrs(a),
			},
			[
				"iframe",
				{
					src: isValidVideoId(provider, id)
						? videoEmbedSrcAuto(provider, id, a.autoplay)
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
						? commands.insertContent({
								type: this.name,
								attrs: normalizeVideoEmbed({
									...DEFAULT_VIDEO_EMBED,
									...attrs,
								}),
							})
						: false,
			insertVideoFile:
				(attrs) =>
				({ commands }) =>
					isSafeImageSrc(attrs.file)
						? commands.insertContent({
								type: this.name,
								attrs: normalizeVideoEmbed({
									...DEFAULT_VIDEO_EMBED,
									...attrs,
								}),
							})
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
	/**
	 * In a floating box with its own height: the picture's share of the box in percent (10–90),
	 * or 0 = automatic (the picture ratio, at most about two thirds of the box). Nothing in a row
	 * that flows with the text — there the picture ratio alone sets the picture.
	 */
	pic: number;
};

export const DEFAULT_CARD_GROUP: CardGroupAttrs = {
	columns: 3,
	image: "top",
	variant: "border",
	ratio: "4:3",
	layout: "grid",
	hover: "none",
	pic: 0,
};

/** 0 = automatic; otherwise a whole percent inside RANGES.pic. */
export function picShare(raw: unknown): number {
	const n =
		typeof raw === "number"
			? raw
			: typeof raw === "string"
				? Number.parseFloat(raw)
				: Number.NaN;
	if (!Number.isFinite(n) || n <= 0) return 0;
	return Math.round(Math.min(RANGES.pic.max, Math.max(RANGES.pic.min, n)));
}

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
		pic: picShare(raw.pic),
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
		btnLabel: typeof raw.btnLabel === "string" ? raw.btnLabel.slice(0, 80) : "",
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
	if (a.pic > 0) {
		out["data-pic"] = num(a.pic);
		out.style = `--pic: ${num(a.pic)}%;`;
	}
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
						pic: el.getAttribute("data-pic"),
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
			children.push(["span", { class: "rc-card-badge" }, a.badge]);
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
// Free layout — <div class="rc-free-item" data-d="x y w r z [h]" data-t data-m>
// ============================================================

/**
 * A placed box: x/y/width in % of the section, rotation °, stacking z, and an optional minimum
 * height `h` in % of the section's height (0 = automatic: as tall as the content).
 */
export type FreeBox = {
	x: number;
	y: number;
	w: number;
	r: number;
	z: number;
	h: number;
};

export const FREE_BOX_DEFAULT: FreeBox = {
	x: 0,
	y: 0,
	w: 50,
	r: 0,
	z: 1,
	h: 0,
};
const BOX_RE = /^-?\d{1,3}(?:\.\d{1,2})?$/;

/**
 * "x y w r z" (the original five numbers) or "x y w r z h". An automatic height is never written
 * out, so every box saved before heights existed keeps its exact stored form.
 */
export function parseFreeBox(raw: unknown): FreeBox | null {
	if (typeof raw !== "string") return null;
	const t = raw.trim().split(/\s+/);
	if ((t.length !== 5 && t.length !== 6) || !t.every((v) => BOX_RE.test(v)))
		return null;
	const [x, y, w, r, z, h = 0] = t.map(Number);
	return {
		x: Math.min(150, Math.max(-50, x)),
		y: Math.min(400, Math.max(-50, y)),
		w: Math.min(100, Math.max(5, w)),
		r: Math.min(180, Math.max(-180, r)),
		z: Math.min(50, Math.max(0, Math.round(z))),
		h: h <= 0 ? 0 : Math.min(400, Math.max(3, h)),
	};
}

/** Two decimals at most — the only form `parseFreeBox` (and both sanitizers) accept. */
const round2 = (n: number) =>
	Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;

export function freeBoxToString(b: FreeBox): string {
	const five = `${num(round2(b.x))} ${num(round2(b.y))} ${num(round2(b.w))} ${num(round2(b.r))} ${num(round2(b.z))}`;
	// Same limits as parseFreeBox: automatic (0) is left out; anything else is 3–400.
	const h = b.h > 0 ? Math.min(400, Math.max(3, round2(b.h))) : 0;
	return h > 0 ? `${five} ${num(h)}` : five;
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
	/** Entrance animation (spec §12) — "none" emits nothing. */
	anim: AnimKind;
	animDur: number;
	animDelay: number;
};

export const DEFAULT_FREE_ITEM: FreeItemAttrs = {
	d: freeBoxToString(FREE_BOX_DEFAULT),
	t: "",
	m: "",
	lock: false,
	hidden: "",
	name: "",
	anim: "none",
	animDur: ANIM_DUR.fallback,
	animDelay: 0,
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
		...normalizeAnimAttrs(raw),
	};
}

function freeBoxStyle(prefix: string, b: FreeBox): string {
	const base = `--${prefix}x: ${num(b.x)}%; --${prefix}y: ${num(b.y)}%; --${prefix}w: ${num(b.w)}%; --${prefix}r: ${num(b.r)}deg; --${prefix}z: ${num(b.z)};`;
	return b.h > 0 ? `${base} --${prefix}h: ${num(b.h)}%;` : base;
}

export function freeItemAttrs(a: FreeItemAttrs): Record<string, string> {
	const d = parseFreeBox(a.d) ?? FREE_BOX_DEFAULT;
	const na = normalizeAnimAttrs(a);
	const animVars = animStyleVars(na);
	const out: Record<string, string> = {
		class: "rc-free-item",
		"data-d": freeBoxToString(d),
		style: freeBoxStyle("d", d) + (animVars ? " " + animVars : ""),
		...animDataAttrs(na),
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
						anim: el.getAttribute("data-anim"),
						animDur: el.getAttribute("data-anim-dur"),
						animDelay: el.getAttribute("data-anim-delay"),
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		return ["div", freeItemAttrs(normalizeFreeItemAttrs(node.attrs)), 0];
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
	"outline",
	"plain",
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
	/** Row hover highlight (spec §12) — "none" emits nothing. */
	hover: TableHover;
};

export const DEFAULT_PAGE_TABLE: PageTableAttrs = {
	caption: "",
	tableStyle: "grid",
	align: "left",
	wrap: "none",
	width: 100,
	mobile: "scroll",
	sticky: false,
	hover: "none",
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
		hover: enumOf(TABLE_HOVERS, raw.hover, "none"),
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
	if (a.hover !== "none") out["data-hover"] = a.hover;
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
			hover: {
				default: "none" as TableHover,
				parseHTML: figAttr("data-hover"),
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
		return [{ tag: "a.rc-btn", priority: 60 }];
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

// ============================================================
// About blocks — timeline, stats, quote, FAQ, logos, gallery,
// map, social links, icon, shapes, table of contents
// ============================================================

const aboutText = (v: unknown, max: number) =>
	typeof v === "string" ? v.trim().slice(0, max) : "";

const aboutBool = (v: unknown) => v === true || v === "true";

/** Plain image attrs shared by quote photo / logo / gallery items. */
export type AboutImageAttrs = {
	src: string | null;
	alt: string;
	decorative: boolean;
};

export const DEFAULT_ABOUT_IMAGE: AboutImageAttrs = {
	src: null,
	alt: "",
	decorative: false,
};

export function normalizeAboutImage(
	raw: Partial<Record<string, unknown>>,
): AboutImageAttrs {
	const decorative = aboutBool(raw.decorative);
	return {
		src: isSafeImageSrc(raw.src) ? String(raw.src).trim() : null,
		alt: decorative ? "" : aboutText(raw.alt, 300),
		decorative,
	};
}

function aboutImageAttrs(a: AboutImageAttrs): Record<string, string> {
	const out: Record<string, string> = {};
	if (a.src) out.src = a.src;
	out.alt = a.decorative ? "" : a.alt || "";
	if (a.decorative) out["data-decorative"] = "true";
	return out;
}

// ---------- Timeline ----------

export const Timeline = Node.create({
	name: "aboutTimeline",
	group: "block",
	content: "timelineItem+",

	parseHTML() {
		return [{ tag: "div.rc-tl" }];
	},
	renderHTML() {
		return ["div", { class: "rc-tl" }, 0];
	},
});

export const TimelineItem = Node.create({
	name: "timelineItem",
	content: "tlHead block+",

	parseHTML() {
		return [{ tag: "div.rc-tl-item" }];
	},
	renderHTML() {
		return ["div", { class: "rc-tl-item" }, 0];
	},
});

export const TlHead = Node.create({
	name: "tlHead",
	content: "tlWhen tlTitle",

	parseHTML() {
		return [{ tag: "div.rc-tl-head" }];
	},
	renderHTML() {
		return ["div", { class: "rc-tl-head" }, 0];
	},
});

export const TlWhen = Node.create({
	name: "tlWhen",
	content: "text*",

	parseHTML() {
		return [{ tag: "span.rc-tl-when", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["span", { class: "rc-tl-when" }, 0];
	},
});

export const TlTitle = Node.create({
	name: "tlTitle",
	content: "text*",

	parseHTML() {
		return [{ tag: "p.rc-tl-title", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["p", { class: "rc-tl-title" }, 0];
	},
});

// ---------- Stats ----------

export const STAT_COLS = [2, 3, 4] as const;
export const STAT_DIGITS = ["auto", "latin", "arabic"] as const;
export type StatDigits = (typeof STAT_DIGITS)[number];

export type AboutStatsAttrs = { cols: number; digits: StatDigits };
export const DEFAULT_ABOUT_STATS: AboutStatsAttrs = { cols: 0, digits: "auto" };

export function normalizeAboutStats(
	raw: Partial<Record<string, unknown>>,
): AboutStatsAttrs {
	const cols = Number(raw.cols);
	return {
		cols: STAT_COLS.includes(cols as (typeof STAT_COLS)[number]) ? cols : 0,
		digits: oneOf(raw.digits, STAT_DIGITS, "auto"),
	};
}

export function aboutStatsAttrs(a: AboutStatsAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-stats" };
	if (a.cols) out["data-cols"] = String(a.cols);
	if (a.digits !== "auto") out["data-digits"] = a.digits;
	return out;
}

export const AboutStats = Node.create({
	name: "aboutStats",
	group: "block",
	content: "statItem+",

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_STATS).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-stats",
				getAttrs: (el) =>
					normalizeAboutStats({
						cols: (el as HTMLElement).getAttribute("data-cols"),
						digits: (el as HTMLElement).getAttribute("data-digits"),
					}),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", aboutStatsAttrs(normalizeAboutStats(node.attrs)), 0];
	},
});

export const StatItem = Node.create({
	name: "statItem",
	content: "statNum statLabel",

	parseHTML() {
		return [{ tag: "div.rc-stat" }];
	},
	renderHTML() {
		return ["div", { class: "rc-stat" }, 0];
	},
});

export const StatNum = Node.create({
	name: "statNum",
	content: "text*",

	parseHTML() {
		return [{ tag: "span.rc-stat-num", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["span", { class: "rc-stat-num" }, 0];
	},
});

export const StatLabel = Node.create({
	name: "statLabel",
	content: "text*",

	parseHTML() {
		return [{ tag: "span.rc-stat-label", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["span", { class: "rc-stat-label" }, 0];
	},
});

// ---------- Quote / testimonial ----------

export type AboutQuoteAttrs = AboutImageAttrs;
export const DEFAULT_ABOUT_QUOTE: AboutQuoteAttrs = { ...DEFAULT_ABOUT_IMAGE };

export const AboutQuote = Node.create({
	name: "aboutQuote",
	group: "block",
	content: "quoteText quoteWho",

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_QUOTE).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "figure.rc-quote",
				getAttrs: (el) => {
					const img = (el as HTMLElement).querySelector("img.rc-quote-photo");
					return normalizeAboutImage({
						src: img?.getAttribute("src"),
						alt: img?.getAttribute("alt"),
						decorative: img?.getAttribute("data-decorative"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		const a = normalizeAboutImage(node.attrs);
		const kids: DOMOutputSpec[] = [];
		if (a.src) {
			kids.push(["img", { class: "rc-quote-photo", ...aboutImageAttrs(a) }]);
		}
		kids.push(0 as unknown as DOMOutputSpec);
		return ["figure", { class: "rc-quote" }, ...kids];
	},
});

export const QuoteText = Node.create({
	name: "quoteText",
	content: "inline*",

	parseHTML() {
		return [{ tag: "blockquote.rc-quote-text", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["blockquote", { class: "rc-quote-text" }, 0];
	},
});

export const QuoteWho = Node.create({
	name: "quoteWho",
	content: "quoteName quoteRole",

	parseHTML() {
		return [{ tag: "figcaption.rc-quote-who" }];
	},
	renderHTML() {
		return ["figcaption", { class: "rc-quote-who" }, 0];
	},
});

export const QuoteName = Node.create({
	name: "quoteName",
	content: "text*",

	parseHTML() {
		return [{ tag: "span.rc-quote-name", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["span", { class: "rc-quote-name" }, 0];
	},
});

export const QuoteRole = Node.create({
	name: "quoteRole",
	content: "text*",

	parseHTML() {
		return [{ tag: "span.rc-quote-role", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["span", { class: "rc-quote-role" }, 0];
	},
});

// ---------- FAQ ----------

export const AboutFaq = Node.create({
	name: "aboutFaq",
	group: "block",
	content: "faqItem+",

	addAttributes() {
		return { first: attr(false) };
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-faq",
				getAttrs: (el) => ({
					first: (el as HTMLElement).getAttribute("data-first") === "true",
				}),
			},
		];
	},
	renderHTML({ node }) {
		return [
			"div",
			{
				class: "rc-faq",
				...(node.attrs.first === true ? { "data-first": "true" } : {}),
			},
			0,
		];
	},
});

export const FaqItem = Node.create({
	name: "faqItem",
	content: "faqQ faqA",

	parseHTML() {
		return [{ tag: "details.rc-faq-item" }];
	},
	renderHTML() {
		return ["details", { class: "rc-faq-item" }, 0];
	},
});

export const FaqQ = Node.create({
	name: "faqQ",
	content: "text*",

	parseHTML() {
		return [{ tag: "summary.rc-faq-q", preserveWhitespace: "full" }];
	},
	renderHTML() {
		return ["summary", { class: "rc-faq-q" }, 0];
	},
});

export const FaqA = Node.create({
	name: "faqA",
	content: "block+",

	parseHTML() {
		return [{ tag: "div.rc-faq-a" }];
	},
	renderHTML() {
		return ["div", { class: "rc-faq-a" }, 0];
	},
});

// ---------- Logo strip ----------

export const LOGO_MOBILE = ["scroll", "grid"] as const;
export type LogoMobile = (typeof LOGO_MOBILE)[number];

export type AboutLogosAttrs = { gray: boolean; mobile: LogoMobile };
export const DEFAULT_ABOUT_LOGOS: AboutLogosAttrs = {
	gray: true,
	mobile: "scroll",
};

export function normalizeAboutLogos(
	raw: Partial<Record<string, unknown>>,
): AboutLogosAttrs {
	return {
		gray: aboutBool(raw.gray ?? true),
		mobile: oneOf(raw.mobile, LOGO_MOBILE, "scroll"),
	};
}

export function aboutLogosAttrs(a: AboutLogosAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-logos" };
	if (!a.gray) out["data-gray"] = "false";
	if (a.mobile !== "scroll") out["data-mobile"] = a.mobile;
	return out;
}

export const AboutLogos = Node.create({
	name: "aboutLogos",
	group: "block",
	content: "logoItem+",

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_LOGOS).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-logos",
				getAttrs: (el) => {
					const e = el as HTMLElement;
					return normalizeAboutLogos({
						gray: e.getAttribute("data-gray") !== "false",
						mobile: e.getAttribute("data-mobile"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		return ["div", aboutLogosAttrs(normalizeAboutLogos(node.attrs)), 0];
	},
});

export type LogoItemAttrs = AboutImageAttrs & {
	href: string | null;
	newTab: boolean;
	label: string;
};

export const DEFAULT_LOGO_ITEM: LogoItemAttrs = {
	...DEFAULT_ABOUT_IMAGE,
	href: null,
	newTab: false,
	label: "",
};

export function normalizeLogoItem(
	raw: Partial<Record<string, unknown>>,
): LogoItemAttrs {
	return {
		...normalizeAboutImage(raw),
		href: isSafeHref(raw.href) ? String(raw.href).trim() : null,
		newTab: aboutBool(raw.newTab),
		label: aboutText(raw.label, 120),
	};
}

export function logoItemAttrs(a: LogoItemAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-logo" };
	if (a.href) {
		out.href = a.href;
		if (a.newTab) {
			out.target = "_blank";
			out.rel = "noopener noreferrer";
		}
	}
	if (a.label) out["aria-label"] = a.label;
	return out;
}

export const LogoItem = Node.create({
	name: "logoItem",
	atom: true,
	selectable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_LOGO_ITEM).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "a.rc-logo, span.rc-logo",
				priority: 60,
				getAttrs: (el) => {
					const e = el as HTMLElement;
					const img = e.querySelector("img");
					if (!img) return false;
					return normalizeLogoItem({
						src: img.getAttribute("src"),
						alt: img.getAttribute("alt"),
						decorative: img.getAttribute("data-decorative"),
						href: e.getAttribute("href"),
						newTab: e.getAttribute("target") === "_blank",
						label: e.getAttribute("aria-label"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		const a = normalizeLogoItem(node.attrs);
		if (!a.src) {
			return ["span", { class: "rc-logo rc-logo-empty" }];
		}
		const img: DOMOutputSpec = [
			"img",
			{ class: "rc-logo-img", ...aboutImageAttrs(a) },
		];
		return a.href
			? (["a", logoItemAttrs(a), img] as DOMOutputSpec)
			: (["span", logoItemAttrs(a), img] as DOMOutputSpec);
	},
});

// ---------- Gallery ----------

export const GALLERY_COLS = [2, 3, 4] as const;
export const GALLERY_MOBILE = ["grid", "scroll"] as const;
export type GalleryMobile = (typeof GALLERY_MOBILE)[number];

export type AboutGalleryAttrs = {
	cols: number;
	mobile: GalleryMobile;
	lightbox: boolean;
};
export const DEFAULT_ABOUT_GALLERY: AboutGalleryAttrs = {
	cols: 3,
	mobile: "grid",
	lightbox: true,
};

export function normalizeAboutGallery(
	raw: Partial<Record<string, unknown>>,
): AboutGalleryAttrs {
	const cols = Number(raw.cols);
	return {
		cols: GALLERY_COLS.includes(cols as (typeof GALLERY_COLS)[number])
			? cols
			: 3,
		mobile: oneOf(raw.mobile, GALLERY_MOBILE, "grid"),
		lightbox: raw.lightbox === undefined ? true : aboutBool(raw.lightbox),
	};
}

export function aboutGalleryAttrs(
	a: AboutGalleryAttrs,
): Record<string, string> {
	const out: Record<string, string> = { class: "rc-gallery" };
	if (a.cols !== 3) out["data-cols"] = String(a.cols);
	if (a.mobile !== "grid") out["data-mobile"] = a.mobile;
	if (!a.lightbox) out["data-lightbox"] = "false";
	else out["data-lightbox"] = "true";
	return out;
}

export const AboutGallery = Node.create({
	name: "aboutGallery",
	group: "block",
	content: "galleryItem+",

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_GALLERY).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-gallery",
				getAttrs: (el) => {
					const e = el as HTMLElement;
					return normalizeAboutGallery({
						cols: e.getAttribute("data-cols"),
						mobile: e.getAttribute("data-mobile"),
						lightbox: e.getAttribute("data-lightbox"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		return ["div", aboutGalleryAttrs(normalizeAboutGallery(node.attrs)), 0];
	},
});

export type GalleryItemAttrs = AboutImageAttrs & {
	caption: string;
	href: string | null;
};

export const DEFAULT_GALLERY_ITEM: GalleryItemAttrs = {
	...DEFAULT_ABOUT_IMAGE,
	caption: "",
	href: null,
};

export function normalizeGalleryItem(
	raw: Partial<Record<string, unknown>>,
): GalleryItemAttrs {
	return {
		...normalizeAboutImage(raw),
		caption: aboutText(raw.caption, 200),
		href: isSafeHref(raw.href) ? String(raw.href).trim() : null,
	};
}

export const GalleryItem = Node.create({
	name: "galleryItem",
	atom: true,
	selectable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_GALLERY_ITEM).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "figure.rc-gal-item, a.rc-gal-link > figure.rc-gal-item",
				getAttrs: (el) => {
					const e = el as HTMLElement;
					const fig = e.matches("figure") ? e : e.querySelector("figure");
					const img = fig?.querySelector("img");
					if (!img) return false;
					const link = e.closest("a.rc-gal-link");
					return normalizeGalleryItem({
						src: img.getAttribute("src"),
						alt: img.getAttribute("alt"),
						decorative: img.getAttribute("data-decorative"),
						caption: fig?.querySelector("figcaption")?.textContent,
						href: link?.getAttribute("href"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		const a = normalizeGalleryItem(node.attrs);
		if (!a.src) {
			return ["figure", { class: "rc-gal-item rc-gal-empty" }];
		}
		const kids: DOMOutputSpec[] = [
			["img", { class: "rc-gal-img", ...aboutImageAttrs(a) }],
		];
		if (a.caption) {
			kids.push(["figcaption", { class: "rc-gal-cap" }, a.caption]);
		}
		const fig: DOMOutputSpec = ["figure", { class: "rc-gal-item" }, ...kids];
		return a.href
			? ([
					"a",
					{
						class: "rc-gal-link",
						href: a.href,
						...(isSafeHref(a.href) && /^https?:/i.test(a.href)
							? { target: "_blank", rel: "noopener noreferrer" }
							: {}),
					},
					fig,
				] as DOMOutputSpec)
			: fig;
	},
});

// ---------- Map ----------

export const MAP_PROVIDERS = ["google", "osm"] as const;
export type MapProvider = (typeof MAP_PROVIDERS)[number];

/**
 * Accept a Google Maps or OpenStreetMap embed/page URL and return the
 * normalized embed src, or null. Only https on approved hosts.
 */
export function parseMapUrl(input: unknown): {
	provider: MapProvider;
	src: string;
} | null {
	if (typeof input !== "string") return null;
	let url: URL;
	try {
		url = new URL(input.trim());
	} catch {
		return null;
	}
	if (url.protocol !== "https:") return null;
	const host = url.hostname.toLowerCase();
	const path = url.pathname;
	if (
		(host === "google.com" || host.endsWith(".google.com")) &&
		(path.startsWith("/maps/embed") ||
			(path.startsWith("/maps") && url.searchParams.get("output") === "embed"))
	) {
		return { provider: "google", src: url.toString() };
	}
	if (host === "openstreetmap.org" || host === "www.openstreetmap.org") {
		if (path.startsWith("/export/embed")) {
			return { provider: "osm", src: url.toString() };
		}
	}
	return null;
}

export type AboutMapAttrs = { src: string | null; title: string };
export const DEFAULT_ABOUT_MAP: AboutMapAttrs = { src: null, title: "" };

export function normalizeAboutMap(
	raw: Partial<Record<string, unknown>>,
): AboutMapAttrs {
	const parsed = parseMapUrl(raw.src);
	return {
		src: parsed ? parsed.src : null,
		title: aboutText(raw.title, 200),
	};
}

export const AboutMap = Node.create({
	name: "aboutMap",
	group: "block",
	atom: true,
	selectable: true,
	draggable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_MAP).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-map",
				getAttrs: (el) => {
					const e = el as HTMLElement;
					const iframe = e.querySelector("iframe");
					return normalizeAboutMap({
						src: iframe?.getAttribute("src"),
						title:
							iframe?.getAttribute("title") ?? e.getAttribute("data-title"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		const a = normalizeAboutMap(node.attrs);
		if (!a.src) return ["div", { class: "rc-map rc-map-empty" }];
		return [
			"div",
			{ class: "rc-map", "data-provider": parseMapUrl(a.src)?.provider },
			[
				"iframe",
				{
					src: a.src,
					title: a.title || "Map",
					loading: "lazy",
					allowfullscreen: "true",
					referrerpolicy: "strict-origin-when-cross-origin",
				},
			],
		];
	},
});

// ---------- Social links ----------

export const SOCIAL_NETS = [
	"facebook",
	"instagram",
	"whatsapp",
	"youtube",
	"x",
	"telegram",
	"tiktok",
	"website",
	"email",
] as const;
export type SocialNet = (typeof SOCIAL_NETS)[number];

/** Filled brand glyphs (simple-icons); website/email use stroke icons. */
const SOCIAL_PATHS: Record<SocialNet, { d: string; stroke?: boolean }> = {
	facebook: {
		d: "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z",
	},
	instagram: {
		d: "M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405a1.441 1.441 0 01-2.88 0 1.44 1.44 0 012.88 0z",
	},
	whatsapp: {
		d: "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z",
	},
	youtube: {
		d: "M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
	},
	x: {
		d: "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
	},
	telegram: {
		d: "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z",
	},
	tiktok: {
		d: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
	},
	website: {
		d: "M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418",
		stroke: true,
	},
	email: {
		d: "M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75",
		stroke: true,
	},
};

/** Guess the network from a pasted profile URL (editor convenience). */
export function socialNetFromHref(href: string | null): SocialNet {
	if (!href) return "website";
	const h = href.toLowerCase();
	if (h.includes("facebook.com") || h.includes("fb.com")) return "facebook";
	if (h.includes("instagram.com")) return "instagram";
	if (h.includes("wa.me") || h.includes("whatsapp.com")) return "whatsapp";
	if (h.includes("youtube.com") || h.includes("youtu.be")) return "youtube";
	if (h.includes("x.com") || h.includes("twitter.com")) return "x";
	if (h.includes("t.me") || h.includes("telegram.")) return "telegram";
	if (h.includes("tiktok.com")) return "tiktok";
	if (h.startsWith("mailto:")) return "email";
	return "website";
}

export type SocialItemAttrs = { net: SocialNet; href: string | null };
export const DEFAULT_SOCIAL_ITEM: SocialItemAttrs = {
	net: "website",
	href: null,
};

export function normalizeSocialItem(
	raw: Partial<Record<string, unknown>>,
): SocialItemAttrs {
	const href = isSafeHref(raw.href) ? String(raw.href).trim() : null;
	const net = oneOf(raw.net, SOCIAL_NETS, "website");
	return {
		net: net === "website" && href ? socialNetFromHref(href) : net,
		href,
	};
}

export function socialItemSvg(net: SocialNet): DOMOutputSpec {
	const p = SOCIAL_PATHS[net] ?? SOCIAL_PATHS.website;
	return [
		"svg",
		{
			class: "rc-soc-svg",
			viewBox: "0 0 24 24",
			"aria-hidden": "true",
			...(p.stroke
				? {
						fill: "none",
						stroke: "currentColor",
						"stroke-width": "1.7",
						"stroke-linecap": "round",
						"stroke-linejoin": "round",
					}
				: { fill: "currentColor" }),
		},
		["path", { d: p.d }],
	];
}

export const SocialItem = Node.create({
	name: "socialItem",
	atom: true,
	selectable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_SOCIAL_ITEM).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "a.rc-soc",
				priority: 60,
				getAttrs: (el) => {
					const e = el as HTMLElement;
					return normalizeSocialItem({
						net: e.getAttribute("data-net"),
						href: e.getAttribute("href"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		const a = normalizeSocialItem(node.attrs);
		if (!a.href) return ["span", { class: "rc-soc rc-soc-empty" }];
		const external = /^https?:/i.test(a.href);
		return [
			"a",
			{
				class: "rc-soc",
				"data-net": a.net,
				href: a.href,
				"aria-label": a.net,
				...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
			},
			socialItemSvg(a.net),
		];
	},
});

export const AboutSocial = Node.create({
	name: "aboutSocial",
	group: "block",
	content: "socialItem+",

	parseHTML() {
		return [{ tag: "div.rc-social" }];
	},
	renderHTML() {
		return ["div", { class: "rc-social" }, 0];
	},
});

// ---------- Icon ----------

export const ICON_SIZES = ["sm", "md", "lg", "xl"] as const;
export type IconSize = (typeof ICON_SIZES)[number];

export type AboutIconAttrs = {
	icon: string;
	size: IconSize;
	color: string;
	href: string | null;
};
export const DEFAULT_ABOUT_ICON: AboutIconAttrs = {
	icon: "star",
	size: "md",
	color: "",
	href: null,
};

const ICON_NAME_VALUE = /^[a-z][a-z0-9-]{1,30}$/;

export function normalizeAboutIcon(
	raw: Partial<Record<string, unknown>>,
): AboutIconAttrs {
	const icon =
		typeof raw.icon === "string" &&
		ICON_NAME_VALUE.test(raw.icon) &&
		(ICON_NAMES as readonly string[]).includes(raw.icon)
			? raw.icon
			: "star";
	return {
		icon,
		size: oneOf(raw.size, ICON_SIZES, "md"),
		color: colorOrEmpty(raw.color),
		href: isSafeHref(raw.href) ? String(raw.href).trim() : null,
	};
}

export function aboutIconAttrs(a: AboutIconAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: `rc-icon rc-icon-${a.size}`,
		"data-icon": a.icon,
	};
	if (a.color) out.style = `--ic: ${a.color};`;
	if (a.href) {
		out.href = a.href;
		if (/^https?:/i.test(a.href)) {
			out.target = "_blank";
			out.rel = "noopener noreferrer";
		}
	}
	return out;
}

export const AboutIcon = Node.create({
	name: "aboutIcon",
	group: "block",
	atom: true,
	selectable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_ICON).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "a.rc-icon, span.rc-icon",
				priority: 60,
				getAttrs: (el) => {
					const e = el as HTMLElement;
					return normalizeAboutIcon({
						icon: e.getAttribute("data-icon"),
						size: /rc-icon-(sm|md|lg|xl)/.exec(e.className)?.[1],
						color: /--ic:\s*([^;]+)/.exec(e.getAttribute("style") ?? "")?.[1],
						href: e.getAttribute("href"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		const a = normalizeAboutIcon(node.attrs);
		const attrs = aboutIconAttrs(a);
		const inner: DOMOutputSpec = [
			"span",
			{ class: "rc-icon-glyph", "aria-hidden": "true" },
		];
		if (a.href) {
			return [
				"a",
				{ ...attrs, href: a.href, "aria-label": a.icon },
				inner,
			] as DOMOutputSpec;
		}
		return ["span", { ...attrs, role: "img", "aria-label": a.icon }, inner];
	},
});

// ---------- Shapes ----------

export const SHAPE_KINDS = ["rect", "circle", "line"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export type AboutShapeAttrs = {
	shape: ShapeKind;
	color: string;
	border: string;
	opacity: number;
};
export const DEFAULT_ABOUT_SHAPE: AboutShapeAttrs = {
	shape: "rect",
	color: "",
	border: "",
	opacity: 100,
};

export function normalizeAboutShape(
	raw: Partial<Record<string, unknown>>,
): AboutShapeAttrs {
	return {
		shape: oneOf(raw.shape, SHAPE_KINDS, "rect"),
		color: colorOrEmpty(raw.color),
		border: colorOrEmpty(raw.border),
		opacity: clampNumber(raw.opacity, 5, 100, 100, 0),
	};
}

export function aboutShapeAttrs(a: AboutShapeAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: `rc-shape rc-shape-${a.shape}`,
		"aria-hidden": "true",
	};
	const style: string[] = [];
	if (a.color) style.push(`--sc: ${a.color};`);
	if (a.border) style.push(`--sb: ${a.border};`);
	if (a.opacity < 100) style.push(`--so: ${a.opacity / 100};`);
	if (style.length) out.style = style.join(" ");
	return out;
}

export const AboutShape = Node.create({
	name: "aboutShape",
	group: "block",
	atom: true,
	selectable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_SHAPE).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-shape",
				getAttrs: (el) => {
					const e = el as HTMLElement;
					const style = e.getAttribute("style") ?? "";
					return normalizeAboutShape({
						shape: /rc-shape-(rect|circle|line)/.exec(e.className)?.[1],
						color: /--sc:\s*([^;]+)/.exec(style)?.[1],
						border: /--sb:\s*([^;]+)/.exec(style)?.[1],
						opacity: /--so:\s*([\d.]+)/.exec(style)?.[1]
							? Number(/--so:\s*([\d.]+)/.exec(style)?.[1]) * 100
							: undefined,
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		return ["div", aboutShapeAttrs(normalizeAboutShape(node.attrs))];
	},
});

// ---------- Table of contents ----------

export const TOC_LEVELS = [
	[1, 2],
	[2, 3],
	[2, 4],
	[3, 3],
] as const;

export type AboutTocAttrs = {
	from: number;
	to: number;
	title: string;
	/** Stays in view beside the text on desktop and marks the section being read (§16.6). */
	sticky: boolean;
};
export const DEFAULT_ABOUT_TOC: AboutTocAttrs = {
	from: 2,
	to: 3,
	title: "",
	sticky: false,
};

export function normalizeAboutToc(
	raw: Partial<Record<string, unknown>>,
): AboutTocAttrs {
	const from = clampNumber(raw.from, 1, 6, 2, 0);
	const to = clampNumber(raw.to, 1, 6, 3, 0);
	return {
		from: Math.min(from, to),
		to: Math.max(from, to),
		title: aboutText(raw.title, 120),
		sticky: raw.sticky === true || raw.sticky === "true",
	};
}

export function aboutTocAttrs(a: AboutTocAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-toc",
		"data-from": String(a.from),
		"data-to": String(a.to),
	};
	if (a.title) out["data-title"] = a.title;
	if (a.sticky) out["data-sticky"] = "true";
	return out;
}

/**
 * Marker node — renderRichPage replaces it with the generated list built
 * from the page's headings (ids are assigned at render time only).
 */
export const AboutToc = Node.create({
	name: "aboutToc",
	group: "block",
	atom: true,
	selectable: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_ABOUT_TOC).map(([k, v]) => [k, attr(v)]),
		);
	},

	parseHTML() {
		return [
			{
				tag: "nav.rc-toc",
				getAttrs: (el) => {
					const e = el as HTMLElement;
					return normalizeAboutToc({
						from: e.getAttribute("data-from"),
						to: e.getAttribute("data-to"),
						title: e.getAttribute("data-title"),
						sticky: e.getAttribute("data-sticky"),
					});
				},
			},
		];
	},
	renderHTML({ node }) {
		return ["nav", aboutTocAttrs(normalizeAboutToc(node.attrs))];
	},
});

// ============================================================
// Insert commands — every About block gets a ready-made skeleton
// ============================================================

export const ABOUT_BLOCK_KINDS = [
	"timeline",
	"stats",
	"quote",
	"faq",
	"logos",
	"gallery",
	"map",
	"social",
	"icon",
	"shape",
	"toc",
	...EXTRA_BLOCK_KINDS,
] as const;
export type AboutBlockKind = (typeof ABOUT_BLOCK_KINDS)[number];

function aboutSkeleton(schema: Schema, kind: AboutBlockKind): PMNode | null {
	if ((EXTRA_BLOCK_KINDS as readonly string[]).includes(kind)) {
		return extraSkeleton(schema, kind as ExtraBlockKind);
	}
	const n = (name: string) => schema.nodes[name];
	const p = () => n("paragraph")?.create() ?? null;
	const para = p();
	if (!para) return null;
	switch (kind) {
		case "timeline":
			return (
				n("aboutTimeline")?.create(null, [
					n("timelineItem")?.create(null, [
						n("tlHead")?.create(null, [
							n("tlWhen")?.create(),
							n("tlTitle")?.create(),
						]),
						para,
					]),
				]) ?? null
			);
		case "stats":
			return (
				n("aboutStats")?.create(null, [
					n("statItem")?.create(null, [
						n("statNum")?.create(),
						n("statLabel")?.create(),
					]),
				]) ?? null
			);
		case "quote":
			return (
				n("aboutQuote")?.create(null, [
					n("quoteText")?.create(),
					n("quoteWho")?.create(null, [
						n("quoteName")?.create(),
						n("quoteRole")?.create(),
					]),
				]) ?? null
			);
		case "faq":
			return (
				n("aboutFaq")?.create({ first: true }, [
					n("faqItem")?.create(null, [
						n("faqQ")?.create(),
						n("faqA")?.create(null, [para]),
					]),
				]) ?? null
			);
		case "logos":
			return n("aboutLogos")?.create(null, [n("logoItem")?.create()]) ?? null;
		case "gallery":
			return (
				n("aboutGallery")?.create(null, [n("galleryItem")?.create()]) ?? null
			);
		case "map":
			return n("aboutMap")?.create() ?? null;
		case "social":
			return (
				n("aboutSocial")?.create(null, [n("socialItem")?.create()]) ?? null
			);
		case "icon":
			return n("aboutIcon")?.create() ?? null;
		case "shape":
			return n("aboutShape")?.create() ?? null;
		case "toc":
			return n("aboutToc")?.create() ?? null;
		default:
			return null;
	}
}

/** `insertAboutBlock("stats")` — drops a ready skeleton at the caret. */
export const AboutBlockInserts = Extension.create({
	name: "aboutBlockInserts",

	addCommands() {
		return {
			insertAboutBlock:
				(kind: AboutBlockKind) =>
				({ state, tr, dispatch }) => {
					const node = aboutSkeleton(state.schema, kind);
					if (!node) return false;
					if (dispatch) {
						// A selected block (e.g. the contact block just inserted) is never
						// replaced: the new one goes right after it.
						if (state.selection instanceof NodeSelection) {
							tr.insert(state.selection.to, node);
						} else {
							tr.replaceSelectionWith(node);
						}
						// A block with nothing to type into (map, icon, contact, QR…) is
						// selected, so its settings toolbar opens right away.
						if (node.isAtom) {
							let at = -1;
							tr.doc.descendants((n, pos) => {
								if (at < 0 && n === node) at = pos;
								return at < 0;
							});
							if (at >= 0) tr.setSelection(NodeSelection.create(tr.doc, at));
						}
					}
					return true;
				},
		};
	},
});

// ============================================================
// Extension list
// ============================================================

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
		Timeline,
		TimelineItem,
		TlHead,
		TlWhen,
		TlTitle,
		AboutStats,
		StatItem,
		StatNum,
		StatLabel,
		AboutQuote,
		QuoteText,
		QuoteWho,
		QuoteName,
		QuoteRole,
		AboutFaq,
		FaqItem,
		FaqQ,
		FaqA,
		AboutLogos,
		LogoItem,
		AboutGallery,
		GalleryItem,
		AboutMap,
		SocialItem,
		AboutSocial,
		AboutIcon,
		AboutShape,
		AboutToc,
		...EXTRA_EXTENSIONS,
		AboutBlockInserts,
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
	"rc-tl",
	"rc-tl-item",
	"rc-tl-head",
	"rc-tl-when",
	"rc-tl-title",
	"rc-stats",
	"rc-stat",
	"rc-stat-num",
	"rc-stat-label",
	"rc-quote",
	"rc-quote-text",
	"rc-quote-who",
	"rc-quote-name",
	"rc-quote-role",
	"rc-quote-photo",
	"rc-faq",
	"rc-faq-item",
	"rc-faq-q",
	"rc-faq-a",
	"rc-logos",
	"rc-logo",
	"rc-logo-img",
	"rc-gallery",
	"rc-gal-item",
	"rc-gal-img",
	"rc-gal-cap",
	"rc-gal-link",
	"rc-map",
	"rc-social",
	"rc-soc",
	"rc-soc-svg",
	"rc-icon",
	"rc-icon-glyph",
	"rc-shape",
	"rc-toc",
] as const;

export { mergeAttributes };
