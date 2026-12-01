/**
 * Text formats as editor schema (spec §4): attributes on the starter nodes,
 * the extra marks and the extra blocks. Shared byte-for-byte with the
 * dashboard (see schema.ts); the stored form of every value comes from
 * formats.ts, so the website, the dashboard and the sanitizers agree.
 */
import {
	type Attributes,
	Extension,
	Mark,
	mergeAttributes,
	Node,
} from "@tiptap/core";
import { TextStyle } from "@tiptap/extension-text-style";
import {
	blockSettingsAttrs,
	CALLOUT_TONES,
	CHECK_MARKS,
	CODE_VARIANTS,
	CUSTOM_STYLE_ID,
	calloutAttrs,
	DEFAULT_BLOCK_SETTINGS,
	dividerAttrs,
	HEADING_LEVELS,
	highlightAttrs,
	inlineStyleAttrs,
	listAttrs,
	normalizeBlockSettings,
	normalizeCalloutAttrs,
	normalizeColor,
	normalizeInlineStyle,
	normalizeListAttrs,
	normalizeUnderline,
	PARAGRAPH_VARIANTS,
	pick,
	QUOTE_VARIANTS,
	RANGES_TEXT,
	readBlockSettings,
	readListAttrs,
	underlineAttrs,
} from "./formats";

const same = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b);

// biome-ignore lint/suspicious/noExplicitAny: TipTap hands attribute values over untyped.
type NodeAttrs = Record<string, any>;

/** A group of settings stored as ONE attribute (an object, null = defaults). */
function group(
	read: (el: HTMLElement) => unknown,
	render: (attrs: NodeAttrs) => Record<string, string | undefined>,
): Attributes[string] {
	return {
		default: null,
		keepOnSplit: false,
		parseHTML: (el) => read(el as HTMLElement),
		renderHTML: (attrs) =>
			Object.fromEntries(
				Object.entries(render(attrs)).filter(([, v]) => v !== undefined),
			),
	};
}

/** The text of an attribute, trimmed and cut to `max`, or null when empty. */
const text = (value: unknown, max: number) => {
	const t = typeof value === "string" ? value.trim().slice(0, max) : "";
	return t || null;
};

const INLINE_DATA = [
	"data-fs",
	"data-fw",
	"data-ls",
	"data-case",
	"data-shadow",
	"data-grad",
	"data-font",
];

/**
 * Attributes added to the starter nodes. Each group is one attribute whose
 * value is null when nothing is set, so plain content keeps plain HTML.
 */
