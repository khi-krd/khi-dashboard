/**
 * Text formats of the About rich page — vocabulary, ranges and the canonical
 * stored form of every block and inline format (spec §4).
 *
 * Shared byte-for-byte with the dashboard (see schema.ts). Every setting is
 * stored as validated data-* attributes; when a value has to reach CSS, the
 * inline style is REBUILT from those attributes as custom properties only
 * (`--fs: 1.25rem;`), exactly like images and sections. The sanitizers on
 * the website and the backend use the same rules.
 */
import { ICON_NAMES, type IconName } from "./icons";

// ============================================================
// Small value helpers (no dependency on schema.ts — it imports us)
// ============================================================

export function clampTo(
	value: unknown,
	min: number,
	max: number,
	digits: number,
): number | null {
	const n =
		typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
	if (!Number.isFinite(n)) return null;
	const f = 10 ** digits;
	const r = Math.round(Math.min(max, Math.max(min, n)) * f) / f;
	return r === 0 ? 0 : r;
}

export function pick<T extends string>(
	value: unknown,
	allowed: readonly T[],
): T | null {
	return allowed.includes(value as T) ? (value as T) : null;
}

const str = (n: number) => String(n);

// ============================================================
// Colours — hex / rgb(a), or a palette name (follows the site theme)
// ============================================================

/** Palette names → CSS variables `--rc-c-<name>` (each app maps them to its theme). */
export const PALETTE = [
	"fg",
	"muted",
	"primary",
	"brand",
	"border",
	"surface",
	"sunken",
	"info",
	"success",
	"warning",
	"danger",
] as const;
export type PaletteName = (typeof PALETTE)[number];

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB =
	/^rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i;

/** A stored colour: "#rrggbb" (lower-cased), "rgb(…)" or a palette name. */
export function normalizeColor(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const v = value.trim();
	if (HEX.test(v)) return v.toLowerCase();
	if (RGB.test(v)) return v.replace(/\s+/g, "");
	const m = /^var\(--rc-c-([a-z-]+)\)$/.exec(v);
	return pick(m ? m[1] : v, PALETTE);
}

/** Stored colour → CSS value. */
export function colorCss(stored: string): string {
	return (PALETTE as readonly string[]).includes(stored)
		? `var(--rc-c-${stored})`
		: stored;
}

// ============================================================
// Fonts — the site's fonts + the approved list, with the weights each has
// ============================================================

export const FONT_IDS = [
	"body",
	"heading",
	"vazirmatn",
	"archivo",
	"clash",
	"mono",
] as const;
export type FontId = (typeof FONT_IDS)[number];

export const FONTS: Record<
	FontId,
	{ stack: string; weights: readonly number[]; arabic: boolean }
> = {
	// The fonts picked in the dashboard's site settings (unknown files): the
	// two weights every browser can render.
	body: { stack: "var(--rc-font-body)", weights: [400, 700], arabic: true },
	heading: {
		stack: "var(--rc-font-heading)",
		weights: [400, 600, 700],
		arabic: true,
	},
	vazirmatn: {
		stack: "var(--rc-font-vazirmatn, Vazirmatn), sans-serif",
		weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
		arabic: true,
	},
	archivo: {
		stack: "var(--rc-font-archivo, Archivo), sans-serif",
		weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
		arabic: false,
	},
	clash: {
		stack: 'var(--rc-font-clash, "Clash Display"), sans-serif',
		weights: [200, 300, 400, 500, 600, 700],
		arabic: false,
	},
	mono: {
		stack: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
		weights: [400, 700],
		arabic: false,
	},
};

export const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export function normalizeWeight(value: unknown): number | null {
	const n = clampTo(value, 100, 900, 0);
	return n === null ? null : Math.round(n / 100) * 100;
}

// ============================================================
// Inline: size, weight, letter spacing, case, shadow, gradient, font
// (attributes of the textStyle mark)
// ============================================================

/** Size presets in rem; "normal" is the page's body size. */
export const FONT_SIZE_PRESETS = {
	xs: 0.75,
	s: 0.875,
	normal: 1.0625,
	l: 1.25,
	xl: 1.5,
	"2xl": 1.875,
	"3xl": 2.25,
} as const;
export const RANGES_TEXT = {
	/** Custom font size, rem. */
	fontSize: { min: 0.625, max: 6 },
	/** Letter spacing, em. */
	letterSpacing: { min: -0.05, max: 0.5 },
	underlineThickness: { min: 1, max: 6 },
	indent: { max: 8 },
	lineHeight: { min: 1, max: 3 },
	/** Space before / after a block, em. */
	space: { min: 0, max: 4 },
	listStart: { min: 1, max: 9999 },
	tooltip: 300,
	abbr: 200,
} as const;

export const TEXT_CASES = [
	"upper",
	"lower",
	"capitalize",
	"smallcaps",
] as const;
export type TextCase = (typeof TEXT_CASES)[number];
export const TEXT_SHADOWS = ["soft", "lift", "glow"] as const;
export type TextShadow = (typeof TEXT_SHADOWS)[number];

export type InlineStyle = {
	/** rem */
	fs: number | null;
	fw: number | null;
	/** em */
	ls: number | null;
	case: TextCase | null;
	shadow: TextShadow | null;
	/** Two colours "a b" (stored colours). */
	grad: [string, string] | null;
	font: FontId | null;
};

