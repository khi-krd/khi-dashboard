"use client"

import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react"
import DOMPurify from "dompurify"

import { useSiteSettingsQuery } from "@/hooks/useSiteSettings"
import { snippetValues, textStylesCss, type TextStyles } from "@/lib/rich-page/formats"
import { expandExtras } from "@/lib/rich-page/extras-render"
import { initRichInteractive } from "@/lib/rich-page/interactive"
import { siteOrigin } from "@/lib/site-origin"
import { wrapRichPageSections } from "@/lib/rich-page/text"
import { rcVazirmatn } from "@/lib/fonts"
import { cn } from "@/lib/utils"

export type Device = "desktop" | "tablet" | "mobile"
export type RichLang = "ckb" | "ku"

/**
 * Device widths of the preview frame. The shared stylesheet's breakpoints are
 * CONTAINER queries on .rc-viewport (mobile < 640, tablet < 1024), so the frame
 * width alone decides the layout — exactly like a visitor's window width.
 * Desktop fills the whole stage (never narrower than 1024px), like a page
 * that uses the full window: the public page is edge to edge too.
 */
export const DEVICE_WIDTH: Record<Device, string> = {
  desktop: "max(1024px, 100%)",
  tablet: "768px",
  mobile: "390px",
}

export const LANG_DIR: Record<RichLang, "rtl" | "ltr"> = { ckb: "rtl", ku: "ltr" }

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

function scale(value: string | null | undefined): number | null {
  const n = Number(value?.trim() || Number.NaN)
  return Number.isFinite(n) ? Math.min(200, Math.max(50, Math.round(n))) / 100 : null
}