export const RichTextFormats = Extension.create({
	name: "richTextFormats",

	addGlobalAttributes() {
		return [
			{
				types: ["paragraph", "heading"],
				attributes: {
					block: group(
						(el) => {
							const s = readBlockSettings(el);
							return same(s, DEFAULT_BLOCK_SETTINGS) ? null : s;
						},
						(attrs) =>
							attrs.block
								? blockSettingsAttrs(normalizeBlockSettings(attrs.block))
								: {},
					),
				},
			},
			{
				types: ["paragraph"],
				attributes: {
					variant: group(
						(el) =>
							PARAGRAPH_VARIANTS.find((v) =>
								el.classList.contains(`rc-${v}`),
							) ?? null,
						(attrs) => {
							const v = pick(attrs.variant, PARAGRAPH_VARIANTS);
							return v ? { class: `rc-${v}` } : {};
						},
					),
				},
			},
			{
				types: ["heading"],
				attributes: {
					// "Style as H2": the level stays (document structure), the look changes.
					look: group(
						(el) => {
							const n = Number(el.getAttribute("data-look"));
							return (HEADING_LEVELS as readonly number[]).includes(n)
								? n
								: null;
						},
						(attrs) => {
							const n = Number(attrs.look);
							return (HEADING_LEVELS as readonly number[]).includes(n) &&
								n !== attrs.level
								? { "data-look": String(n) }
								: {};
						},
					),
				},
			},
			{
				types: ["blockquote"],
				attributes: {
					quote: group(
						(el) => pick(el.getAttribute("data-variant"), QUOTE_VARIANTS),
						(attrs) => {
							const v = pick(attrs.quote, QUOTE_VARIANTS);
							return v && v !== "line" ? { "data-variant": v } : {};
						},
					),
				},
			},
			{
				types: ["horizontalRule"],
				attributes: {
					divider: group(
						(el) => {
							const a = dividerAttrs(
								el.getAttribute("data-variant"),
								el.getAttribute("data-icon"),
							);
							return a["data-variant"]
								? { variant: a["data-variant"], icon: a["data-icon"] ?? null }
								: null;
						},
						(attrs) => {
							const d = attrs.divider as {
								variant?: string;
								icon?: string;
							} | null;
							return d ? dividerAttrs(d.variant, d.icon) : {};
						},
					),
				},
			},
			{
				types: ["bulletList", "orderedList"],
				attributes: {
					list: group(
						(el) => {
							const a = readListAttrs(el, el.tagName === "OL");
							return same(a, normalizeListAttrs({}, el.tagName === "OL"))
								? null
								: a;
						},
						(attrs) =>
							attrs.list
								? listAttrs(
										normalizeListAttrs(
											attrs.list as Record<string, unknown>,
											"start" in attrs,
										),
									)
								: {},
					),
				},
			},
			{
				types: ["listItem"],
				attributes: {
					check: group(
						(el) => pick(el.getAttribute("data-check"), CHECK_MARKS),
						(attrs) => {
							const c = pick(attrs.check, CHECK_MARKS);
							return c ? { "data-check": c } : {};
						},
					),
				},
			},
			{
				types: ["codeBlock"],
				attributes: {
					code: group(
						(el) =>
							pick(el.getAttribute("data-variant"), CODE_VARIANTS) === "plain"
								? "plain"
								: null,
						(attrs) =>
							attrs.code === "plain" ? { "data-variant": "plain" } : {},
					),
				},
			},
			{
				types: ["underline"],
				attributes: {
					line: group(
						(el) => {
							const u = normalizeUnderline({
								style: el.getAttribute("data-u"),
								color: el.getAttribute("data-uc"),
								thickness: el.getAttribute("data-ut"),
							});
							return u.style || u.color || u.thickness !== null ? u : null;
						},
						(attrs) =>
							attrs.line
								? underlineAttrs(
										normalizeUnderline(attrs.line as Record<string, unknown>),
									)
								: {},
					),
				},
			},
			{
				types: ["textStyle"],
				attributes: {
					inline: group(
						(el) => {
							const s = normalizeInlineStyle({
								fs: el.getAttribute("data-fs"),
								fw: el.getAttribute("data-fw"),
								ls: el.getAttribute("data-ls"),
								case: el.getAttribute("data-case"),
								shadow: el.getAttribute("data-shadow"),
								grad: el.getAttribute("data-grad"),
								font: el.getAttribute("data-font"),
							});
							return Object.values(s).some((v) => v !== null) ? s : null;
						},
						(attrs) =>
							attrs.inline
								? inlineStyleAttrs(
										normalizeInlineStyle(
											attrs.inline as Record<string, unknown>,
										),
									)
								: {},
					),
				},
			},
		];
	},
});

/** TipTap's TextStyle, also recognising spans that carry only our data-* settings. */
export const PageTextStyle = TextStyle.extend({
	parseHTML() {
		return [
			{
				tag: "span",
				consuming: false,
				getAttrs: (element) => {
					const el = element as HTMLElement;
					if (
						el.classList.contains("rc-img") ||
						el.classList.contains("rc-img-cap")
					)
						return false;
					return el.hasAttribute("style") ||
						INLINE_DATA.some((a) => el.hasAttribute(a))
						? {}
						: false;
				},
			},
		];
	},
});

// ============================================================
// Marks
// ============================================================

const simpleMark = (name: string, tag: string, excludes?: string) =>
	Mark.create({
		name,
		excludes,
		parseHTML() {
			return [{ tag }];
		},
		renderHTML() {
			return [tag, 0];
		},
	});

export const Superscript = simpleMark("superscript", "sup", "subscript");
export const Subscript = simpleMark("subscript", "sub", "superscript");
/** A keyboard key: Ctrl, ⌘, Enter. */
export const Kbd = simpleMark("kbd", "kbd");