export function normalizeInlineStyle(
	raw: Partial<Record<string, unknown>>,
): InlineStyle {
	// Stored as "a b" (rgb() colours carry no spaces once normalised); the
	// editor passes the pair as an array.
	const grad = (
		Array.isArray(raw.grad)
			? raw.grad
			: String(raw.grad ?? "")
					.trim()
					.split(/\s+/)
	).map(normalizeColor);
	return {
		fs: clampTo(raw.fs, RANGES_TEXT.fontSize.min, RANGES_TEXT.fontSize.max, 3),
		fw: normalizeWeight(raw.fw),
		ls: clampTo(
			raw.ls,
			RANGES_TEXT.letterSpacing.min,
			RANGES_TEXT.letterSpacing.max,
			3,
		),
		case: pick(raw.case, TEXT_CASES),
		shadow: pick(raw.shadow, TEXT_SHADOWS),
		grad: grad.length === 2 && grad[0] && grad[1] ? [grad[0], grad[1]] : null,
		font: pick(raw.font, FONT_IDS),
	};
}

/** data-* + the rebuilt style for a textStyle span (only the set values). */
export function inlineStyleAttrs(s: InlineStyle): Record<string, string> {
	const out: Record<string, string> = {};
	const style: string[] = [];
	if (s.fs !== null) {
		out["data-fs"] = str(s.fs);
		style.push(`--fs: ${str(s.fs)}rem;`);
	}
	if (s.fw !== null) out["data-fw"] = str(s.fw);
	if (s.ls !== null) {
		out["data-ls"] = str(s.ls);
		style.push(`--ls: ${str(s.ls)}em;`);
	}
	if (s.case) out["data-case"] = s.case;
	if (s.shadow) out["data-shadow"] = s.shadow;
	if (s.grad) {
		out["data-grad"] = s.grad.join(" ");
		style.push(`--g1: ${colorCss(s.grad[0])}; --g2: ${colorCss(s.grad[1])};`);
	}
	if (s.font) out["data-font"] = s.font;
	if (style.length) out.style = style.join(" ");
	return out;
}

// ============================================================
// Underline style, highlight
// ============================================================

export const UNDERLINE_STYLES = [
	"solid",
	"dotted",
	"dashed",
	"double",
	"wavy",
] as const;
export type UnderlineStyle = (typeof UNDERLINE_STYLES)[number];

export type UnderlineAttrs = {
	style: UnderlineStyle | null;
	color: string | null;
	/** px */
	thickness: number | null;
};

export function normalizeUnderline(
	raw: Partial<Record<string, unknown>>,
): UnderlineAttrs {
	return {
		style: pick(raw.style, UNDERLINE_STYLES),
		color: normalizeColor(raw.color),
		thickness: clampTo(
			raw.thickness,
			RANGES_TEXT.underlineThickness.min,
			RANGES_TEXT.underlineThickness.max,
			0,
		),
	};
}

export function underlineAttrs(u: UnderlineAttrs): Record<string, string> {
	const out: Record<string, string> = {};
	const style: string[] = [];
	if (u.style && u.style !== "solid") out["data-u"] = u.style;
	if (u.color) {
		out["data-uc"] = u.color;
		style.push(`--uc: ${colorCss(u.color)};`);
	}
	if (u.thickness !== null) {
		out["data-ut"] = str(u.thickness);
		style.push(`--ut: ${str(u.thickness)}px;`);
	}
	if (style.length) out.style = style.join(" ");
	return out;
}

/** `<mark>`: marked text; with a colour it is the highlighter. */
export function highlightAttrs(color: string | null): Record<string, string> {
	return color
		? { "data-color": color, style: `--hl: ${colorCss(color)};` }
		: {};
}

// ============================================================
// Block: paragraph variants, heading look, paragraph settings
// ============================================================

/** Paragraph designs (classes): lead / small / caption. "pre" keeps spacing. */
export const PARAGRAPH_VARIANTS = ["lead", "small", "caption"] as const;
export type ParagraphVariant = (typeof PARAGRAPH_VARIANTS)[number];

export const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

/** Logical alignments; left / right are kept for content made before. */
export const BLOCK_ALIGNS = [
	"start",
	"center",
	"end",
	"justify",
	"left",
	"right",
] as const;
export const LINE_HEIGHTS = ["compact", "relaxed", "loose"] as const;
export const BOX_KINDS = ["side", "box"] as const;
export const BOX_PADS = ["s", "m", "l"] as const;
export const NEWSPAPER_GAPS = ["s", "m", "l"] as const;

export type BlockSettings = {
	indent: number;
	firstLine: boolean;
	/** A preset name or a number (1–3). */
	lh: (typeof LINE_HEIGHTS)[number] | number | null;
	/** em */
	sb: number | null;
	sa: number | null;
	box: (typeof BOX_KINDS)[number] | null;
	boxBg: string | null;
	boxBorder: string | null;
	boxPad: (typeof BOX_PADS)[number];
	boxRound: boolean;
	dropCap: 2 | 3 | 4 | null;
	dropColor: string | null;
	dropFont: FontId | null;
	cols: 2 | 3 | null;
	colGap: (typeof NEWSPAPER_GAPS)[number];
	colRule: boolean;
	/** "pretty": no single word alone on the last line. */
	wrap: boolean;
	/** Hyphenation off (Latin text hyphenates by default). */
	noHyphens: boolean;
	/** Private admin note (§16.8): editor-only, never rendered, removed before the public page. */
	note: string | null;
};

/** Longest private note (characters). */
export const NOTE_MAX = 500;

