/**
 * KHI rich page — extra blocks (spec §16.3–16.5), shared by the editor and the
 * website through the byte-identical src|lib/rich-page folder.
 *
 * Every block here stores plain, canonical HTML — classes plus a few validated
 * `data-*` values and never free inline styles. Interactive ones (tabs, flip
 * cards, marquee, before/after) are fully readable without JavaScript and are
 * enhanced by `interactive.ts`.
 *
 * Kept apart from schema.ts so the core schema stays readable; schema.ts only
 * imports the extension list, the skeleton builder and the content expression.
 */
import { type AnyExtension, type Attributes, Node } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import {
	audioDataAttrs,
	beforeAfterDataAttrs,
	contactDataAttrs,
	contactFormDataAttrs,
	DEFAULT_AUDIO,
	DEFAULT_BEFORE_AFTER,
	DEFAULT_CONTACT,
	DEFAULT_CONTACT_FORM,
	DEFAULT_PDF,
	DEFAULT_QR,
	normalizeAudio,
	normalizeBeforeAfter,
	normalizeContact,
	normalizeContactForm,
	normalizeFootnote,
	normalizePdf,
	normalizeQr,
	pdfDataAttrs,
	qrDataAttrs,
	readContactAttrs,
} from "./extras-render";
import { ICON_NAMES, type IconName } from "./icons";

// ---------- helpers (local copies: schema.ts imports this file) ----------

/** Attribute whose HTML is owned by the node's parse rule and renderHTML. */
function attr(defaultValue: unknown): Attributes[string] {
	return {
		default: defaultValue,
		renderHTML: () => ({}),
		parseHTML: () => null,
	};
}

function pick<T extends string>(
	value: unknown,
	allowed: readonly T[],
	fallback: T,
): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

function int(value: unknown, min: number, max: number, fallback: number) {
	const n =
		typeof value === "number" ? value : Number.parseFloat(String(value));
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, Math.round(n)));
}

const el = (e: unknown) => e as HTMLElement;

/** A node that is just `<tag class>` around its content. */
function part(
	name: string,
	tag: string,
	cls: string,
	content: string,
	options: { group?: string; whitespace?: boolean; isolating?: boolean } = {},
) {
	return Node.create({
		name,
		content,
		...(options.group ? { group: options.group } : {}),
		...(options.isolating ? { isolating: true } : {}),
		parseHTML() {
			return [
				{
					tag: `${tag}.${cls}`,
					// Above the generic p / h4 / div rules (priority 50).
					priority: 100,
					...(options.whitespace
						? { preserveWhitespace: "full" as const }
						: {}),
				},
			];
		},
		renderHTML() {
			return [tag, { class: cls }, 0];
		},
	});
}

// ============================================================
// Read more — long text behind a "read more" summary (details/summary)
// ============================================================

export type ReadMoreAttrs = { open: boolean };
export const DEFAULT_READ_MORE: ReadMoreAttrs = { open: false };

export const ReadMore = Node.create({
	name: "readMore",
	group: "block",
	content: "readMoreSum readMoreBody",
	defining: true,

	addAttributes() {
		return { open: attr(false) };
	},
	parseHTML() {
		return [
			{
				tag: "details.rc-more",
				priority: 100,
				getAttrs: (e) => ({ open: el(e).getAttribute("data-open") === "true" }),
			},
		];
	},
	renderHTML({ node }) {
		// "Open by default" is data, not the boolean `open` attribute: its HTML
		// spelling differs between serializers. The page adds `open` when it
		// renders (render.ts) and the interactive script does too (preview).
		return [
			"details",
			{
				class: "rc-more",
				...(node.attrs.open === true ? { "data-open": "true" } : {}),
			},
			0,
		];
	},
});
export const ReadMoreSum = part(
	"readMoreSum",
	"summary",
	"rc-more-sum",
	"text*",
	{ whitespace: true },
);
export const ReadMoreBody = part(
	"readMoreBody",
	"div",
	"rc-more-body",
	"block+",
);

// ============================================================
// Process steps — numbered (or icon) steps; horizontal on desktop
// ============================================================

