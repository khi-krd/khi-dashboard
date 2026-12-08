/**
 * KHI rich page — the blocks that are stored as a tiny data-only placeholder and
 * drawn at render time (spec §16.5): the QR code and the contact block.
 *
 * `expandExtras(root, ctx)` is shared byte-for-byte with the dashboard, so the
 * public page (server side), the designer canvas and the designer's preview all
 * build the very same markup from the same validated attributes. Everything
 * written into the page is escaped here; nothing user-typed is ever parsed as
 * HTML.
 */
import { encode } from "uqr";
import { normalizeHotspots } from "./hotspots";

export type RichLang = "ckb" | "ku";

// ============================================================
// Labels (the page is in one language, so the block speaks it)
// ============================================================

export const DAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const;
export type Day = (typeof DAYS)[number];

type Labels = {
	days: Record<Day, string>;
	address: string;
	phone: string;
	email: string;
	whatsapp: string;
	hours: string;
	closed: string;
	openNow: string;
	closedNow: string;
	qr: string;
	compare: string;
	before: string;
	after: string;
	download: string;
	note: string;
	notes: string;
	back: string;
	contactUs: string;
	hsMore: string;
	hsClose: string;
};

export const CONTACT_LABELS: Record<RichLang, Labels> = {
	ckb: {
		days: {
			sat: "شەممە",
			sun: "یەکشەممە",
			mon: "دووشەممە",
			tue: "سێشەممە",
			wed: "چوارشەممە",
			thu: "پێنجشەممە",
			fri: "هەینی",
		},
		address: "ناونیشان",
		phone: "تەلەفۆن",
		email: "ئیمەیڵ",
		whatsapp: "پەیوەندی بە واتسئاپ",
		hours: "کاتی کارکردن",
		closed: "داخراوە",
		openNow: "ئێستا کراوەیە",
		closedNow: "ئێستا داخراوە",
		qr: "کۆدی QR",
		compare: "بەراوردی پێش و دوای",
		before: "پێش",
		after: "دوای",
		download: "داگرتنی فایل",
		note: "پەراوێز",
		notes: "پەراوێزەکان",
		back: "گەڕانەوە بۆ دەق",
		contactUs: "نامەمان بۆ بنێرە — بڕۆ بۆ پەڕەی پەیوەندی",
		hsMore: "زیاتر",
		hsClose: "داخستن",
	},
	ku: {
		days: {
			sat: "Şemî",
			sun: "Yekşem",
			mon: "Duşem",
			tue: "Sêşem",
			wed: "Çarşem",
			thu: "Pêncşem",
			fri: "Înî",
		},
		address: "Navnîşan",
		phone: "Telefon",
		email: "E-name",
		whatsapp: "Bi WhatsApp bang bike",
		hours: "Dema xebatê",
		closed: "Girtî",
		openNow: "Niha vekirî ye",
		closedNow: "Niha girtî ye",
		qr: "Koda QR",
		compare: "Berawirdkirina berî û piştî",
		before: "Berî",
		after: "Piştî",
		download: "Pelê dakêşe",
		note: "Têbînî",
		notes: "Têbînî",
		back: "Vegere nivîsê",
		contactUs: "Nameyekê ji me re bişîne — biçe rûpela têkiliyê",
		hsMore: "Zêdetir",
		hsClose: "Bigire",
	},
};

// ============================================================
// Validation shared by the schema node and the expansion
// ============================================================

export const SITE_TIMEZONE = "Asia/Baghdad";
const TZ = /^[A-Za-z]+(?:\/[A-Za-z_+-]+){1,2}$/;
const HOURS =
	/^(?:closed|\d{2}:\d{2}-\d{2}:\d{2}(?:,\d{2}:\d{2}-\d{2}:\d{2}){0,3})$/;

const clip = (value: unknown, max: number): string => {
	if (typeof value !== "string") return "";
	// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what is being removed.
	return value
		.replace(/[\u0000-\u001f\u007f]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, max);
};

