/**
 * KHI rich page — small behaviours for the interactive blocks (spec §16.3–16.5):
 * tabs, flip cards, marquee, progress bars. Plain DOM code shared by the public
 * page (a tiny client island) and the dashboard preview, so what the admin
 * previews is what visitors get.
 *
 * Every block is fully readable without this (tabs stack, flip cards show
 * their front, the marquee wraps, bars are filled): this only enhances it, and
 * the cleanup it returns undoes every change so React can re-render the page.
 */

import { dayKey, isOpenNow, readContactAttrs } from "./extras-render";

let serial = 0;

function reducedMotion(root: ParentNode): boolean {
	const win = (root as Node).ownerDocument?.defaultView ?? window;
	return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isInteractive(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		!!target.closest("a[href], button, input, select, textarea, summary")
	);
}

// ---------- Tabs ----------

function initTabs(root: ParentNode, undo: Array<() => void>) {
	for (const tabs of root.querySelectorAll<HTMLElement>(
		".rc-tabs:not([data-js])",
	)) {
		const items = [...tabs.querySelectorAll<HTMLElement>(":scope > .rc-tab")];
		if (!items.length) continue;
		const doc = tabs.ownerDocument;
		const id = `rct${++serial}`;
		const list = doc.createElement("div");
		list.className = "rc-tablist";
		list.setAttribute("role", "tablist");
		const buttons: HTMLButtonElement[] = [];
		const stored: Array<() => void> = [];

		const select = (index: number, focus = false) => {
			items.forEach((tab, i) => {
				const on = i === index;
				if (on) tab.setAttribute("data-active", "");
				else tab.removeAttribute("data-active");
				buttons[i].setAttribute("aria-selected", String(on));
				buttons[i].tabIndex = on ? 0 : -1;
			});
			if (focus) buttons[index].focus();
		};

		items.forEach((tab, i) => {
			const title = tab.querySelector<HTMLElement>(":scope > .rc-tab-title");
			const body = tab.querySelector<HTMLElement>(":scope > .rc-tab-body");
			const btn = doc.createElement("button");
			btn.type = "button";
			btn.className = "rc-tabbtn";
			btn.id = `${id}-t${i}`;
			btn.setAttribute("role", "tab");
			btn.setAttribute("aria-controls", `${id}-p${i}`);
			btn.textContent = title?.textContent?.trim() || String(i + 1);
			btn.addEventListener("click", () => select(i));
			buttons.push(btn);
			list.appendChild(btn);

			if (body) {
				body.id = `${id}-p${i}`;
				body.setAttribute("role", "tabpanel");
				body.setAttribute("aria-labelledby", btn.id);
				stored.push(() => {
					body.removeAttribute("id");
					body.removeAttribute("role");
					body.removeAttribute("aria-labelledby");
				});
			}
			// On a phone the same title is an accordion toggle.
			if (title) {
				title.setAttribute("role", "button");
				title.tabIndex = 0;
				title.setAttribute("aria-expanded", "false");
				const toggle = () => {
					const open = !tab.hasAttribute("data-open");
					if (open) tab.setAttribute("data-open", "");
					else tab.removeAttribute("data-open");
					title.setAttribute("aria-expanded", String(open));
				};
				const onKey = (e: KeyboardEvent) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						toggle();
					}
				};
				title.addEventListener("click", toggle);
				title.addEventListener("keydown", onKey);
				stored.push(() => {
					title.removeEventListener("click", toggle);
					title.removeEventListener("keydown", onKey);
					title.removeAttribute("role");
					title.removeAttribute("tabindex");
					title.removeAttribute("aria-expanded");
					tab.removeAttribute("data-open");
				});
			}
			stored.push(() => tab.removeAttribute("data-active"));
		});

		list.addEventListener("keydown", (e) => {
			const current = buttons.indexOf(doc.activeElement as HTMLButtonElement);
			if (current < 0) return;
			const rtl =
				tabs.ownerDocument.defaultView?.getComputedStyle(tabs).direction ===
				"rtl";
			const next = rtl ? "ArrowLeft" : "ArrowRight";
			const prev = rtl ? "ArrowRight" : "ArrowLeft";
			let to = -1;
			if (e.key === next) to = (current + 1) % buttons.length;
			else if (e.key === prev)
				to = (current - 1 + buttons.length) % buttons.length;
			else if (e.key === "Home") to = 0;
			else if (e.key === "End") to = buttons.length - 1;
			if (to < 0) return;
			e.preventDefault();
			select(to, true);
		});

		tabs.insertBefore(list, tabs.firstChild);
		tabs.setAttribute("data-js", "");
		select(0);
		items[0].setAttribute("data-open", "");
		items[0]
			.querySelector(":scope > .rc-tab-title")
			?.setAttribute("aria-expanded", "true");
		undo.push(() => {
			for (const f of stored) f();
			list.remove();
			tabs.removeAttribute("data-js");
		});
	}
}