export type StepsAttrs = { numbers: boolean };
export const DEFAULT_STEPS: StepsAttrs = { numbers: true };

export const StepsBlock = Node.create({
	name: "stepsBlock",
	group: "block",
	content: "stepItem+",

	addAttributes() {
		return { numbers: attr(true) };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-steps",
				priority: 100,
				getAttrs: (e) => ({
					numbers: el(e).getAttribute("data-numbers") !== "false",
				}),
			},
		];
	},
	renderHTML({ node }) {
		return [
			"div",
			{
				class: "rc-steps",
				...(node.attrs.numbers === false ? { "data-numbers": "false" } : {}),
			},
			0,
		];
	},
});

export type StepAttrs = { icon: IconName | "" };

export function normalizeIcon(value: unknown): IconName | "" {
	return (ICON_NAMES as readonly string[]).includes(value as string)
		? (value as IconName)
		: "";
}

export const StepItem = Node.create({
	name: "stepItem",
	content: "stepTitle stepText",
	defining: true,

	addAttributes() {
		return { icon: attr("") };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-step",
				priority: 100,
				getAttrs: (e) => ({
					icon: normalizeIcon(el(e).getAttribute("data-icon")),
				}),
			},
		];
	},
	renderHTML({ node }) {
		const icon = normalizeIcon(node.attrs.icon);
		return [
			"div",
			{ class: "rc-step", ...(icon ? { "data-icon": icon } : {}) },
			0,
		];
	},
});
export const StepTitle = part("stepTitle", "h4", "rc-step-title", "text*", {
	whitespace: true,
});
export const StepText = part("stepText", "p", "rc-step-text", "text*", {
	whitespace: true,
});

// ============================================================
// Progress bars (skill bars) — label + percentage, fill when visible
// ============================================================

export const BAR_RANGE = { min: 0, max: 100, fallback: 50 } as const;

export const BarsBlock = part("barsBlock", "div", "rc-bars", "barItem+", {
	group: "block",
});

export const normalizeBarValue = (value: unknown) =>
	int(value, BAR_RANGE.min, BAR_RANGE.max, BAR_RANGE.fallback);

/** Canonical attributes of one bar: the value and the style rebuilt from it. */
export function barAttrs(value: number): Record<string, string> {
	const v = normalizeBarValue(value);
	return { class: "rc-bar", "data-value": String(v), style: `--v: ${v}%;` };
}

export const BarItem = Node.create({
	name: "barItem",
	content: "text*",
	defining: true,

	addAttributes() {
		return { value: attr(BAR_RANGE.fallback) };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-bar",
				priority: 100,
				preserveWhitespace: "full",
				getAttrs: (e) => ({
					value: normalizeBarValue(el(e).getAttribute("data-value")),
				}),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", barAttrs(node.attrs.value), 0];
	},
});

// ============================================================
// Flip cards — front and back; flip on hover / tap / Enter
// ============================================================

export const FLIP_COLS = [2, 3, 4] as const;
export type FlipAttrs = { cols: number };
export const DEFAULT_FLIPS: FlipAttrs = { cols: 3 };

export function normalizeFlips(
	raw: Partial<Record<string, unknown>>,
): FlipAttrs {
	const n = Number(raw.cols);
	return {
		cols: (FLIP_COLS as readonly number[]).includes(n) ? n : DEFAULT_FLIPS.cols,
	};
}

export function flipsAttrs(a: FlipAttrs): Record<string, string> {
	return {
		class: "rc-flips",
		...(a.cols !== DEFAULT_FLIPS.cols ? { "data-cols": String(a.cols) } : {}),
	};
}

export const FlipGrid = Node.create({
	name: "flipGrid",
	group: "block",
	content: "flipCard+",

	addAttributes() {
		return { cols: attr(DEFAULT_FLIPS.cols) };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-flips",
				priority: 100,
				getAttrs: (e) =>
					normalizeFlips({ cols: el(e).getAttribute("data-cols") }),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", flipsAttrs(normalizeFlips(node.attrs)), 0];
	},
});
export const FlipCard = part(
	"flipCard",
	"div",
	"rc-flip",
	"flipFront flipBack",
	{
		isolating: true,
	},
);
export const FlipFront = part("flipFront", "div", "rc-flip-front", "block+");
export const FlipBack = part("flipBack", "div", "rc-flip-back", "block+");