export type ContactAttrs = {
	address: string;
	phone: string;
	email: string;
	/** Digits only, country code first (no "+"). */
	wa: string;
	waText: string;
	tz: string;
	hours: Record<Day, string>;
};

export const DEFAULT_CONTACT: ContactAttrs = {
	address: "",
	phone: "",
	email: "",
	wa: "",
	waText: "",
	tz: SITE_TIMEZONE,
	hours: { sat: "", sun: "", mon: "", tue: "", wed: "", thu: "", fri: "" },
};

const PHONE = /^\+?[\d][\d\s().-]{4,30}$/;
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,200}\.[a-z]{2,24}$/i;

export function normalizeHours(value: unknown): string {
	const v = clip(value, 80).replace(/\s+/g, "").toLowerCase();
	if (!v) return "";
	if (!HOURS.test(v)) return "";
	if (v === "closed") return v;
	// Every range must be a real clock time with the end after the start.
	for (const range of v.split(",")) {
		const [from, to] = range.split("-");
		const m = (t: string) => {
			const [h, min] = t.split(":").map(Number);
			return h * 60 + min;
		};
		const [fh, fm] = from.split(":").map(Number);
		const [th, tm] = to.split(":").map(Number);
		if (fh > 23 || th > 23 || fm > 59 || tm > 59 || m(to) <= m(from)) return "";
	}
	return v;
}

export function normalizeContact(
	raw: Partial<Record<string, unknown>>,
): ContactAttrs {
	const phone = clip(raw.phone, 32);
	const email = clip(raw.email, 254);
	const wa = clip(raw.wa, 20).replace(/\D/g, "");
	const tz = clip(raw.tz, 40);
	const hoursRaw = (raw.hours ?? {}) as Partial<Record<Day, unknown>>;
	return {
		address: clip(raw.address, 240),
		phone: PHONE.test(phone) ? phone : "",
		email: EMAIL.test(email) ? email : "",
		wa: wa.length >= 7 && wa.length <= 15 ? wa : "",
		waText: clip(raw.waText, 200),
		tz: TZ.test(tz) ? tz : SITE_TIMEZONE,
		hours: Object.fromEntries(
			DAYS.map((d) => [d, normalizeHours(hoursRaw[d])]),
		) as Record<Day, string>,
	};
}

/** `data-*` of the stored placeholder, in a fixed order; empty values are left out. */
export function contactDataAttrs(a: ContactAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-contact" };
	if (a.address) out["data-address"] = a.address;
	if (a.phone) out["data-phone"] = a.phone;
	if (a.email) out["data-email"] = a.email;
	if (a.wa) out["data-wa"] = a.wa;
	if (a.waText) out["data-wa-text"] = a.waText;
	if (a.tz !== SITE_TIMEZONE) out["data-tz"] = a.tz;
	for (const d of DAYS) if (a.hours[d]) out[`data-h-${d}`] = a.hours[d];
	return out;
}

export function readContactAttrs(
	get: (name: string) => string | null | undefined,
): ContactAttrs {
	return normalizeContact({
		address: get("data-address"),
		phone: get("data-phone"),
		email: get("data-email"),
		wa: get("data-wa"),
		waText: get("data-wa-text"),
		tz: get("data-tz"),
		hours: Object.fromEntries(DAYS.map((d) => [d, get(`data-h-${d}`)])),
	});
}

// ============================================================
// QR attributes
// ============================================================

export const QR_KINDS = ["page", "whatsapp", "url"] as const;
export const QR_SIZES = ["s", "m", "l"] as const;
export type QrAttrs = {
	kind: (typeof QR_KINDS)[number];
	value: string;
	size: (typeof QR_SIZES)[number];
	label: string;
};
export const DEFAULT_QR: QrAttrs = {
	kind: "page",
	value: "",
	size: "m",
	label: "",
};