function fontFormat(url: string): string {
  const ext = url.split(/[?#]/)[0]?.split(".").pop()?.toLowerCase() ?? ""
  return ({ woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" } as Record<string, string>)[ext] ?? ""
}

/**
 * The website's theme for the canvas: the same font files, the site-settings
 * colour and type scales, mapped onto the shared stylesheet's --rc-* tokens.
 * Mirrors khi-webiste src/app/globals.css (.rc-viewport block) + site-font.ts.
 */
function useRichPageThemeCss(): string {
  const { data: settings } = useSiteSettingsQuery()
  return useMemo(() => {
    const parts: string[] = []
    const ckbFont = settings?.ckbFontUrl?.trim()
    const kmrFont = settings?.kmrFontUrl?.trim()
    const face = (family: string, url: string) => {
      const format = fontFormat(url)
      return `@font-face{font-family:"${family}";src:url("/api/site-font?src=${encodeURIComponent(url)}")${format ? ` format("${format}")` : ""};font-weight:400;font-style:normal;font-display:swap}`
    }
    if (ckbFont) parts.push(face("KHI Site CKB", ckbFont))
    if (kmrFont) parts.push(face("KHI Site KMR", kmrFont))

    const vazir = "var(--font-rc-vazirmatn), sans-serif"
    const ckb = ckbFont ? `"KHI Site CKB", ${vazir}` : vazir
    const kuBody = kmrFont ? `"KHI Site KMR", "RC Archivo", ${vazir}` : `"RC Archivo", ${vazir}`
    const kuHeading = kmrFont
      ? `"KHI Site KMR", "RC Archivo", ${vazir}`
      : `"RC Clash Display", "RC Archivo", ${vazir}`
    parts.push(
      `.rc-dash .rc-doc:lang(ckb){--rc-font-body:${ckb};--rc-font-heading:${ckb}}`,
      `.rc-dash .rc-doc:lang(ku){--rc-font-body:${kuBody};--rc-font-heading:${kuHeading}}`,
    )

    const title = scale(settings?.titleFontScale) ?? 1
    const body = scale(settings?.bodyFontScale) ?? 1
    const caption = scale(settings?.captionFontScale) ?? 1
    const bg = settings?.bodyColor?.trim()
    parts.push(
      `.rc-dash{${bg && HEX.test(bg) ? `--rc-bg:${bg};` : ""}--rc-text-body:calc(1.0625rem * ${body});--rc-text-h2:calc(1.75rem * ${title});--rc-text-h3:calc(1.375rem * ${title});--rc-text-card-title:calc(1.125rem * ${title});--rc-text-small:calc(0.875rem * ${caption})}`,
    )
    return parts.join("\n")
  }, [settings])
}

/**
 * A device-width frame holding `.rc-viewport > .rc-shell` — the same wrapper
 * the public About page renders around the document.
 */
export function DeviceFrame({
  device,
  frameRef,
  className,
  children,
  overlay,
  textStyles,
  grid,
}: {
  device: Device
  frameRef?: RefObject<HTMLDivElement | null>
  className?: string
  children: ReactNode
  /** Absolutely positioned editor chrome (image handles) over the page. */
  overlay?: ReactNode
  /** The page's text styles (spec §4.5) — same CSS the website emits. */
  textStyles?: TextStyles | null
  /** Show the drag grid in free sections (editor only). */
  grid?: boolean
}) {
  const css = useRichPageThemeCss()
  const stylesCss = useMemo(() => (textStyles ? textStylesCss(textStyles) : ""), [textStyles])
  return (
    <div
      className={cn("rc-device mx-auto", className)}
      style={{ width: DEVICE_WIDTH[device] }}
      data-device={device}
      data-grid={grid === false ? "off" : "on"}
    >
      <style>{css}</style>
      {stylesCss ? <style>{stylesCss}</style> : null}
      <div ref={frameRef} className={cn("rc-viewport rc-dash", rcVazirmatn.variable)}>
        <div className="rc-shell">{children}</div>
        {overlay}
      </div>
    </div>
  )
}

const ANIM_QUERY = "[data-anim]:not([data-anim='none'])"

/**
 * Plays each `[data-anim]` element's entrance animation once when it scrolls
 * into view — the same observer khi-webiste mounts on the public page
 * (rich-animations.tsx). Arms `.rc-anim-ready` on the viewport, marks
 * on-screen elements `.rc-in` synchronously (no flash), observes the rest.
 * `replay` bumps re-arm every animation; reduced motion does nothing.
 */
function useRichPageAnimations(
  rootRef: RefObject<HTMLDivElement | null>,
  clean: string,
  device: Device,
  replay: number,
) {
  useEffect(() => {
    const viewport = rootRef.current?.querySelector<HTMLElement>(".rc-viewport")
    if (!viewport) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    viewport.classList.add("rc-anim-ready")
    const els = [...viewport.querySelectorAll<HTMLElement>(ANIM_QUERY)]
    for (const el of els) el.classList.remove("rc-in")
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add("rc-in")
          io.unobserve(entry.target)
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    )
    const vh = window.innerHeight
    for (const el of els) {
      const rect = el.getBoundingClientRect()
      if (rect.top < vh * 0.92 && rect.bottom > 0) el.classList.add("rc-in")
      else io.observe(el)
    }
    return () => {
      io.disconnect()
      for (const el of els) el.classList.remove("rc-in")
      viewport.classList.remove("rc-anim-ready")
    }
  }, [rootRef, clean, device, replay])
}

/**
 * The page's HTML as the website draws it: sanitized again, and the contact, QR,
 * before/after, audio and PDF placeholders drawn (browser only).
 */
export function previewMarkup(html: string, lang: RichLang, snippets: Record<string, string>): string {
  if (typeof window === "undefined") return ""
  const sanitized = DOMPurify.sanitize(wrapRichPageSections(html), {
    ADD_TAGS: ["iframe"],
    ADD_ATTR: ["allow", "allowfullscreen", "loading", "referrerpolicy", "target", "decoding"],
  })
  if (!/rc-(?:qr|contact|ba|audio|pdf|fn|snip|cform)\b|data-bg-video|data-hs/.test(sanitized)) return sanitized
  const doc = new DOMParser().parseFromString(`<body>${sanitized}</body>`, "text/html")
  expandExtras(doc.body, { lang, pageUrl: `${siteOrigin()}/${lang}/about`, snippets })
  return doc.body.innerHTML
}

/**
 * Builds the page off screen at `width` px — the same frame, stylesheet and fonts
 * as the preview — hands it to `measure`, and removes it again.
 */
export function measureOffscreen<T>(markup: string, lang: RichLang, width: number, measure: (doc: HTMLElement) => T): T {
  const host = document.createElement("div")
  host.className = "rc-device"
  host.setAttribute("aria-hidden", "true")
  host.style.cssText = `position:fixed;top:0;left:-200000px;width:${width}px;visibility:hidden;pointer-events:none;contain:layout paint`
  const viewport = document.createElement("div")
  viewport.className = cn("rc-viewport rc-dash", rcVazirmatn.variable)
  const shell = document.createElement("div")
  shell.className = "rc-shell"
  const doc = document.createElement("article")
  doc.className = "rc-doc"
  doc.lang = lang
  doc.dir = LANG_DIR[lang]
  doc.innerHTML = markup
  shell.append(doc)
  viewport.append(shell)
  host.append(viewport)
  document.body.append(host)
  try {
    return measure(doc)
  } finally {
    host.remove()
  }
}

/** Read-only page: exactly the HTML the website serves, in the same frame. */
export function RichPagePreview({
  html,
  lang,
  device,
  className,
  replay = 0,
  textStyles,
}: {
  html: string
  lang: RichLang
  device: Device
  className?: string
  textStyles?: TextStyles | null
  /** Bump to replay every entrance animation (the "Play animations" button). */
  replay?: number
}) {
  const clean = useMemo(
    () => previewMarkup(html, lang, snippetValues(textStyles?.snippets, lang)),
    [html, lang, textStyles?.snippets],
  )
  // React re-applies innerHTML whenever it gets a NEW `{ __html }` object, even with
  // identical text — which would wipe every DOM enhancement below (animations, tabs…)
  // each time the designer re-renders. A stable object keeps the nodes alive.
  const inner = useMemo(() => ({ __html: clean }), [clean])
  const rootRef = useRef<HTMLDivElement>(null)
  useRichPageAnimations(rootRef, clean, device, replay)
  // Tabs, flip cards, marquee, bars, read-more: the same script the website runs.
  useEffect(() => {
    const viewport = rootRef.current?.querySelector<HTMLElement>(".rc-viewport")
    return viewport ? initRichInteractive(viewport) : undefined
  }, [clean, device])
  return (
    <div ref={rootRef} className="contents">
      <DeviceFrame device={device} className={className} textStyles={textStyles}>
        <article
          className="rc-doc"
          lang={lang}
          dir={LANG_DIR[lang]}
          // Stored HTML is allow-list sanitized by the backend; DOMPurify again here.
          dangerouslySetInnerHTML={inner}
        />
      </DeviceFrame>
    </div>
  )
}