// ============================================================
// Marquee — a scrolling ribbon of short texts; pauses on hover
// ============================================================

export const MARQUEE_SPEEDS = ["slow", "normal", "fast"] as const;
export type MarqueeAttrs = {
	speed: (typeof MARQUEE_SPEEDS)[number];
	pause: boolean;
};
export const DEFAULT_MARQUEE: MarqueeAttrs = { speed: "normal", pause: true };

export function normalizeMarquee(
	raw: Partial<Record<string, unknown>>,
): MarqueeAttrs {
	return {
		speed: pick(raw.speed, MARQUEE_SPEEDS, "normal"),
		pause: raw.pause !== false && raw.pause !== "false",
	};
}

export function marqueeAttrs(a: MarqueeAttrs): Record<string, string> {
	return {
		class: "rc-marquee",
		...(a.speed !== "normal" ? { "data-speed": a.speed } : {}),
		...(a.pause ? {} : { "data-pause": "false" }),
	};
}

export const Marquee = Node.create({
	name: "marquee",
	group: "block",
	content: "marqueeItem+",

	addAttributes() {
		return { speed: attr("normal"), pause: attr(true) };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-marquee",
				priority: 100,
				getAttrs: (e) =>
					normalizeMarquee({
						speed: el(e).getAttribute("data-speed"),
						pause: el(e).getAttribute("data-pause"),
					}),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", marqueeAttrs(normalizeMarquee(node.attrs)), 0];
	},
});
export const MarqueeItem = part(
	"marqueeItem",
	"span",
	"rc-marquee-item",
	"text*",
	{ whitespace: true },
);

// ============================================================
// Bento grid — cells of different sizes in one grid
// ============================================================

export const BENTO_COLS = [3, 4] as const;
export const BENTO_LOOKS = ["card", "plain", "brand"] as const;
export type BentoAttrs = { cols: number };
export type BentoCellAttrs = {
	c: number;
	r: number;
	look: (typeof BENTO_LOOKS)[number];
};
export const DEFAULT_BENTO: BentoAttrs = { cols: 3 };
export const DEFAULT_BENTO_CELL: BentoCellAttrs = { c: 1, r: 1, look: "card" };

export function normalizeBento(
	raw: Partial<Record<string, unknown>>,
): BentoAttrs {
	const n = Number(raw.cols);
	return { cols: (BENTO_COLS as readonly number[]).includes(n) ? n : 3 };
}

export function normalizeBentoCell(
	raw: Partial<Record<string, unknown>>,
): BentoCellAttrs {
	return {
		c: int(raw.c, 1, 3, 1),
		r: int(raw.r, 1, 2, 1),
		look: pick(raw.look, BENTO_LOOKS, "card"),
	};
}

export function bentoAttrs(a: BentoAttrs): Record<string, string> {
	return {
		class: "rc-bento",
		...(a.cols !== DEFAULT_BENTO.cols ? { "data-cols": String(a.cols) } : {}),
	};
}

export function bentoCellAttrs(a: BentoCellAttrs): Record<string, string> {
	return {
		class: "rc-bento-cell",
		...(a.c > 1 ? { "data-c": String(a.c) } : {}),
		...(a.r > 1 ? { "data-r": String(a.r) } : {}),
		...(a.look !== "card" ? { "data-look": a.look } : {}),
	};
}

export const BentoGrid = Node.create({
	name: "bentoGrid",
	group: "block",
	content: "bentoCell+",

	addAttributes() {
		return { cols: attr(DEFAULT_BENTO.cols) };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-bento",
				priority: 100,
				getAttrs: (e) =>
					normalizeBento({ cols: el(e).getAttribute("data-cols") }),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", bentoAttrs(normalizeBento(node.attrs)), 0];
	},
});