export function normalizeQr(raw: Partial<Record<string, unknown>>): QrAttrs {
	const kind = (QR_KINDS as readonly string[]).includes(raw.kind as string)
		? (raw.kind as QrAttrs["kind"])
		: "page";
	let value = "";
	if (kind === "whatsapp") {
		const d = clip(raw.value, 20).replace(/\D/g, "");
		value = d.length >= 7 && d.length <= 15 ? d : "";
	} else if (kind === "url") {
		const v = clip(raw.value, 500);
		value = /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : "";
	}
	return {
		kind,
		value,
		size: (QR_SIZES as readonly string[]).includes(raw.size as string)
			? (raw.size as QrAttrs["size"])
			: "m",
		label: clip(raw.label, 80),
	};
}

export function qrDataAttrs(a: QrAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-qr", "data-kind": a.kind };
	if (a.value) out["data-value"] = a.value;
	if (a.size !== "m") out["data-size"] = a.size;
	if (a.label) out["data-label"] = a.label;
	return out;
}

/** What the QR encodes: the page itself, a WhatsApp chat or any https link. */
export function qrTarget(a: QrAttrs, pageUrl: string): string {
	if (a.kind === "whatsapp") return a.value ? `https://wa.me/${a.value}` : "";
	if (a.kind === "url") return a.value;
	return pageUrl;
}

// ============================================================
// Before / after, audio, PDF — placeholders with a media URL
// ============================================================