/** A note as stored: plain text on one line, capped; empty = none. */
export function normalizeNote(value: unknown): string | null {
	if (typeof value !== "string") return null;
	// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what is being removed.
	const v = value
		.replace(/[\u0000-\u001f\u007f]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return v ? v.slice(0, NOTE_MAX).trim() || null : null;
}

export const DEFAULT_BLOCK_SETTINGS: BlockSettings = {
	indent: 0,
	firstLine: false,
	lh: null,
	sb: null,
	sa: null,
	box: null,
	boxBg: null,
	boxBorder: null,
	boxPad: "m",
	boxRound: false,
	dropCap: null,
	dropColor: null,
	dropFont: null,
	cols: null,
	colGap: "m",
	colRule: false,
	wrap: false,
	noHyphens: false,
	note: null,
};

const truthy = (v: unknown) => v === true || v === "true" || v === "";

export function normalizeBlockSettings(
	raw: Partial<Record<string, unknown>>,
): BlockSettings {
	const lhPreset = pick(raw.lh, LINE_HEIGHTS);
	const space = (v: unknown) =>
		clampTo(v, RANGES_TEXT.space.min, RANGES_TEXT.space.max, 2);
	const drop = clampTo(raw.dropCap, 2, 4, 0);
	const cols = clampTo(raw.cols, 2, 3, 0);
	const box = pick(raw.box, BOX_KINDS);
	return {
		indent:
			clampTo(raw.indent, 0, RANGES_TEXT.indent.max, 0) ??
			DEFAULT_BLOCK_SETTINGS.indent,
		firstLine: truthy(raw.firstLine),
		lh:
			lhPreset ??
			clampTo(
				raw.lh,
				RANGES_TEXT.lineHeight.min,
				RANGES_TEXT.lineHeight.max,
				2,
			),
		sb: space(raw.sb),
		sa: space(raw.sa),
		box,
		boxBg: box ? normalizeColor(raw.boxBg) : null,
		boxBorder: box ? normalizeColor(raw.boxBorder) : null,
		boxPad: (box && pick(raw.boxPad, BOX_PADS)) || "m",
		boxRound: !!box && truthy(raw.boxRound),
		dropCap: drop === 2 || drop === 3 || drop === 4 ? drop : null,
		dropColor: drop ? normalizeColor(raw.dropColor) : null,
		dropFont: drop ? pick(raw.dropFont, FONT_IDS) : null,
		cols: cols === 2 || cols === 3 ? cols : null,
		colGap: (cols && pick(raw.colGap, NEWSPAPER_GAPS)) || "m",
		colRule: !!cols && truthy(raw.colRule),
		wrap: truthy(raw.wrap),
		noHyphens: truthy(raw.noHyphens),
		note: normalizeNote(raw.note),
	};
}

/** Reads the stored attributes of a paragraph / heading element. */
export function readBlockSettings(el: Element): BlockSettings {
	const a = (n: string) => el.getAttribute(n);
	const has = (n: string) => el.hasAttribute(n);
	return normalizeBlockSettings({
		indent: a("data-indent"),
		firstLine: has("data-first-line"),
		lh: a("data-lh"),
		sb: a("data-sb"),
		sa: a("data-sa"),
		box: a("data-box"),
		boxBg: a("data-box-bg"),
		boxBorder: a("data-box-border"),
		boxPad: a("data-box-pad"),
		boxRound: has("data-box-round"),
		dropCap: a("data-drop"),
		dropColor: a("data-drop-color"),
		dropFont: a("data-drop-font"),
		cols: a("data-cols"),
		colGap: a("data-col-gap"),
		colRule: has("data-col-rule"),
		wrap: has("data-wrap"),
		noHyphens: has("data-no-hyphens"),
		note: a("data-note"),
	});
}

/** data-* and the rebuilt style of a block's settings (only the set ones). */
export function blockSettingsAttrs(s: BlockSettings): Record<string, string> {
	const out: Record<string, string> = {};
	const style: string[] = [];
	if (s.indent > 0) out["data-indent"] = str(s.indent);
	if (s.firstLine) out["data-first-line"] = "";
	if (s.lh !== null) {
		out["data-lh"] = String(s.lh);
		if (typeof s.lh === "number") style.push(`--lh: ${str(s.lh)};`);
	}
	if (s.sb !== null) {
		out["data-sb"] = str(s.sb);
		style.push(`--sb: ${str(s.sb)}em;`);
	}
	if (s.sa !== null) {
		out["data-sa"] = str(s.sa);
		style.push(`--sa: ${str(s.sa)}em;`);
	}
	if (s.box) {
		out["data-box"] = s.box;
		if (s.boxBg) {
			out["data-box-bg"] = s.boxBg;
			style.push(`--bxb: ${colorCss(s.boxBg)};`);
		}
		if (s.boxBorder) {
			out["data-box-border"] = s.boxBorder;
			style.push(`--bxc: ${colorCss(s.boxBorder)};`);
		}
		if (s.boxPad !== "m") out["data-box-pad"] = s.boxPad;
		if (s.boxRound) out["data-box-round"] = "";
	}
	if (s.dropCap) {
		out["data-drop"] = str(s.dropCap);
		if (s.dropColor) {
			out["data-drop-color"] = s.dropColor;
			style.push(`--dcc: ${colorCss(s.dropColor)};`);
		}
		if (s.dropFont) out["data-drop-font"] = s.dropFont;
	}
	if (s.cols) {
		out["data-cols"] = str(s.cols);
		if (s.colGap !== "m") out["data-col-gap"] = s.colGap;
		if (s.colRule) out["data-col-rule"] = "";
	}
	if (s.wrap) out["data-wrap"] = "";
	if (s.noHyphens) out["data-no-hyphens"] = "";
	if (style.length) out.style = style.join(" ");
	// Last, like the backend sanitizer writes it, so both stay byte-identical.
	if (s.note) out["data-note"] = s.note;
	return out;
}

// ============================================================
// Quotes, callouts, dividers, code
// ============================================================

/** Quote designs; "pull" is the large highlighted pull quote. */
export const QUOTE_VARIANTS = [
	"line",
	"mark",
	"box",
	"center",
	"pull",
] as const;
export type QuoteVariant = (typeof QUOTE_VARIANTS)[number];

export const CALLOUT_TONES = [
	"info",
	"success",
	"warning",
	"note",
	"custom",
] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];
export const CALLOUT_DEFAULT_ICON: Record<CalloutTone, IconName> = {
	info: "info",
	success: "success",
	warning: "warning",
	note: "note",
	custom: "star",
};