export const BentoCell = Node.create({
	name: "bentoCell",
	content: "block+",
	isolating: true,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_BENTO_CELL).map(([k, v]) => [k, attr(v)]),
		);
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-bento-cell",
				priority: 100,
				getAttrs: (e) =>
					normalizeBentoCell({
						c: el(e).getAttribute("data-c"),
						r: el(e).getAttribute("data-r"),
						look: el(e).getAttribute("data-look"),
					}),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", bentoCellAttrs(normalizeBentoCell(node.attrs)), 0];
	},
});

// ============================================================
// Tabs — one panel shown at a time; an accordion on phones
// ============================================================

export const TAB_LOOKS = ["line", "pills"] as const;
export type TabsAttrs = { look: (typeof TAB_LOOKS)[number] };
export const DEFAULT_TABS: TabsAttrs = { look: "line" };

export function normalizeTabs(
	raw: Partial<Record<string, unknown>>,
): TabsAttrs {
	return { look: pick(raw.look, TAB_LOOKS, "line") };
}

export function tabsAttrs(a: TabsAttrs): Record<string, string> {
	return {
		class: "rc-tabs",
		...(a.look !== "line" ? { "data-look": a.look } : {}),
	};
}

export const TabsBlock = Node.create({
	name: "tabsBlock",
	group: "block",
	content: "tabItem+",

	addAttributes() {
		return { look: attr("line") };
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-tabs",
				priority: 100,
				getAttrs: (e) =>
					normalizeTabs({ look: el(e).getAttribute("data-look") }),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", tabsAttrs(normalizeTabs(node.attrs)), 0];
	},
});
export const TabItem = part("tabItem", "div", "rc-tab", "tabTitle tabBody", {
	isolating: true,
});
export const TabTitle = part("tabTitle", "p", "rc-tab-title", "text*", {
	whitespace: true,
});
export const TabBody = part("tabBody", "div", "rc-tab-body", "block+");

// ============================================================
// Contact block and QR code — data-only placeholders drawn at render time
// (extras-render.ts); atoms, edited from the toolbar.
// ============================================================

export const ContactBlock = Node.create({
	name: "contactBlock",
	group: "block",
	atom: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_CONTACT).map(([k, v]) => [k, attr(v)]),
		);
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-contact",
				priority: 100,
				getAttrs: (e) => readContactAttrs((n) => el(e).getAttribute(n)),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", contactDataAttrs(normalizeContact(node.attrs))];
	},
});

export const QrBlock = Node.create({
	name: "qrBlock",
	group: "block",
	atom: true,
	selectable: true,
	draggable: false,

	addAttributes() {
		return Object.fromEntries(
			Object.entries(DEFAULT_QR).map(([k, v]) => [k, attr(v)]),
		);
	},
	parseHTML() {
		return [
			{
				tag: "div.rc-qr",
				priority: 100,
				getAttrs: (e) =>
					normalizeQr({
						kind: el(e).getAttribute("data-kind"),
						value: el(e).getAttribute("data-value"),
						size: el(e).getAttribute("data-size"),
						label: el(e).getAttribute("data-label"),
					}),
			},
		];
	},
	renderHTML({ node }) {
		return ["div", qrDataAttrs(normalizeQr(node.attrs))];
	},
});

/** An atom whose whole content is a few validated data-* values. */
function placeholder(
	name: string,
	cls: string,
	defaults: Record<string, unknown>,
	read: (get: (attr: string) => string | null) => Record<string, unknown>,
	write: (attrs: Record<string, unknown>) => Record<string, string>,
) {
	return Node.create({
		name,
		group: "block",
		atom: true,
		selectable: true,
		draggable: false,
		addAttributes() {
			return Object.fromEntries(
				Object.entries(defaults).map(([k, v]) => [k, attr(v)]),
			);
		},
		parseHTML() {
			return [
				{
					tag: `div.${cls}`,
					priority: 100,
					getAttrs: (e) => read((n) => el(e).getAttribute(n)),
				},
			];
		},
		renderHTML({ node }) {
			return ["div", write(node.attrs)];
		},
	});
}