// ---------- Flip cards ----------

function initFlips(root: ParentNode, undo: Array<() => void>) {
	for (const card of root.querySelectorAll<HTMLElement>(
		".rc-flip:not([data-js])",
	)) {
		card.setAttribute("data-js", "");
		card.tabIndex = 0;
		card.setAttribute("role", "button");
		card.setAttribute("aria-pressed", "false");
		const set = (on: boolean) => {
			if (on) card.setAttribute("data-flipped", "true");
			else card.removeAttribute("data-flipped");
			card.setAttribute("aria-pressed", String(on));
		};
		const onClick = (e: Event) => {
			if (isInteractive(e.target)) return;
			set(!card.hasAttribute("data-flipped"));
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.target !== card) return;
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				set(!card.hasAttribute("data-flipped"));
			} else if (e.key === "Escape") set(false);
		};
		card.addEventListener("click", onClick);
		card.addEventListener("keydown", onKey);
		undo.push(() => {
			card.removeEventListener("click", onClick);
			card.removeEventListener("keydown", onKey);
			card.removeAttribute("data-js");
			card.removeAttribute("data-flipped");
			card.removeAttribute("tabindex");
			card.removeAttribute("role");
			card.removeAttribute("aria-pressed");
		});
	}
}

// ---------- Marquee ----------

function initMarquees(root: ParentNode, undo: Array<() => void>) {
	if (reducedMotion(root)) return; // stays a wrapped, static row (CSS)
	for (const marquee of root.querySelectorAll<HTMLElement>(
		".rc-marquee:not([data-js])",
	)) {
		const items = [...marquee.children];
		if (!items.length) continue;
		const doc = marquee.ownerDocument;
		const track = doc.createElement("div");
		track.className = "rc-marquee-track";
		for (const item of items) track.appendChild(item);
		// A second copy makes the loop seamless; it is hidden from assistive tech.
		const copy = track.cloneNode(true) as HTMLElement;
		copy.setAttribute("aria-hidden", "true");
		marquee.append(track, copy);
		marquee.setAttribute("data-js", "");
		undo.push(() => {
			for (const item of [...track.children]) marquee.insertBefore(item, track);
			track.remove();
			copy.remove();
			marquee.removeAttribute("data-js");
		});
	}
}

// ---------- Progress bars ----------

function initBars(root: ParentNode, undo: Array<() => void>) {
	if (reducedMotion(root)) return; // shown filled
	const win = (root as Node).ownerDocument?.defaultView ?? window;
	if (typeof win.IntersectionObserver !== "function") return;
	for (const bars of root.querySelectorAll<HTMLElement>(
		".rc-bars:not([data-js])",
	)) {
		const bs = [...bars.querySelectorAll<HTMLElement>(":scope > .rc-bar")];
		const io = new win.IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					entry.target.classList.add("rc-in");
					io.unobserve(entry.target);
				}
			},
			{ threshold: 0.4 },
		);
		bars.setAttribute("data-js", "");
		for (const b of bs) io.observe(b);
		undo.push(() => {
			io.disconnect();
			for (const b of bs) b.classList.remove("rc-in");
			bars.removeAttribute("data-js");
		});
	}
}

// ---------- Contact: "Open now / Closed" in the site's own time zone ----------