export type CalloutAttrs = {
	tone: CalloutTone;
	icon: IconName | "none";
	bg: string | null;
	border: string | null;
};

export function normalizeCalloutAttrs(
	raw: Partial<Record<string, unknown>>,
): CalloutAttrs {
	const tone = pick(raw.tone, CALLOUT_TONES) ?? "info";
	const icon =
		raw.icon === "none"
			? "none"
			: (pick(raw.icon, ICON_NAMES) ?? CALLOUT_DEFAULT_ICON[tone]);
	return {
		tone,
		icon,
		bg: tone === "custom" ? normalizeColor(raw.bg) : null,
		border: tone === "custom" ? normalizeColor(raw.border) : null,
	};
}

export function calloutAttrs(c: CalloutAttrs): Record<string, string> {
	const out: Record<string, string> = {
		class: "rc-callout",
		"data-tone": c.tone,
		"data-icon": c.icon,
	};
	const style: string[] = [];
	if (c.bg) {
		out["data-bg"] = c.bg;
		style.push(`--cb: ${colorCss(c.bg)};`);
	}
	if (c.border) {
		out["data-border"] = c.border;
		style.push(`--cbd: ${colorCss(c.border)};`);
	}
	if (style.length) out.style = style.join(" ");
	return out;
}

export const DIVIDER_VARIANTS = [
	"line",
	"dashed",
	"dotted",
	"double",
	"short",
	"icon",
] as const;
export type DividerVariant = (typeof DIVIDER_VARIANTS)[number];

export function dividerAttrs(
	variant: unknown,
	icon: unknown,
): Record<string, string> {
	const v = pick(variant, DIVIDER_VARIANTS) ?? "line";
	if (v === "line") return {};
	if (v !== "icon") return { "data-variant": v };
	return { "data-variant": v, "data-icon": pick(icon, ICON_NAMES) ?? "star" };
}

/** Code blocks: monospace "code" (copy button on the page) or "plain" preformatted text. */
export const CODE_VARIANTS = ["code", "plain"] as const;
export type CodeVariant = (typeof CODE_VARIANTS)[number];

// ============================================================
// Lists
// ============================================================

export const BULLET_STYLES = [
	"disc",
	"circle",
	"square",
	"dash",
	"check",
	"arrow",
	"star",
	"icon",
	"checklist",
] as const;
export type BulletStyle = (typeof BULLET_STYLES)[number];

export const NUMBER_STYLES = [
	"decimal",
	"arabic-indic",
	"abjad",
	"lower-alpha",
	"upper-alpha",
	"lower-roman",
	"upper-roman",
] as const;
export type NumberStyle = (typeof NUMBER_STYLES)[number];

export const MARKER_SIZES = ["s", "l"] as const;
export const LIST_SPACINGS = ["compact", "relaxed"] as const;
/** Checklist items: ✓ yes, ✗ no, – partial. */
export const CHECK_MARKS = ["yes", "no", "partial"] as const;
export type CheckMark = (typeof CHECK_MARKS)[number];
/** Nesting deeper than this is refused in the editor. */
export const MAX_LIST_DEPTH = 5;

export type ListAttrs = {
	/** Bullet or number style; null = the default for its nesting level. */
	style: BulletStyle | NumberStyle | null;
	icon: IconName | null;
	markerColor: string | null;
	markerSize: (typeof MARKER_SIZES)[number] | null;
	spacing: (typeof LIST_SPACINGS)[number] | null;
	reversed: boolean;
};

export function normalizeListAttrs(
	raw: Partial<Record<string, unknown>>,
	ordered: boolean,
): ListAttrs {
	const style = ordered
		? pick(raw.style, NUMBER_STYLES)
		: pick(raw.style, BULLET_STYLES);
	return {
		style,
		icon: style === "icon" ? (pick(raw.icon, ICON_NAMES) ?? "star") : null,
		markerColor: normalizeColor(raw.markerColor),
		markerSize: pick(raw.markerSize, MARKER_SIZES),
		spacing: pick(raw.spacing, LIST_SPACINGS),
		reversed: ordered && truthy(raw.reversed),
	};
}

export function readListAttrs(el: Element, ordered: boolean): ListAttrs {
	return normalizeListAttrs(
		{
			style: el.getAttribute("data-style"),
			icon: el.getAttribute("data-icon"),
			markerColor: el.getAttribute("data-marker-color"),
			markerSize: el.getAttribute("data-marker-size"),
			spacing: el.getAttribute("data-spacing"),
			reversed: el.hasAttribute("reversed"),
		},
		ordered,
	);
}

export function listAttrs(a: ListAttrs): Record<string, string> {
	const out: Record<string, string> = {};
	if (a.style) out["data-style"] = a.style;
	if (a.icon) out["data-icon"] = a.icon;
	if (a.markerColor) {
		out["data-marker-color"] = a.markerColor;
		out.style = `--mc: ${colorCss(a.markerColor)};`;
	}
	if (a.markerSize) out["data-marker-size"] = a.markerSize;
	if (a.spacing) out["data-spacing"] = a.spacing;
	if (a.reversed) out.reversed = "";
	return out;
}