/** Before / after slider: two pictures, one divider (works in RTL and LTR). */
export const BeforeAfter = placeholder(
	"beforeAfter",
	"rc-ba",
	DEFAULT_BEFORE_AFTER,
	(get) =>
		normalizeBeforeAfter({
			before: get("data-before"),
			after: get("data-after"),
			altBefore: get("data-alt-b"),
			altAfter: get("data-alt-a"),
			pos: get("data-pos"),
		}),
	(a) => beforeAfterDataAttrs(normalizeBeforeAfter(a)),
);

/** The site's contact form placed in the page (reuses the contact page's action and schema). */
export const ContactFormBlock = placeholder(
	"contactForm",
	"rc-cform",
	DEFAULT_CONTACT_FORM,
	(get) => normalizeContactForm({ title: get("data-title") }),
	(a) => contactFormDataAttrs(normalizeContactForm(a)),
);

/** Audio player — an uploaded file or any https audio address. */
export const AudioBlock = placeholder(
	"audioBlock",
	"rc-audio",
	DEFAULT_AUDIO,
	(get) => normalizeAudio({ src: get("data-src"), title: get("data-title") }),
	(a) => audioDataAttrs(normalizeAudio(a)),
);

/** PDF: a preview frame plus a download button. */
export const PdfBlock = placeholder(
	"pdfBlock",
	"rc-pdf",
	DEFAULT_PDF,
	(get) =>
		normalizePdf({
			src: get("data-src"),
			title: get("data-title"),
			vh: get("data-vh"),
		}),
	(a) => pdfDataAttrs(normalizePdf(a)),
);

// ============================================================
// Footnote — an inline numbered reference; the note text is its data
// ============================================================

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		footnote: {
			/** Insert an empty footnote at the caret and select it (its text is edited in the toolbar). */
			insertFootnote: () => ReturnType;
		};
	}
}

export const Footnote = Node.create({
	name: "footnote",
	group: "inline",
	inline: true,
	atom: true,
	selectable: true,

	addAttributes() {
		return { text: attr("") };
	},
	parseHTML() {
		return [
			{
				tag: "sup.rc-fn",
				priority: 100,
				getAttrs: (e) => ({
					text: normalizeFootnote(el(e).getAttribute("data-fn")),
				}),
			},
		];
	},
	renderHTML({ node }) {
		const text = normalizeFootnote(node.attrs.text);
		return ["sup", { class: "rc-fn", ...(text ? { "data-fn": text } : {}) }];
	},
	addCommands() {
		return {
			insertFootnote:
				() =>
				({ state, tr, dispatch }) => {
					const node = state.schema.nodes.footnote?.create({ text: "" });
					if (!node) return false;
					if (dispatch) {
						tr.replaceSelectionWith(node);
						let at = -1;
						tr.doc.descendants((n, pos) => {
							if (at < 0 && n === node) at = pos;
							return at < 0;
						});
						if (at >= 0) tr.setSelection(NodeSelection.create(tr.doc, at));
					}
					return true;
				},
		};
	},
});

// ============================================================
// Snippet — a reusable text placed in a sentence (its value lives in the page settings)
// ============================================================

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		snippet: {
			/** Insert the snippet `id` at the caret. */
			insertSnippet: (id: string) => ReturnType;
		};
	}
}

const SNIPPET_ID = /^[a-z][a-z0-9-]{0,23}$/;

export const Snippet = Node.create({
	name: "snippet",
	group: "inline",
	inline: true,
	atom: true,
	selectable: true,

	addAttributes() {
		return { id: attr("") };
	},
	parseHTML() {
		return [
			{
				tag: "span.rc-snip",
				priority: 100,
				getAttrs: (e) => {
					const id = el(e).getAttribute("data-id") ?? "";
					return SNIPPET_ID.test(id) ? { id } : false;
				},
			},
		];
	},
	renderHTML({ node }) {
		const id = SNIPPET_ID.test(String(node.attrs.id))
			? String(node.attrs.id)
			: "";
		return ["span", { class: "rc-snip", "data-id": id }];
	},
	addCommands() {
		return {
			insertSnippet:
				(id: string) =>
				({ commands }) =>
					SNIPPET_ID.test(id)
						? commands.insertContent({ type: "snippet", attrs: { id } })
						: false,
		};
	},
});