/** `<mark>`: marked text; with a colour, the highlighter. */
export const Highlight = Mark.create({
	name: "highlight",
	addAttributes() {
		return {
			color: {
				default: null,
				parseHTML: (el) => normalizeColor(el.getAttribute("data-color")),
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [{ tag: "mark" }];
	},
	renderHTML({ mark }) {
		return ["mark", highlightAttrs(normalizeColor(mark.attrs.color)), 0];
	},
});

/** A short note shown on hover / focus (tap on phones). */
export const Tooltip = Mark.create({
	name: "tooltip",
	inclusive: false,
	addAttributes() {
		return {
			text: {
				default: null,
				parseHTML: (el) =>
					text(el.getAttribute("data-tip"), RANGES_TEXT.tooltip),
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [
			{
				tag: "span.rc-tip[data-tip]",
				getAttrs: (el) =>
					text(
						(el as HTMLElement).getAttribute("data-tip"),
						RANGES_TEXT.tooltip,
					)
						? null
						: false,
			},
		];
	},
	renderHTML({ mark }) {
		const t = text(mark.attrs.text, RANGES_TEXT.tooltip) ?? "";
		return [
			"span",
			{ class: "rc-tip", tabindex: "0", "data-tip": t, "aria-description": t },
			0,
		];
	},
});

/** An abbreviation with its full meaning on hover. */
export const Abbr = Mark.create({
	name: "abbr",
	inclusive: false,
	addAttributes() {
		return {
			title: {
				default: null,
				parseHTML: (el) => text(el.getAttribute("title"), RANGES_TEXT.abbr),
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [{ tag: "abbr[title]" }];
	},
	renderHTML({ mark }) {
		return [
			"abbr",
			{ title: text(mark.attrs.title, RANGES_TEXT.abbr) ?? "" },
			0,
		];
	},
});

/** Mixed direction: an English name or a phone number inside Kurdish text. */
export const TextDirection = Mark.create({
	name: "textDir",
	inclusive: false,
	addAttributes() {
		return {
			dir: {
				default: "ltr",
				parseHTML: (el) => (el.getAttribute("dir") === "rtl" ? "rtl" : "ltr"),
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [{ tag: "bdi" }];
	},
	renderHTML({ mark }) {
		return ["bdi", { dir: mark.attrs.dir === "rtl" ? "rtl" : "ltr" }, 0];
	},
});

/** A custom (named) text style from the Text styles panel. */
export const CustomStyle = Mark.create({
	name: "customStyle",
	addAttributes() {
		return {
			id: {
				default: null,
				parseHTML: (el) => {
					const id = el.getAttribute("data-cs");
					return id && CUSTOM_STYLE_ID.test(id) ? id : null;
				},
				renderHTML: () => ({}),
			},
		};
	},
	parseHTML() {
		return [
			{
				tag: "span[data-cs]",
				consuming: false,
				getAttrs: (el) =>
					CUSTOM_STYLE_ID.test(
						(el as HTMLElement).getAttribute("data-cs") ?? "",
					)
						? null
						: false,
			},
		];
	},
	renderHTML({ mark }) {
		return ["span", { "data-cs": mark.attrs.id }, 0];
	},
});

// ============================================================
// Blocks
// ============================================================

export const Callout = Node.create({
	name: "callout",
	group: "block",
	content:
		"(paragraph | heading | bulletList | orderedList | definitionList | horizontalRule)+",
	isolating: true,
	defining: true,

	addAttributes() {
		return {
			tone: { default: "info", parseHTML: () => null, renderHTML: () => ({}) },
			icon: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
			bg: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
			border: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
		};
	},

	parseHTML() {
		return [
			{
				tag: "div.rc-callout",
				contentElement: ".rc-callout-body",
				getAttrs: (element) => {
					const el = element as HTMLElement;
					return normalizeCalloutAttrs({
						tone: el.getAttribute("data-tone"),
						icon: el.getAttribute("data-icon"),
						bg: el.getAttribute("data-bg"),
						border: el.getAttribute("data-border"),
					});
				},
			},
		];
	},

	renderHTML({ node }) {
		return [
			"div",
			calloutAttrs(normalizeCalloutAttrs(node.attrs)),
			["div", { class: "rc-callout-body" }, 0],
		];
	},
});

export const DefinitionList = Node.create({
	name: "definitionList",
	group: "block",
	content: "(definitionTerm definitionDesc+)+",
	defining: true,
	parseHTML() {
		return [{ tag: "dl" }];
	},
	renderHTML({ HTMLAttributes }) {
		return ["dl", mergeAttributes(HTMLAttributes), 0];
	},
});

export const DefinitionTerm = Node.create({
	name: "definitionTerm",
	content: "inline*",
	defining: true,
	parseHTML() {
		return [{ tag: "dt" }];
	},
	renderHTML() {
		return ["dt", 0];
	},
});

export const DefinitionDesc = Node.create({
	name: "definitionDesc",
	content: "inline*",
	defining: true,
	parseHTML() {
		return [{ tag: "dd" }];
	},
	renderHTML() {
		return ["dd", 0];
	},
});

export { CALLOUT_TONES };