function initContacts(root: ParentNode, undo: Array<() => void>) {
	for (const box of root.querySelectorAll<HTMLElement>(".rc-contact")) {
		const label = box.querySelector<HTMLElement>(".rc-contact-open");
		if (!label) continue;
		const a = readContactAttrs((n) => box.getAttribute(n));
		const update = () => {
			const now = new Date();
			const open = isOpenNow(a.hours, a.tz, now);
			if (open === null) {
				label.textContent = "";
				label.removeAttribute("data-state");
			} else {
				label.textContent =
					(open ? label.dataset.openLabel : label.dataset.closedLabel) ?? "";
				label.setAttribute("data-state", open ? "open" : "closed");
			}
			const today = dayKey(a.tz, now);
			for (const row of box.querySelectorAll<HTMLElement>("tr[data-day]")) {
				if (row.dataset.day === today) row.setAttribute("data-today", "");
				else row.removeAttribute("data-today");
			}
		};
		update();
		const timer = setInterval(update, 60_000);
		undo.push(() => {
			clearInterval(timer);
			label.textContent = "";
			label.removeAttribute("data-state");
			for (const row of box.querySelectorAll("tr[data-today]")) {
				row.removeAttribute("data-today");
			}
		});
	}
}

// ---------- Table of contents: mark the heading being read ----------

function initToc(root: ParentNode, undo: Array<() => void>) {
	const win = (root as Node).ownerDocument?.defaultView ?? window;
	if (typeof win.IntersectionObserver !== "function") return;
	for (const nav of root.querySelectorAll<HTMLElement>(
		'.rc-toc[data-sticky="true"]',
	)) {
		const links = [...nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
		const byId = new Map<string, HTMLAnchorElement>();
		const targets: HTMLElement[] = [];
		for (const a of links) {
			const id = decodeURIComponent(a.getAttribute("href")?.slice(1) ?? "");
			const target = id ? nav.ownerDocument.getElementById(id) : null;
			if (target) {
				byId.set(id, a);
				targets.push(target);
			}
		}
		if (!targets.length) continue;
		const mark = (id: string) => {
			for (const [key, a] of byId) {
				if (key === id) a.setAttribute("aria-current", "true");
				else a.removeAttribute("aria-current");
			}
		};
		// The last heading that has passed the top quarter of the window is "current".
		const io = new win.IntersectionObserver(
			() => {
				let current = targets[0].id;
				for (const t of targets) {
					if (t.getBoundingClientRect().top <= win.innerHeight * 0.25)
						current = t.id;
				}
				mark(current);
			},
			{ rootMargin: "0px 0px -70% 0px", threshold: [0, 1] },
		);
		for (const t of targets) io.observe(t);
		undo.push(() => {
			io.disconnect();
			for (const a of byId.values()) a.removeAttribute("aria-current");
		});
	}
}

// ---------- Before / after: the divider follows the range input ----------

function initBeforeAfter(root: ParentNode, undo: Array<() => void>) {
	for (const box of root.querySelectorAll<HTMLElement>(".rc-ba")) {
		const range = box.querySelector<HTMLInputElement>(".rc-ba-range");
		if (!range) continue;
		const move = () => box.style.setProperty("--pos", `${range.value}%`);
		range.addEventListener("input", move);
		move();
		undo.push(() => range.removeEventListener("input", move));
	}
}

// ---------- Read more ----------

/** `data-open="true"` blocks start open (the website also does this at render time). */
function initReadMore(root: ParentNode, undo: Array<() => void>) {
	for (const d of root.querySelectorAll<HTMLDetailsElement>(
		'details.rc-more[data-open="true"]:not([open])',
	)) {
		d.open = true;
		undo.push(() => {
			d.open = false;
		});
	}
}

/** Enhance every interactive block under `root`; call the result to undo it all. */
/**
 * Section background videos (spec §16.3): load and play only while the section
 * is on screen, and only when motion and data are welcome. With "reduce motion"
 * or data saver on the video never loads — the section's image is the poster.
 */
function initBgVideo(root: ParentNode, undo: Array<() => void>) {
	const videos = [
		...root.querySelectorAll<HTMLVideoElement>("video.rc-bgv[data-src]"),
	];
	if (!videos.length) return;
	const connection = (
		navigator as Navigator & {
			connection?: { saveData?: boolean; effectiveType?: string };
		}
	).connection;
	const saver =
		!!connection &&
		(connection.saveData === true ||
			/(?:^|-)2g$/.test(connection.effectiveType ?? ""));
	if (
		reducedMotion(root) ||
		saver ||
		typeof IntersectionObserver === "undefined"
	)
		return;
	const io = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const video = entry.target as HTMLVideoElement;
				if (entry.isIntersecting) {
					if (!video.getAttribute("src")) video.src = video.dataset.src ?? "";
					video.muted = true;
					void video.play().catch(() => {
						// Autoplay refused: the poster (the section's image) stays.
					});
				} else {
					video.pause();
				}
			}
		},
		{ rootMargin: "120px" },
	);
	for (const video of videos) io.observe(video);
	undo.push(() => {
		io.disconnect();
		for (const video of videos) video.pause();
	});
}