// ============================================================
// Registry
// ============================================================

/** Block nodes that may also sit inside columns (the rest are layout containers). */
export const EXTRA_COLUMN_BLOCKS = [
	"readMore",
	"stepsBlock",
	"barsBlock",
	"flipGrid",
	"marquee",
	"tabsBlock",
	"contactBlock",
	"qrBlock",
	"beforeAfter",
	"audioBlock",
	"pdfBlock",
	"contactForm",
] as const;

export const EXTRA_EXTENSIONS: AnyExtension[] = [
	ReadMore,
	ReadMoreSum,
	ReadMoreBody,
	StepsBlock,
	StepItem,
	StepTitle,
	StepText,
	BarsBlock,
	BarItem,
	FlipGrid,
	FlipCard,
	FlipFront,
	FlipBack,
	Marquee,
	MarqueeItem,
	BentoGrid,
	BentoCell,
	TabsBlock,
	TabItem,
	TabTitle,
	TabBody,
	ContactBlock,
	QrBlock,
	BeforeAfter,
	AudioBlock,
	PdfBlock,
	Footnote,
	ContactFormBlock,
	Snippet,
];

export const EXTRA_BLOCK_KINDS = [
	"readMore",
	"steps",
	"bars",
	"flips",
	"marquee",
	"bento",
	"tabs",
	"contact",
	"qr",
	"beforeAfter",
	"audio",
	"pdf",
	"contactForm",
] as const;
export type ExtraBlockKind = (typeof EXTRA_BLOCK_KINDS)[number];

/** A ready, empty skeleton (never sample text) for the Insert panel. */
export function extraSkeleton(
	schema: Schema,
	kind: ExtraBlockKind,
): PMNode | null {
	const n = (name: string) => schema.nodes[name];
	const para = () => n("paragraph")?.create() ?? null;
	switch (kind) {
		case "readMore":
			return (
				n("readMore")?.create(null, [
					n("readMoreSum")?.create(),
					n("readMoreBody")?.create(null, [para()].filter(Boolean) as PMNode[]),
				]) ?? null
			);
		case "steps":
			return (
				n("stepsBlock")?.create(null, [
					n("stepItem")?.create(null, [
						n("stepTitle")?.create(),
						n("stepText")?.create(),
					]),
				]) ?? null
			);
		case "bars":
			return n("barsBlock")?.create(null, [n("barItem")?.create()]) ?? null;
		case "flips":
			return (
				n("flipGrid")?.create(null, [
					n("flipCard")?.create(null, [
						n("flipFront")?.create(null, [para()].filter(Boolean) as PMNode[]),
						n("flipBack")?.create(null, [para()].filter(Boolean) as PMNode[]),
					]),
				]) ?? null
			);
		case "marquee":
			return n("marquee")?.create(null, [n("marqueeItem")?.create()]) ?? null;
		case "bento":
			return (
				n("bentoGrid")?.create(null, [
					n("bentoCell")?.create(
						{ c: 2, r: 1, look: "card" },
						[para()].filter(Boolean) as PMNode[],
					),
					n("bentoCell")?.create(null, [para()].filter(Boolean) as PMNode[]),
				]) ?? null
			);
		case "contact":
			return n("contactBlock")?.create() ?? null;
		case "qr":
			return n("qrBlock")?.create() ?? null;
		case "beforeAfter":
			return n("beforeAfter")?.create() ?? null;
		case "audio":
			return n("audioBlock")?.create() ?? null;
		case "pdf":
			return n("pdfBlock")?.create() ?? null;
		case "contactForm":
			return n("contactForm")?.create() ?? null;
		case "tabs":
			return (
				n("tabsBlock")?.create(null, [
					n("tabItem")?.create(null, [
						n("tabTitle")?.create(),
						n("tabBody")?.create(null, [para()].filter(Boolean) as PMNode[]),
					]),
				]) ?? null
			);
	}
}
