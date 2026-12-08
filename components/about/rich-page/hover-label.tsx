"use client"

import { useEffect, useRef, useState } from "react"

import { NS } from "@/components/about/about-strings"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const K = NS.richPage.blocks.kinds

/** CSS selector → the block's name (spec §16.10 "hover labels showing each block's name"). */
const NAMES: Array<[string, string]> = [
  [".rc-tabs", K.tabs],
  [".rc-more", K.readMore],
  [".rc-steps", K.steps],
  [".rc-bars", K.bars],
  [".rc-flips", K.flips],
  [".rc-marquee", K.marquee],
  [".rc-bento", K.bento],
  [".rc-contact", K.contact],
  [".rc-cform", K.contactForm],
  [".rc-qr", K.qr],
  [".rc-ba", K.beforeAfter],
  [".rc-audio", K.audio],
  [".rc-pdf", K.pdf],
  [".rc-faq", K.faq],
  [".rc-stats", K.stats],
  [".rc-tl", K.timeline],
  [".rc-gallery", K.gallery],
  [".rc-logos", K.logos],
  [".rc-map", K.map],
  [".rc-social", K.social],
  [".rc-toc", K.toc],
  [".rc-quote", K.quote],
  [".rc-cards", NS.richPage.toolbar.cards],
  [".rc-tbox", NS.richPage.tbox.label],
  ["figure.rc-table", NS.richPage.tables.insert],
  [".rc-img", NS.richPage.toolbar.image],
]
const SELECTOR = NAMES.map(([s]) => s).join(",")

/**
 * A small label with the name of the block under the pointer, shown after a short
 * pause. Editor only: nothing is written into the page. Touch has no hover, so it
 * stays out of the way there.
 */
export function HoverLabel({ root }: { root: HTMLElement }) {
  const [label, setLabel] = useState<{ text: string; x: number; y: number } | null>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const hide = () => {
      if (timer.current) window.clearTimeout(timer.current)
      setLabel(null)
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return
      if (timer.current) window.clearTimeout(timer.current)
      const el = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR)
      if (!el || !root.contains(el)) {
        setLabel(null)
        return
      }
      timer.current = window.setTimeout(() => {
        const text = NAMES.find(([s]) => el.matches(s))?.[1]
        if (!text) return
        const r = el.getBoundingClientRect()
        setLabel({ text, x: Math.max(8, Math.min(r.left, window.innerWidth - 160)), y: Math.max(8, r.top - 22) })
      }, 450)
    }
    root.addEventListener("pointermove", onMove)
    root.addEventListener("pointerleave", hide)
    root.addEventListener("pointerdown", hide)
    window.addEventListener("scroll", hide, true)
    return () => {
      root.removeEventListener("pointermove", onMove)
      root.removeEventListener("pointerleave", hide)
      root.removeEventListener("pointerdown", hide)
      window.removeEventListener("scroll", hide, true)
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [root])

  if (!label) return null
  return (
    <div
      role="presentation"
      dir={UI_DIR}
      className="bg-foreground text-background pointer-events-none fixed z-[60] rounded px-1.5 py-0.5 text-[10px] font-semibold shadow"
      style={{ left: label.x, top: label.y }}
    >
      {label.text}
    </div>
  )
}