// ============================================================
// Text styles (spec §4.5) — page-level, per style and language
// ============================================================

export const TEXT_STYLE_IDS = [
	"p",
	"lead",
	"small",
	"caption",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"quote",
	"pull",
	"callout",
	"code",
	"link",
	"list",
	"cardtitle",
	"cardtext",
] as const;
export type TextStyleId = (typeof TEXT_STYLE_IDS)[number];

export const STYLE_DECORATIONS = ["none", "underline"] as const;
export const STYLE_CASES = ["none", ...TEXT_CASES] as const;

export type StyleProps = {
	font?: FontId;
	weight?: number;
	/** rem per device; a missing device follows the next larger one. */
	size?: { d?: number; t?: number; m?: number };
	lh?: number;
	/** em */
	ls?: number;
	color?: string;
	/** Link only. */
	hover?: string;
	/** Code, callout, pull quote. */
	bg?: string;
	/** em */
	sa?: number;
	sb?: number;
	case?: (typeof STYLE_CASES)[number];
	deco?: (typeof STYLE_DECORATIONS)[number];
	italic?: boolean;
};

export type CustomStyle = { id: string; name: string; props: StyleProps };

/** Reusable section / block / table designs saved by the admin (dashboard only). */
export const TEMPLATE_KINDS = ["section", "block", "table"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export type PageTemplate = {
	id: string;
	name: string;
	kind: TemplateKind;
	/** The editor's own HTML for that block (re-sanitized by the server). */
	html: string;
};
export const MAX_TEMPLATES = 40;
export const MAX_TEMPLATE_HTML = 60000;

// ============================================================
// Page options (spec §16.1, §16.6, §16.7): theme, visitor helpers, SEO, saved colours
// ============================================================

export const SHADOWS = ["none", "soft", "medium", "strong"] as const;
export type ShadowId = (typeof SHADOWS)[number];
export const SHADOW_CSS: Record<ShadowId, string> = {
	none: "none",
	soft: "0 1px 2px rgb(26 24 19 / 0.06), 0 8px 24px rgb(26 24 19 / 0.08)",
	medium: "0 2px 6px rgb(26 24 19 / 0.1), 0 14px 32px rgb(26 24 19 / 0.14)",
	strong: "0 4px 10px rgb(26 24 19 / 0.16), 0 22px 48px rgb(26 24 19 / 0.22)",
};
export const BUTTON_STYLES = ["square", "rounded", "pill"] as const;
export type ButtonStyle = (typeof BUTTON_STYLES)[number];
export const BUTTON_RADIUS: Record<ButtonStyle, string> = {
	square: "0",
	rounded: "0.5rem",
	pill: "999px",
};
export const RANGES_THEME = {
	/** Corner radius, px. */
	radius: { min: 0, max: 32 },
	/** Multiplier on section padding. */
	spacing: { min: 0.75, max: 1.5 },
} as const;

/** The page's design tokens; every value is optional (missing = the site's own). */
export type PageTheme = {
	/** Literal colours only (hex / rgb): they replace the palette's own values. */
	primary?: string;
	accent?: string;
	radius?: number;
	shadow?: ShadowId;
	button?: ButtonStyle;
	spacing?: number;
};

/** Helpers shown to visitors, off unless switched on (§16.6). */
export type VisitorOptions = {
	progress?: boolean;
	backTop?: boolean;
	share?: boolean;
};

/** Share preview + meta tags for one language (§16.7). */
export type SeoLang = { title?: string; description?: string; image?: string };
export const SEO_LIMITS = { title: 120, description: 300, image: 500 } as const;

/** Organization structured data (§16.7). */
export type OrgInfo = {
	name?: string;
	logo?: string;
	address?: string;
	phone?: string;
	email?: string;
	social?: string[];
};
export const ORG_LIMITS = { text: 200, social: 8, url: 500 } as const;

/**
 * Reusable text snippets (§16.2): a company name, a phone number, an address…
 * typed once and placed anywhere on the page; change it here and every place
 * follows. One value per language (the page of that language shows its own).
 */
export type Snippet = { id: string; ckb: string; ku: string };
export const MAX_SNIPPETS = 30;
export const SNIPPET_MAX = 300;
export const SNIPPET_ID = /^[a-z][a-z0-9-]{0,23}$/;

/** Colours and gradients the admin saved to reuse (dashboard only). */
export type SavedColors = { colors: string[]; gradients: string[] };
export const MAX_SAVED = 24;

export type TextStyles = {
	v: 1;
	styles: Partial<
		Record<TextStyleId, { all?: StyleProps; ckb?: StyleProps; ku?: StyleProps }>
	>;
	custom: CustomStyle[];
	/** Admin-only: never sent to the public page. */
	templates?: PageTemplate[];
	theme?: PageTheme;
	visitor?: VisitorOptions;
	seo?: { ckb?: SeoLang; ku?: SeoLang };
	org?: OrgInfo;
	/** Admin-only. */
	saved?: SavedColors;
	snippets?: Snippet[];
};

const LITERAL_COLOR = (value: unknown): string | null => {
	const c = normalizeColor(value);
	return c && !(PALETTE as readonly string[]).includes(c) ? c : null;
};

/** Absolute https URL or a site path ("/x.png"); nothing else (no javascript:, data:). */
export function safeUrl(value: unknown, max = 500): string | null {
	if (typeof value !== "string") return null;
	const v = value.trim();
	if (!v || v.length > max) return null;
	if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return v;
	if (/^\/(?!\/)[^\s"'<>]*$/.test(v)) return v;
	return null;
}

const clip = (value: unknown, max: number): string | null => {
	if (typeof value !== "string") return null;
	const v = value.replace(/\s+/g, " ").trim().slice(0, max);
	return v || null;
};

function normalizeTheme(raw: unknown): PageTheme | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const r = raw as Record<string, unknown>;
	const out: PageTheme = {};
	const primary = LITERAL_COLOR(r.primary);
	if (primary) out.primary = primary;
	const accent = LITERAL_COLOR(r.accent);
	if (accent) out.accent = accent;
	const radius = clampTo(
		r.radius,
		RANGES_THEME.radius.min,
		RANGES_THEME.radius.max,
		0,
	);
	if (radius !== null) out.radius = radius;
	const shadow = pick(r.shadow, SHADOWS);
	if (shadow) out.shadow = shadow;
	const button = pick(r.button, BUTTON_STYLES);
	if (button) out.button = button;
	const spacing = clampTo(
		r.spacing,
		RANGES_THEME.spacing.min,
		RANGES_THEME.spacing.max,
		2,
	);
	if (spacing !== null && spacing !== 1) out.spacing = spacing;
	return Object.keys(out).length ? out : undefined;
}

function normalizeVisitor(raw: unknown): VisitorOptions | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const r = raw as Record<string, unknown>;
	const out: VisitorOptions = {};
	for (const k of ["progress", "backTop", "share"] as const) {
		if (r[k] === true) out[k] = true;
	}
	return Object.keys(out).length ? out : undefined;
}

function normalizeSeoLang(raw: unknown): SeoLang | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const r = raw as Record<string, unknown>;
	const out: SeoLang = {};
	const title = clip(r.title, SEO_LIMITS.title);
	if (title) out.title = title;
	const description = clip(r.description, SEO_LIMITS.description);
	if (description) out.description = description;
	const image = safeUrl(r.image, SEO_LIMITS.image);
	if (image) out.image = image;
	return Object.keys(out).length ? out : undefined;
}