/** Same rule as schema.ts isSafeImageSrc (this file may not import the schema). */
export function safeMediaUrl(value: unknown): string {
	if (typeof value !== "string") return "";
	const src = value.trim();
	if (!src || src.length > 2000) return "";
	// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what is being rejected.
	if (/[\u0000-\u0020\u007f"'<>]/.test(src) || /\s/.test(src)) return "";
	if (src.startsWith("//")) return "";
	if (src.startsWith("/")) return src;
	return /^https?:\/\//i.test(src) ? src : "";
}

export type BeforeAfterAttrs = {
	before: string;
	after: string;
	altBefore: string;
	altAfter: string;
	/** Where the divider starts, % from the start edge. */
	pos: number;
};
export const DEFAULT_BEFORE_AFTER: BeforeAfterAttrs = {
	before: "",
	after: "",
	altBefore: "",
	altAfter: "",
	pos: 50,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
	const n = typeof v === "number" ? v : Number.parseFloat(String(v));
	return Number.isFinite(n)
		? Math.min(max, Math.max(min, Math.round(n)))
		: fallback;
};

export function normalizeBeforeAfter(
	raw: Partial<Record<string, unknown>>,
): BeforeAfterAttrs {
	return {
		before: safeMediaUrl(raw.before),
		after: safeMediaUrl(raw.after),
		altBefore: clip(raw.altBefore, 300),
		altAfter: clip(raw.altAfter, 300),
		pos: clampInt(raw.pos, 10, 90, 50),
	};
}

export function beforeAfterDataAttrs(
	a: BeforeAfterAttrs,
): Record<string, string> {
	const out: Record<string, string> = { class: "rc-ba" };
	if (a.before) out["data-before"] = a.before;
	if (a.after) out["data-after"] = a.after;
	if (a.altBefore) out["data-alt-b"] = a.altBefore;
	if (a.altAfter) out["data-alt-a"] = a.altAfter;
	if (a.pos !== 50) out["data-pos"] = String(a.pos);
	return out;
}

export type AudioAttrs = { src: string; title: string };
export const DEFAULT_AUDIO: AudioAttrs = { src: "", title: "" };
export function normalizeAudio(
	raw: Partial<Record<string, unknown>>,
): AudioAttrs {
	return { src: safeMediaUrl(raw.src), title: clip(raw.title, 120) };
}
export function audioDataAttrs(a: AudioAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-audio" };
	if (a.src) out["data-src"] = a.src;
	if (a.title) out["data-title"] = a.title;
	return out;
}

export type PdfAttrs = { src: string; title: string; vh: number };
export const DEFAULT_PDF: PdfAttrs = { src: "", title: "", vh: 70 };
export function normalizePdf(raw: Partial<Record<string, unknown>>): PdfAttrs {
	return {
		src: safeMediaUrl(raw.src),
		title: clip(raw.title, 120),
		vh: clampInt(raw.vh, 30, 100, 70),
	};
}
export function pdfDataAttrs(a: PdfAttrs): Record<string, string> {
	const out: Record<string, string> = { class: "rc-pdf" };
	if (a.src) out["data-src"] = a.src;
	if (a.title) out["data-title"] = a.title;
	if (a.vh !== 70) out["data-vh"] = String(a.vh);
	return out;
}

// ============================================================
// Contact form block — the site's own contact form, placed in the page
// ============================================================

export type ContactFormAttrs = { title: string };
export const DEFAULT_CONTACT_FORM: ContactFormAttrs = { title: "" };
export const normalizeContactForm = (
	raw: Partial<Record<string, unknown>>,
): ContactFormAttrs => ({ title: clip(raw.title, 120) });
export function contactFormDataAttrs(
	a: ContactFormAttrs,
): Record<string, string> {
	const out: Record<string, string> = { class: "rc-cform" };
	if (a.title) out["data-title"] = a.title;
	return out;
}

// ============================================================
// Footnotes (§16.2): an inline reference whose note text is a data value
// ============================================================

export const FOOTNOTE_MAX = 500;
export const normalizeFootnote = (value: unknown): string =>
	clip(value, FOOTNOTE_MAX);

// ============================================================
// Drawing
// ============================================================

export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

/** A QR code as an inline SVG (one path, crisp edges); empty when there is nothing to encode. */
export function qrSvg(text: string, label: string): string {
	if (!text) return "";
	let size = 0;
	let data: boolean[][] = [];
	try {
		const result = encode(text, { ecc: "M", border: 2 });
		size = result.size;
		data = result.data;
	} catch {
		return "";
	}
	let d = "";
	for (let y = 0; y < size; y++) {
		let x = 0;
		while (x < size) {
			if (!data[y]?.[x]) {
				x++;
				continue;
			}
			let run = 1;
			while (x + run < size && data[y]?.[x + run]) run++;
			d += `M${x} ${y}h${run}v1h-${run}z`;
			x += run;
		}
	}
	return `<svg class="rc-qr-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(label)}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const timeCell = (range: string) =>
	range
		.split(",")
		.map((r) => r.replace("-", " – "))
		.join(" · ");

export function contactInnerHtml(a: ContactAttrs, lang: RichLang): string {
	const L = CONTACT_LABELS[lang];
	const rows: string[] = [];
	if (a.address) {
		rows.push(
			`<p class="rc-contact-row"><span class="rc-contact-k">${escapeHtml(L.address)}</span><span>${escapeHtml(a.address)}</span></p>`,
		);
	}
	if (a.phone) {
		const tel = a.phone.replace(/[^\d+]/g, "");
		rows.push(
			`<p class="rc-contact-row"><span class="rc-contact-k">${escapeHtml(L.phone)}</span><a href="tel:${escapeHtml(tel)}" dir="ltr">${escapeHtml(a.phone)}</a></p>`,
		);
	}
	if (a.email) {
		rows.push(
			`<p class="rc-contact-row"><span class="rc-contact-k">${escapeHtml(L.email)}</span><a href="mailto:${escapeHtml(a.email)}" dir="ltr">${escapeHtml(a.email)}</a></p>`,
		);
	}
	if (a.wa) {
		const text = a.waText ? `?text=${encodeURIComponent(a.waText)}` : "";
		rows.push(
			`<p class="rc-contact-row"><a class="rc-btn rc-btn-wa" data-variant="primary" href="https://wa.me/${a.wa}${text}" target="_blank" rel="noopener noreferrer">${escapeHtml(L.whatsapp)}</a></p>`,
		);
	}
	const info = rows.length
		? `<div class="rc-contact-info">${rows.join("")}</div>`
		: "";
	const filled = DAYS.filter((d) => a.hours[d]);
	let hours = "";
	if (filled.length) {
		const body = DAYS.filter((d) => a.hours[d])
			.map(
				(d) =>
					`<tr data-day="${d}"><th scope="row">${escapeHtml(L.days[d])}</th><td dir="ltr">${a.hours[d] === "closed" ? escapeHtml(L.closed) : escapeHtml(timeCell(a.hours[d]))}</td></tr>`,
			)
			.join("");
		hours = `<div class="rc-contact-hours"><p class="rc-contact-open" data-open-label="${escapeHtml(L.openNow)}" data-closed-label="${escapeHtml(L.closedNow)}" aria-live="polite"></p><table><caption>${escapeHtml(L.hours)}</caption><tbody>${body}</tbody></table></div>`;
	}
	return info + hours;
}

// ============================================================
// Open now / closed — in the site's own time zone
// ============================================================

const WEEKDAY_TO_DAY: Record<string, Day> = {
	Sat: "sat",
	Sun: "sun",
	Mon: "mon",
	Tue: "tue",
	Wed: "wed",
	Thu: "thu",
	Fri: "fri",
};

/** Today's key (sat … fri) in the given time zone, or null for an unknown zone. */
export function dayKey(tz: string, now: Date): Day | null {
	try {
		const wd = new Intl.DateTimeFormat("en-US", {
			timeZone: tz,
			weekday: "short",
		}).format(now);
		return WEEKDAY_TO_DAY[wd] ?? null;
	} catch {
		return null;
	}
}

/** `true`/`false`, or null when no hours are set for today. */
export function isOpenNow(
	hours: Record<Day, string>,
	tz: string,
	now: Date,
): boolean | null {
	let parts: Intl.DateTimeFormatPart[];
	try {
		parts = new Intl.DateTimeFormat("en-US", {
			timeZone: tz,
			weekday: "short",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		}).formatToParts(now);
	} catch {
		return null;
	}
	const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
	const day = WEEKDAY_TO_DAY[get("weekday")];
	if (!day) return null;
	const today = hours[day];
	if (!today) return null;
	if (today === "closed") return false;
	const minutes = Number(get("hour")) * 60 + Number(get("minute"));
	return today.split(",").some((range) => {
		const [from, to] = range.split("-").map((t) => {
			const [h, m] = t.split(":").map(Number);
			return h * 60 + m;
		});
		return minutes >= from && minutes < to;
	});
}

// ============================================================
// Expansion
// ============================================================

/** The two DOM members used — satisfied by the browser's DOM and by happy-dom alike. */
type ElementLike = {
	getAttribute(name: string): string | null;
	setAttribute(name: string, value: string): void;
	innerHTML: string;
	outerHTML: string;
	querySelector(selector: string): ElementLike | null;
	querySelectorAll(selector: string): Iterable<ElementLike>;
	insertAdjacentHTML(position: "beforeend" | "afterbegin", html: string): void;
};
type RootLike = { querySelectorAll(selector: string): Iterable<ElementLike> };

export type ExpandContext = {
	lang: RichLang;
	/** The page's own URL (what a "this page" QR encodes). */
	pageUrl: string;
	/** Snippet id → the text for this language (reusable texts, §16.2). */
	snippets?: Record<string, string>;
};

/**
 * Fills every QR / contact placeholder under `root` from its data-* values.
 * Safe to run again: it rebuilds from the attributes each time.
 */
/**
 * Footnotes: every `sup.rc-fn` becomes a numbered link to its note; the notes
 * are listed at the end of the section they are in, each with a link back.
 * Numbers restart in every section.
 */
function expandFootnotes(root: RootLike, lang: RichLang): void {
	const L = CONTACT_LABELS[lang];
	let s = 0;
	for (const section of root.querySelectorAll("section.rc-sec")) {
		const refs = [...section.querySelectorAll("sup.rc-fn")];
		if (!refs.length) continue;
		s++;
		const items: string[] = [];
		refs.forEach((ref, i) => {
			const n = i + 1;
			const text = normalizeFootnote(ref.getAttribute("data-fn"));
			ref.outerHTML = `<sup class="rc-fn-ref" id="fnref-${s}-${n}"><a href="#fn-${s}-${n}" aria-label="${escapeHtml(L.note)} ${n}">${n}</a></sup>`;
			items.push(
				`<li id="fn-${s}-${n}"><span>${escapeHtml(text)}</span> <a class="rc-fn-back" href="#fnref-${s}-${n}" aria-label="${escapeHtml(L.back)}">\u21A9</a></li>`,
			);
		});
		const body = section.querySelector(".rc-sec-body");
		if (body) {
			body.insertAdjacentHTML(
				"beforeend",
				`<ol class="rc-footnotes" aria-label="${escapeHtml(L.notes)}">${items.join("")}</ol>`,
			);
		}
	}
}

/**
 * Section background video (spec §16.3): a muted looping `<video>` laid behind
 * the content. It has no `src` yet — `initBgVideo` (interactive.ts) sets it only
 * when motion and data are welcome, so the section's own background image stays
 * the poster for "reduce motion" and data saver, and for anyone without script.
 */
function expandBackgroundVideos(root: RootLike): void {
	for (const section of root.querySelectorAll(
		'section.rc-sec[data-bg="image"][data-bg-video]',
	)) {
		if (section.querySelector("video.rc-bgv")) continue;
		const src = safeMediaUrl(section.getAttribute("data-bg-video"));
		if (!src || !/\.(?:mp4|webm|ogv|m4v)(?:\?[\w=&%.,-]*)?$/i.test(src))
			continue;
		section.insertAdjacentHTML(
			"afterbegin",
			`<video class="rc-bgv" data-src="${escapeHtml(src)}" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" disablepictureinpicture></video>`,
		);
	}
}