// ---------- Image hotspots (spec §16.3) ----------

/**
 * Points on a picture open a small popup (title, text, link). One open at a time; a tap, Enter or
 * Space opens, Esc / the × / a click elsewhere closes and hands focus back to the point. Each layer
 * is laid exactly over its picture (and follows it when the page is resized).
 */
function initHotspots(root: ParentNode, undo: Array<() => void>) {
	const layers = Array.from(root.querySelectorAll<HTMLElement>(".rc-hs-layer"));
	if (!layers.length) return;
	// Document-wide, so a click anywhere else on the page (outside this block) closes a popup too.
	const host: EventTarget = (root as Node).ownerDocument ?? document;
	const close = (button: Element) => {
		button.setAttribute("aria-expanded", "false");
		const pop = button.nextElementSibling;
		if (pop instanceof HTMLElement && pop.classList.contains("rc-hs-pop"))
			pop.hidden = true;
	};
	const closeAll = (except?: Element | null) => {
		for (const b of Array.from(
			root.querySelectorAll(".rc-hs[aria-expanded='true']"),
		)) {
			if (b !== except) close(b);
		}
	};
	const onClick = (e: Event) => {
		const t = e.target instanceof Element ? e.target : null;
		const point = t?.closest<HTMLElement>(".rc-hs");
		if (point) {
			e.preventDefault();
			e.stopPropagation();
			const wasOpen = point.getAttribute("aria-expanded") === "true";
			closeAll();
			const pop = point.nextElementSibling;
			if (!wasOpen && pop instanceof HTMLElement) {
				point.setAttribute("aria-expanded", "true");
				pop.hidden = false;
			}
			return;
		}
		const x = t?.closest(".rc-hs-close");
		if (x) {
			const button = x.closest(".rc-hs-pop")?.previousElementSibling;
			if (button instanceof HTMLElement) {
				close(button);
				button.focus();
			}
			return;
		}
		if (!t?.closest(".rc-hs-pop")) closeAll();
	};
	const onKey = (e: Event) => {
		if ((e as KeyboardEvent).key !== "Escape") return;
		const open = root.querySelector<HTMLElement>(
			".rc-hs[aria-expanded='true']",
		);
		if (!open) return;
		close(open);
		open.focus();
	};
	host.addEventListener("click", onClick);
	host.addEventListener("keydown", onKey);

	// Lay the layer exactly over the picture it belongs to.
	const place = (layer: HTMLElement) => {
		const img = layer.parentElement?.querySelector("img");
		if (!img || !img.offsetWidth) return;
		layer.style.left = `${img.offsetLeft}px`;
		layer.style.top = `${img.offsetTop}px`;
		layer.style.width = `${img.offsetWidth}px`;
		layer.style.height = `${img.offsetHeight}px`;
		layer.dataset.ready = "true";
	};
	const observers: ResizeObserver[] = [];
	for (const layer of layers) {
		const img = layer.parentElement?.querySelector("img");
		place(layer);
		if (!img) continue;
		img.addEventListener("load", () => place(layer));
		if (typeof ResizeObserver !== "undefined") {
			const ro = new ResizeObserver(() => place(layer));
			ro.observe(img);
			observers.push(ro);
		}
	}
	undo.push(() => {
		host.removeEventListener("click", onClick);
		host.removeEventListener("keydown", onKey);
		for (const ro of observers) ro.disconnect();
	});
}

export function initRichInteractive(root: ParentNode): () => void {
	const undo: Array<() => void> = [];
	// One block failing must never switch the others off.
	for (const init of [
		initReadMore,
		initTabs,
		initFlips,
		initMarquees,
		initBars,
		initContacts,
		initBeforeAfter,
		initToc,
		initBgVideo,
		initHotspots,
	]) {
		try {
			init(root, undo);
		} catch (error) {
			console.error("[rich-page] interactive block failed", init.name, error);
		}
	}
	return () => {
		for (const f of undo.reverse()) {
			try {
				f();
			} catch {
				// The DOM may already be gone (React replaced it): nothing left to undo.
			}
		}
	};
}