const PHONE = /^[+\d][\d\s().-]{2,30}$/;
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,200}\.[a-z]{2,24}$/i;

function normalizeOrg(raw: unknown): OrgInfo | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const r = raw as Record<string, unknown>;
	const out: OrgInfo = {};
	const name = clip(r.name, ORG_LIMITS.text);
	if (name) out.name = name;
	const logo = safeUrl(r.logo, ORG_LIMITS.url);
	if (logo) out.logo = logo;
	const address = clip(r.address, ORG_LIMITS.text);
	if (address) out.address = address;
	const phone = clip(r.phone, 32);
	if (phone && PHONE.test(phone)) out.phone = phone;
	const email = clip(r.email, 254);
	if (email && EMAIL.test(email)) out.email = email;
	const social = (Array.isArray(r.social) ? r.social : [])
		.map((u) => safeUrl(u, ORG_LIMITS.url))
		.filter((u): u is string => !!u && u.startsWith("https://"))
		.slice(0, ORG_LIMITS.social);
	if (social.length) out.social = [...new Set(social)];
	return Object.keys(out).length ? out : undefined;
}

function normalizeSnippets(raw: unknown): Snippet[] | undefined {
	if (!Array.isArray(raw)) return undefined;
	const seen = new Set<string>();
	const out: Snippet[] = [];
	for (const item of raw) {
		if (out.length >= MAX_SNIPPETS) break;
		if (!item || typeof item !== "object") continue;
		const r = item as Record<string, unknown>;
		const id = typeof r.id === "string" ? r.id.trim() : "";
		if (!SNIPPET_ID.test(id) || seen.has(id)) continue;
		seen.add(id);
		out.push({
			id,
			ckb: clip(r.ckb, SNIPPET_MAX) ?? "",
			ku: clip(r.ku, SNIPPET_MAX) ?? "",
		});
	}
	return out.length ? out : undefined;
}

/** The snippet values of one language, as the renderer takes them. */
export function snippetValues(
	snippets: readonly Snippet[] | undefined,
	lang: "ckb" | "ku",
): Record<string, string> {
	return Object.fromEntries((snippets ?? []).map((s) => [s.id, s[lang]]));
}

function normalizeSaved(raw: unknown): SavedColors | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const r = raw as Record<string, unknown>;
	const colors = [
		...new Set(
			(Array.isArray(r.colors) ? r.colors : [])
				.map((c) => LITERAL_COLOR(c))
				.filter((c): c is string => !!c),
		),
	].slice(0, MAX_SAVED);
	const gradients = [
		...new Set(
			(Array.isArray(r.gradients) ? r.gradients : [])
				.map((g) => {
					const parts = String(g ?? "")
						.trim()
						.split(/\s+/)
						.map((p) => LITERAL_COLOR(p));
					return parts.length === 2 && parts[0] && parts[1]
						? `${parts[0]} ${parts[1]}`
						: null;
				})
				.filter((g): g is string => !!g),
		),
	].slice(0, MAX_SAVED);
	return colors.length || gradients.length ? { colors, gradients } : undefined;
}

/** Design tokens → CSS custom properties on the page's viewport (read by rich-page.css). */
export function themeCss(theme: PageTheme | undefined, scope: string): string {
	if (!theme) return "";
	const v: string[] = [];
	if (theme.primary) {
		v.push(`--rc-c-primary: ${theme.primary};`);
		v.push(`--rc-c-brand: ${theme.primary};`);
	}
	if (theme.accent) v.push(`--rc-c-warning: ${theme.accent};`);
	if (theme.radius !== undefined) {
		v.push(`--rc-radius: ${theme.radius}px;`);
		v.push(`--rc-radius-image: ${theme.radius}px;`);
	}
	if (theme.shadow) v.push(`--rc-shadow-card: ${SHADOW_CSS[theme.shadow]};`);
	if (theme.button) v.push(`--rc-btn-radius: ${BUTTON_RADIUS[theme.button]};`);
	if (theme.spacing !== undefined) v.push(`--rc-space: ${theme.spacing};`);
	return v.length ? `${scope} { ${v.join(" ")} }` : "";
}

