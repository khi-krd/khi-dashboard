/**
 * Image hotspots (spec §16.3): points on a picture that open a small popup with a title, a text
 * and a link — a team photo where each person shows their name, say.
 *
 * Stored as ONE attribute on the picture (`data-hs`), so the image stays an atom:
 *
 *   x,y,title,text,href;x,y,title,text,href …
 *
 * x / y are percentages of the picture (one decimal); the three texts are percent-encoded UTF-8
 * (everything except A–Z a–z 0–9 . _ - is %XX, so "," and ";" can never appear inside one). The
 * Java sanitizer (RichPageHotspots) does exactly the same work, byte for byte — keep them in step.
 *
 * No imports on purpose: the website renderer, the schema and the dashboard all use this file.
 */

export type Hotspot = {
	x: number;
	y: number;
	title: string;
	text: string;
	href: string;
};

export const HOTSPOT_MAX = 12;
export const HOTSPOT_TITLE_MAX = 50;
export const HOTSPOT_TEXT_MAX = 200;
export const HOTSPOT_HREF_MAX = 300;

/** One line of plain text: control characters become spaces, runs of spaces collapse, ends trimmed. */
function clean(value: string, max: number): string {
	return (
		value
			// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what is replaced.
			.replace(/[\u0000-\u001f\u007f]/g, " ")
			.replace(/ {2,}/g, " ")
			.replace(/^ +/, "")
			.slice(0, max)
			.replace(/ +$/, "")
	);
}

const SAFE = /[A-Za-z0-9._-]/;

function encode(value: string): string {
	let out = "";
	for (const byte of new TextEncoder().encode(value)) {
		const ch = String.fromCharCode(byte);
		out +=
			byte < 128 && SAFE.test(ch)
				? ch
				: `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
	}
	return out;
}

/** Strict: anything that is not the safe set or %XX, or not valid UTF-8, is refused (null). */
function decode(value: string): string | null {
	if (!/^(?:[A-Za-z0-9._-]|%[0-9A-Fa-f]{2})*$/.test(value)) return null;
	try {
		return decodeURIComponent(value);
	} catch {
		return null;
	}
}

const COORD = /^\d{1,3}(?:\.\d{1,2})?$/;
const round1 = (n: number) =>
	Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;

/** Make one hotspot well-formed, or null when it is empty (a point needs a title or a text). */
function tidy(
	raw: Partial<Record<keyof Hotspot, unknown>>,
	isSafeHref: (value: string) => boolean,
): Hotspot | null {
	const x = Number(raw.x);
	const y = Number(raw.y);
	if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
	const title = clean(
		typeof raw.title === "string" ? raw.title : "",
		HOTSPOT_TITLE_MAX,
	);
	const text = clean(
		typeof raw.text === "string" ? raw.text : "",
		HOTSPOT_TEXT_MAX,
	);
	if (!title && !text) return null;
	const link =
		typeof raw.href === "string" ? raw.href.replace(/^ +| +$/g, "") : "";
	const href =
		link && link.length <= HOTSPOT_HREF_MAX && isSafeHref(link) ? link : "";
	return { x: round1(x), y: round1(y), title, text, href };
}

/** Read hotspots from the stored attribute (a string) or from a list the editor built. */
export function normalizeHotspots(
	raw: unknown,
	isSafeHref: (value: string) => boolean,
): Hotspot[] {
	const out: Hotspot[] = [];
	if (Array.isArray(raw)) {
		for (const item of raw) {
			if (out.length >= HOTSPOT_MAX) break;
			if (!item || typeof item !== "object") continue;
			const h = tidy(
				item as Partial<Record<keyof Hotspot, unknown>>,
				isSafeHref,
			);
			if (h) out.push(h);
		}
		return out;
	}
	if (typeof raw !== "string" || !raw) return out;
	for (const part of raw.split(";")) {
		if (out.length >= HOTSPOT_MAX) break;
		const f = part.split(",");
		if (f.length !== 5 || !COORD.test(f[0]) || !COORD.test(f[1])) continue;
		const title = decode(f[2]);
		const text = decode(f[3]);
		const href = decode(f[4]);
		if (title === null || text === null || href === null) continue;
		const h = tidy({ x: f[0], y: f[1], title, text, href }, isSafeHref);
		if (h) out.push(h);
	}
	return out;
}

export function encodeHotspots(list: readonly Hotspot[]): string {
	return list
		.map((h) =>
			[
				String(h.x),
				String(h.y),
				encode(h.title),
				encode(h.text),
				encode(h.href),
			].join(","),
		)
		.join(";");
}

/** The canonical stored form of whatever was given ("" when there is no valid hotspot). */
export function hotspotAttr(
	raw: unknown,
	isSafeHref: (value: string) => boolean,
): string {
	return encodeHotspots(normalizeHotspots(raw, isSafeHref));
}
