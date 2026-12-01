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
	mergeAttributes,
	Node,
} from "@tiptap/core";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";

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
} as const;

export const CARD_IMAGE_POSITIONS = ["top", "side"] as const;
export type CardImagePosition = (typeof CARD_IMAGE_POSITIONS)[number];
export const CARD_VARIANTS = ["border", "shadow", "plain"] as const;
export type CardVariant = (typeof CARD_VARIANTS)[number];
export const CARD_RATIOS = ["1:1", "4:3", "16:9", "original"] as const;
export type CardRatio = (typeof CARD_RATIOS)[number];

export const VIDEO_PROVIDERS = ["youtube", "vimeo"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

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
};

const COLOR_VALUE =
	/^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\))$/i;
const ANCHOR_VALUE = /^[a-zA-Z][a-zA-Z0-9_-]{0,59}$/;

const colorOrEmpty = (v: unknown) =>
	typeof v === "string" && COLOR_VALUE.test(v.trim()) ? v.trim() : "";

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
	if (a.anchor) out.id = a.anchor;
	if (a.hide.length) out["data-hide"] = a.hide.join(" ");
	out.style = sectionStyle(a);
	return out;
}

export const PageSection = Node.create({
	name: "pageSection",
	content: "block+",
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
};

export const DEFAULT_CARD_GROUP: CardGroupAttrs = {
	columns: 3,
	image: "top",
	variant: "border",
	ratio: "4:3",
};

export type CardAttrs = {
	src: string | null;
	alt: string;
	decorative: boolean;
	naturalWidth: number | null;
	naturalHeight: number | null;
	href: string | null;
	newTab: boolean;
};

export const DEFAULT_CARD: CardAttrs = {
	src: null,
	alt: "",
	decorative: false,
	naturalWidth: null,
	naturalHeight: null,
	href: null,
	newTab: false,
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
	};
}

export function cardGroupWrapperAttrs(
	a: CardGroupAttrs,
): Record<string, string> {
	return {
		class: "rc-cards",
		"data-columns": num(a.columns),
		"data-image": a.image,
		"data-variant": a.variant,
		"data-ratio": a.ratio,
	};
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
	draggable: false,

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
					return normalizeCardAttrs({
						src: img?.getAttribute("src"),
						alt: img?.getAttribute("alt") ?? "",
						naturalWidth: img?.getAttribute("width"),
						naturalHeight: img?.getAttribute("height"),
						decorative: el.getAttribute("data-decorative"),
						href: link?.getAttribute("href"),
						newTab: link?.getAttribute("target") === "_blank",
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		const a = normalizeCardAttrs(node.attrs);
		const children: DOMOutputSpec[] = [];
		if (a.src) {
			children.push([
				"div",
				{ class: "rc-card-media" },
				["img", cardImageAttrs(a)],
			]);
		}
		children.push(["div", { class: "rc-card-body" }, 0]);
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

	renderHTML({ HTMLAttributes }) {
		const attrs: Record<string, string> = { href: HTMLAttributes.href ?? "#" };
		if (HTMLAttributes.target === "_blank") {
			attrs.target = "_blank";
			attrs.rel = "noopener noreferrer";
		}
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
// Extension set
// ============================================================

/**
 * Headings stop at H3: the page title in the hero is the only H1, and the
 * document's sections start at H2.
 */
export const RICH_PAGE_HEADING_LEVELS = [2, 3] as const;

export function createRichPageExtensions(): AnyExtension[] {
	return [
		RichPageDocument,
		PageSection,
		StarterKit.configure({
			// The document's own node (content "pageSection+") replaces the
			// starter one — both are named "doc", so the starter one must go.
			document: false,
			heading: { levels: [...RICH_PAGE_HEADING_LEVELS] },
			code: false,
			codeBlock: false,
			strike: false,
			link: false,
			// No automatic empty paragraph after a final card group / video: it
			// would be saved as a blank line the admin never typed. The gap
			// cursor still lets them click below and start a new paragraph.
			trailingNode: false,
		}),
		PageLink,
		TextAlign.configure({
			types: ["heading", "paragraph"],
			alignments: ["left", "center", "right", "justify"],
		}),
		// Font size / color / family: the existing editor's text styles, kept
		// so content written with it (e.g. the 18px founder name) still renders.
		TextStyleKit.configure({ lineHeight: false, backgroundColor: false }),
		PageImage,
		VideoEmbed,
		CardGroup,
		Card,
		CardTitle,
		CardText,
	];
}

/** Lookup used by tests and the sanitizers' docs — every class the schema emits. */
export const RICH_PAGE_CLASSES = [
	"rc-sec",
	"rc-sec-body",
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
] as const;

export { mergeAttributes };