export const EMPTY_TEXT_STYLES: TextStyles = { v: 1, styles: {}, custom: [] };
export const CUSTOM_STYLE_ID = /^[a-z][a-z0-9-]{0,39}$/;
export const MAX_CUSTOM_STYLES = 40;

function normalizeProps(raw: unknown): StyleProps | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const r = raw as Record<string, unknown>;
	const out: StyleProps = {};
	const font = pick(r.font, FONT_IDS);
	if (font) out.font = font;
	const weight = normalizeWeight(r.weight);
	if (weight !== null) out.weight = weight;
	if (r.size && typeof r.size === "object") {
		const s = r.size as Record<string, unknown>;
		const size: StyleProps["size"] = {};
		for (const k of ["d", "t", "m"] as const) {
			const v = clampTo(
				s[k],
				RANGES_TEXT.fontSize.min,
				RANGES_TEXT.fontSize.max,
				3,
			);
			if (v !== null) size[k] = v;
		}
		if (Object.keys(size).length) out.size = size;
	}
	const lh = clampTo(
		r.lh,
		RANGES_TEXT.lineHeight.min,
		RANGES_TEXT.lineHeight.max,
		2,
	);
	if (lh !== null) out.lh = lh;
	const ls = clampTo(
		r.ls,
		RANGES_TEXT.letterSpacing.min,
		RANGES_TEXT.letterSpacing.max,
		3,
	);
	if (ls !== null) out.ls = ls;
	for (const k of ["color", "hover", "bg"] as const) {
		const c = normalizeColor(r[k]);
		if (c) out[k] = c;
	}
	for (const k of ["sa", "sb"] as const) {
		const v = clampTo(r[k], RANGES_TEXT.space.min, RANGES_TEXT.space.max, 2);
		if (v !== null) out[k] = v;
	}
	const c = pick(r.case, STYLE_CASES);
	if (c) out.case = c;
	const d = pick(r.deco, STYLE_DECORATIONS);
	if (d) out.deco = d;
	if (typeof r.italic === "boolean") out.italic = r.italic;
	return Object.keys(out).length ? out : undefined;
}

/** Anything → valid text styles (unknown keys dropped, numbers clamped). */
export function normalizeTextStyles(raw: unknown): TextStyles {
	let value = raw;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return { ...EMPTY_TEXT_STYLES, custom: [] };
		}
	}
	const out: TextStyles = { v: 1, styles: {}, custom: [] };
	if (!value || typeof value !== "object") return out;
	const v = value as Record<string, unknown>;
	const styles = (v.styles ?? {}) as Record<string, unknown>;
	for (const id of TEXT_STYLE_IDS) {
		const entry = styles[id] as Record<string, unknown> | undefined;
		if (!entry || typeof entry !== "object") continue;
		const e: { all?: StyleProps; ckb?: StyleProps; ku?: StyleProps } = {};
		for (const k of ["all", "ckb", "ku"] as const) {
			const p = normalizeProps(entry[k]);
			if (p) e[k] = p;
		}
		if (Object.keys(e).length) out.styles[id] = e;
	}
	const seen = new Set<string>();
	for (const c of Array.isArray(v.custom) ? v.custom : []) {
		if (out.custom.length >= MAX_CUSTOM_STYLES) break;
		const r = c as Record<string, unknown>;
		const id = typeof r.id === "string" ? r.id : "";
		if (!CUSTOM_STYLE_ID.test(id) || seen.has(id)) continue;
		const name = typeof r.name === "string" ? r.name.trim().slice(0, 60) : "";
		if (!name) continue;
		seen.add(id);
		out.custom.push({ id, name, props: normalizeProps(r.props) ?? {} });
	}
	const templates: PageTemplate[] = [];
	const seenTemplates = new Set<string>();
	for (const t of Array.isArray(v.templates) ? v.templates : []) {
		if (templates.length >= MAX_TEMPLATES) break;
		const r = (t ?? {}) as Record<string, unknown>;
		const id = typeof r.id === "string" ? r.id : "";
		const name = typeof r.name === "string" ? r.name.trim().slice(0, 60) : "";
		const kind = pick(r.kind, TEMPLATE_KINDS);
		const html = typeof r.html === "string" ? r.html : "";
		if (
			!CUSTOM_STYLE_ID.test(id) ||
			seenTemplates.has(id) ||
			!name ||
			!kind ||
			!html ||
			html.length > MAX_TEMPLATE_HTML
		)
			continue;
		seenTemplates.add(id);
		templates.push({ id, name, kind, html });
	}
	if (templates.length) out.templates = templates;
	const theme = normalizeTheme(v.theme);
	if (theme) out.theme = theme;
	const visitor = normalizeVisitor(v.visitor);
	if (visitor) out.visitor = visitor;
	if (v.seo && typeof v.seo === "object") {
		const seo = v.seo as Record<string, unknown>;
		const ckb = normalizeSeoLang(seo.ckb);
		const ku = normalizeSeoLang(seo.ku);
		if (ckb || ku) out.seo = { ...(ckb ? { ckb } : {}), ...(ku ? { ku } : {}) };
	}
	const org = normalizeOrg(v.org);
	if (org) out.org = org;
	const saved = normalizeSaved(v.saved);
	if (saved) out.saved = saved;
	const snippets = normalizeSnippets(v.snippets);
	if (snippets) out.snippets = snippets;
	return out;
}