/** A link the renderer will print as-is (belt and braces: the sanitizers have already checked it). */
const printableHref = (v: string) =>
	/^(?:https?:|mailto:|tel:)/i.test(v) ||
	(/^[/#]/.test(v) && !v.startsWith("//"));

/**
 * Image hotspots (spec §16.3): each point is a button over the picture that opens a small popup.
 * The layer has no size here — `initHotspots` (interactive.ts) lays it exactly over the picture —
 * and without script the points simply do not appear. Safe to run twice.
 */
function expandHotspots(root: RootLike, lang: RichLang): void {
	const L = CONTACT_LABELS[lang];
	for (const el of root.querySelectorAll("span.rc-img[data-hs]")) {
		if (el.querySelector(".rc-hs-layer")) continue;
		const list = normalizeHotspots(el.getAttribute("data-hs"), printableHref);
		if (!list.length) continue;
		const items = list
			.map((h) => {
				const pos = `--hx: ${h.x}%; --hy: ${h.y}%;`;
				const label = escapeHtml(h.title || h.text);
				const link = h.href
					? `<a class="rc-hs-link" href="${escapeHtml(h.href)}"${/^https?:/i.test(h.href) ? ' target="_blank" rel="noopener noreferrer"' : ""}>${L.hsMore}</a>`
					: "";
				return (
					`<button type="button" class="rc-hs" style="${pos}" aria-expanded="false" aria-label="${label}"><span class="rc-hs-dot" aria-hidden="true"></span></button>` +
					`<span class="rc-hs-pop" role="dialog" aria-label="${label}" data-side="${h.x > 55 ? "l" : "r"}" data-v="${h.y > 55 ? "u" : "d"}" style="${pos}" hidden>` +
					`${h.title ? `<strong class="rc-hs-title">${escapeHtml(h.title)}</strong>` : ""}` +
					`${h.text ? `<span class="rc-hs-text">${escapeHtml(h.text)}</span>` : ""}${link}` +
					`<button type="button" class="rc-hs-close" aria-label="${L.hsClose}">×</button></span>`
				);
			})
			.join("");
		el.insertAdjacentHTML(
			"beforeend",
			`<span class="rc-hs-layer">${items}</span>`,
		);
	}
}

export function expandExtras(root: RootLike, ctx: ExpandContext): void {
	expandBackgroundVideos(root);
	expandHotspots(root, ctx.lang);
	for (const el of root.querySelectorAll("span.rc-snip")) {
		const id = (el.getAttribute("data-id") ?? "").trim();
		el.innerHTML = escapeHtml(clip(ctx.snippets?.[id] ?? "", 300));
	}
	for (const el of root.querySelectorAll("div.rc-qr")) {
		const a = normalizeQr({
			kind: el.getAttribute("data-kind"),
			value: el.getAttribute("data-value"),
			size: el.getAttribute("data-size"),
			label: el.getAttribute("data-label"),
		});
		const L = CONTACT_LABELS[ctx.lang];
		const svg = qrSvg(qrTarget(a, ctx.pageUrl), L.qr);
		el.innerHTML = svg
			? `${svg}${a.label ? `<p class="rc-qr-label">${escapeHtml(a.label)}</p>` : ""}`
			: "";
	}
	for (const el of root.querySelectorAll("div.rc-contact")) {
		el.innerHTML = contactInnerHtml(
			readContactAttrs((n) => el.getAttribute(n)),
			ctx.lang,
		);
	}
	const L = CONTACT_LABELS[ctx.lang];
	for (const el of root.querySelectorAll("div.rc-ba")) {
		const a = normalizeBeforeAfter({
			before: el.getAttribute("data-before"),
			after: el.getAttribute("data-after"),
			altBefore: el.getAttribute("data-alt-b"),
			altAfter: el.getAttribute("data-alt-a"),
			pos: el.getAttribute("data-pos"),
		});
		if (!a.before || !a.after) {
			el.innerHTML = "";
			continue;
		}
		const img = (src: string, alt: string, cls: string) =>
			`<img class="${cls}" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">`;
		el.setAttribute("style", `--pos: ${a.pos}%;`);
		el.innerHTML =
			img(a.after, a.altAfter, "rc-ba-img") +
			img(a.before, a.altBefore, "rc-ba-img rc-ba-top") +
			`<span class="rc-ba-tag rc-ba-tag-b" aria-hidden="true">${escapeHtml(L.before)}</span>` +
			`<span class="rc-ba-tag rc-ba-tag-a" aria-hidden="true">${escapeHtml(L.after)}</span>` +
			`<input class="rc-ba-range" type="range" min="0" max="100" value="${a.pos}" aria-label="${escapeHtml(L.compare)}">`;
	}
	for (const el of root.querySelectorAll("div.rc-audio")) {
		const a = normalizeAudio({
			src: el.getAttribute("data-src"),
			title: el.getAttribute("data-title"),
		});
		el.innerHTML = a.src
			? `${a.title ? `<p class="rc-audio-title">${escapeHtml(a.title)}</p>` : ""}<audio controls preload="none" src="${escapeHtml(a.src)}"></audio>`
			: "";
	}
	for (const el of root.querySelectorAll("div.rc-cform")) {
		const a = normalizeContactForm({ title: el.getAttribute("data-title") });
		// The form itself is a small script (RichContactForm) mounted into the slot; this
		// is what shows without it: the title and a link to the contact page.
		el.innerHTML =
			`${a.title ? `<p class="rc-cform-title">${escapeHtml(a.title)}</p>` : ""}` +
			`<div class="rc-cform-slot"><a href="/${ctx.lang}/contact">${escapeHtml(L.contactUs)}</a></div>`;
	}
	for (const el of root.querySelectorAll("div.rc-pdf")) {
		const a = normalizePdf({
			src: el.getAttribute("data-src"),
			title: el.getAttribute("data-title"),
			vh: el.getAttribute("data-vh"),
		});
		if (!a.src) {
			el.innerHTML = "";
			continue;
		}
		el.setAttribute("style", `--pdf-h: ${a.vh}vh;`);
		el.innerHTML =
			`<iframe class="rc-pdf-frame" src="${escapeHtml(a.src)}#view=FitH" title="${escapeHtml(a.title || L.download)}" loading="lazy" referrerpolicy="no-referrer"></iframe>` +
			`<p class="rc-pdf-actions"><a class="rc-btn" data-variant="primary" href="${escapeHtml(a.src)}" download target="_blank" rel="noopener noreferrer">${escapeHtml(a.title || L.download)}</a></p>`;
	}
	expandFootnotes(root, ctx.lang);
}