const SIZE_AT = { m: 24, t: 48, d: 64 } as const;

/** Mobile → tablet → desktop, scaling smoothly with the page width (cqi). */
function sizeRules(size: NonNullable<StyleProps["size"]>): {
	base: string;
	wide?: string;
} {
	// A missing device follows the next larger one (or smaller, if none is larger).
	const d = size.d ?? size.t ?? size.m;
	const t = size.t ?? d;
	const m = size.m ?? t;
	const lerp = (a: number, b: number, from: number, to: number) => {
		if (a === b) return `${str(a)}rem`;
		const slope = Math.round(((b - a) / (to - from)) * 100000) / 100000;
		return `clamp(${str(Math.min(a, b))}rem, calc(${str(a)}rem + ${str(slope)} * (100cqi - ${from}rem)), ${str(Math.max(a, b))}rem)`;
	};
	if (m === undefined || t === undefined) return { base: "" };
	const base = lerp(m, t, SIZE_AT.m, SIZE_AT.t);
	const wide = d !== undefined ? lerp(t, d, SIZE_AT.t, SIZE_AT.d) : undefined;
	return { base, wide };
}

const CASE_CSS: Record<string, [string, string]> = {
	none: ["none", "normal"],
	upper: ["uppercase", "normal"],
	lower: ["lowercase", "normal"],
	capitalize: ["capitalize", "normal"],
	smallcaps: ["none", "small-caps"],
};

/** Custom properties for one style (prefix --ts-<id>-). */
function propVars(id: string, p: StyleProps): string[] {
	const v: string[] = [];
	const set = (k: string, value: string) =>
		v.push(`--ts-${id}-${k}: ${value};`);
	if (p.font) set("font", FONTS[p.font].stack);
	if (p.weight) set("weight", str(p.weight));
	if (p.lh) set("lh", str(p.lh));
	if (p.ls !== undefined) set("ls", `${str(p.ls)}em`);
	if (p.color) set("color", colorCss(p.color));
	if (p.hover) set("hover", colorCss(p.hover));
	if (p.bg) set("bg", colorCss(p.bg));
	if (p.sa !== undefined) set("sa", `${str(p.sa)}em`);
	if (p.sb !== undefined) set("sb", `${str(p.sb)}em`);
	if (p.case) {
		set("case", CASE_CSS[p.case][0]);
		set("caps", CASE_CSS[p.case][1]);
	}
	if (p.deco) set("deco", p.deco === "underline" ? "underline" : "none");
	if (p.italic !== undefined) set("style", p.italic ? "italic" : "normal");
	return v;
}

function merge(a?: StyleProps, b?: StyleProps): StyleProps | undefined {
	if (!a) return b;
	if (!b) return a;
	return {
		...a,
		...b,
		size: a.size || b.size ? { ...a.size, ...b.size } : undefined,
	};
}

/**
 * Text styles → CSS: custom properties on each language's document (read
 * by rich-page.css with today's values as fallbacks, so an empty settings
 * object changes nothing) and one rule per custom style. Every value comes
 * out of normalizeTextStyles, so nothing here is free text.
 */
export function textStylesCss(
	input: TextStyles,
	scope = ".rc-viewport",
): string {
	const ts = normalizeTextStyles(input);
	const out: string[] = [];
	const theme = themeCss(ts.theme, scope);
	if (theme) out.push(theme);
	for (const lang of ["ckb", "ku"] as const) {
		const doc = `${scope} .rc-doc:lang(${lang})`;
		const base: string[] = [];
		const wide: string[] = [];
		for (const id of TEXT_STYLE_IDS) {
			const e = ts.styles[id];
			const p = merge(e?.all, e?.[lang]);
			if (!p) continue;
			base.push(...propVars(id, p));
			if (p.size) {
				const r = sizeRules(p.size);
				if (r.base) base.push(`--ts-${id}-size: ${r.base};`);
				if (r.wide) wide.push(`--ts-${id}-size: ${r.wide};`);
			}
		}
		if (base.length) out.push(`${doc} { ${base.join(" ")} }`);
		if (wide.length)
			out.push(
				`@container rc (min-width: 40rem) { ${doc} { ${wide.join(" ")} } }`,
			);
	}
	for (const c of ts.custom) {
		const p = c.props;
		const decl: string[] = [];
		if (p.font) decl.push(`font-family: ${FONTS[p.font].stack};`);
		if (p.weight) decl.push(`font-weight: ${str(p.weight)};`);
		if (p.ls !== undefined) decl.push(`letter-spacing: ${str(p.ls)}em;`);
		if (p.color) decl.push(`color: ${colorCss(p.color)};`);
		if (p.bg) decl.push(`background-color: ${colorCss(p.bg)};`);
		if (p.case) {
			decl.push(`text-transform: ${CASE_CSS[p.case][0]};`);
			decl.push(`font-variant-caps: ${CASE_CSS[p.case][1]};`);
		}
		if (p.deco) decl.push(`text-decoration-line: ${p.deco};`);
		if (p.italic !== undefined)
			decl.push(`font-style: ${p.italic ? "italic" : "normal"};`);
		if (p.size?.d ?? p.size?.t ?? p.size?.m) {
			const r = sizeRules(p.size ?? {});
			if (r.base) decl.push(`font-size: ${r.base};`);
			if (r.wide)
				out.push(
					`@container rc (min-width: 40rem) { ${scope} .rc-doc [data-cs="${c.id}"] { font-size: ${r.wide}; } }`,
				);
		}
		if (decl.length)
			out.unshift(`${scope} .rc-doc [data-cs="${c.id}"] { ${decl.join(" ")} }`);
	}
	return out.join("\n");
}
