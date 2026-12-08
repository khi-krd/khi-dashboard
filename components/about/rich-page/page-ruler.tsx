"use client"

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection } from "@tiptap/pm/state"

import { NS } from "@/components/about/about-strings"
import { DEVICE_WIDTH, LANG_DIR, type Device, type RichLang } from "@/components/about/rich-page/frame"
import {
  normalizeSectionAttrs,
  SECTION_MARGIN,
  type SectionAttrs,
} from "@/lib/rich-page/schema"
import { cn } from "@/lib/utils"

const R = NS.richPage.ruler

type Active = { pos: number; attrs: SectionAttrs }

/** The section holding the caret (or the selected section node). */
export function activeSection(editor: Editor): Active | null {
  const { selection } = editor.state
  if (selection instanceof NodeSelection && selection.node.type.name === "pageSection") {
    return { pos: selection.from, attrs: normalizeSectionAttrs(selection.node.attrs) }
  }
  const { $from } = selection
  for (let d = $from.depth; d >= 0; d--) {
    const node = $from.node(d)
    if (node.type.name === "pageSection") {
      return { pos: $from.before(d), attrs: normalizeSectionAttrs(node.attrs) }
    }
  }
  return null
}

type Geo = { pageWidth: number; leftPct: number; rightPct: number }

/**
 * The section's real text area, measured from the DOM, as the margin left and
 * right of it in % of the page width — so the ruler is right for every width
 * mode (reading, wide, full and custom), not only the custom one.
 */
function measure(editor: Editor, pos: number): Geo | null {
  const section = editor.view.nodeDOM(pos)
  if (!(section instanceof HTMLElement)) return null
  const body = section.querySelector<HTMLElement>(":scope > .rc-sec-body")
  const frame = section.closest<HTMLElement>(".rc-viewport")
  if (!body || !frame) return null
  const cs = getComputedStyle(body)
  const br = body.getBoundingClientRect()
  const fr = frame.getBoundingClientRect()
  if (fr.width <= 0) return null
  const left = br.left + (Number.parseFloat(cs.paddingLeft) || 0) - fr.left
  const right = br.right - (Number.parseFloat(cs.paddingRight) || 0) - fr.left
  return {
    // Real page pixels: the designer's zoom scales what the rectangles report.
    pageWidth: fr.width / (Number(frame.closest<HTMLElement>("[data-zoom]")?.dataset.zoom) || 1),
    leftPct: Math.max(0, (left / fr.width) * 100),
    rightPct: Math.max(0, ((fr.width - right) / fr.width) * 100),
  }
}

const snap = (v: number) => Math.round(v * 2) / 2
const clampMargin = (v: number) => Math.min(SECTION_MARGIN.max, Math.max(SECTION_MARGIN.min, snap(v)))

function setSection(editor: Editor, pos: number, patch: Partial<SectionAttrs>) {
  const node = editor.state.doc.nodeAt(pos)
  if (!node || node.type.name !== "pageSection") return
  const next = normalizeSectionAttrs({ ...node.attrs, ...patch })
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, next as unknown as Record<string, unknown>))
}

type Side = "left" | "right"

export function PageRuler({
  editor,
  lang,
  device,
  onNotify,
}: {
  editor: Editor
  lang: RichLang
  device: Device
  onNotify?: (message: string) => void
}) {
  const rtl = LANG_DIR[lang] === "rtl"
  const barRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<Active | null>(null)
  const [geo, setGeo] = useState<Geo | null>(null)
  // The other side's margin while one marker is dragged (measured once, at pointer-down).
  const drag = useRef<{ side: Side; other: number } | null>(null)

  const refresh = useCallback(() => {
    const a = activeSection(editor)
    setActive(a)
    setGeo(a && a.attrs.kind === "text" ? measure(editor, a.pos) : null)
  }, [editor])

  useEffect(() => {
    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(refresh)
    }
    schedule()
    editor.on("transaction", schedule)
    window.addEventListener("resize", schedule)
    const ro = new ResizeObserver(schedule)
    const viewport = editor.view.dom.closest(".rc-viewport")
    if (viewport) ro.observe(viewport)
    return () => {
      cancelAnimationFrame(frame)
      editor.off("transaction", schedule)
      window.removeEventListener("resize", schedule)
      ro.disconnect()
    }
  }, [editor, refresh, device, lang])

  const canDrag = device === "desktop" && !!active && !!geo

  /** Marker positions (physical) → logical start / end margins, written to the section. */
  const write = (left: number, right: number) => {
    if (!active) return
    const l = clampMargin(left)
    const r = clampMargin(right)
    setSection(editor, active.pos, {
      width: "custom",
      marginStart: rtl ? r : l,
      marginEnd: rtl ? l : r,
    })
  }

  const onDown = (side: Side) => (e: PointerEvent<HTMLElement>) => {
    if (!canDrag || !geo) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { side, other: side === "left" ? geo.rightPct : geo.leftPct }
    e.currentTarget.focus()
  }
  const onMove = (side: Side) => (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    const bar = barRef.current
    if (!d || d.side !== side || !bar) return
    const r = bar.getBoundingClientRect()
    const pct = side === "left" ? ((e.clientX - r.left) / r.width) * 100 : ((r.right - e.clientX) / r.width) * 100
    const mine = Math.min(pct, SECTION_MARGIN.max)
    // Never let the two margins cross: keep at least 10% of the page for text.
    const capped = Math.min(mine, 90 - d.other)
    if (side === "left") write(capped, d.other)
    else write(d.other, capped)
  }
  const onUp = (e: PointerEvent<HTMLElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const onKey = (side: Side) => (e: KeyboardEvent<HTMLElement>) => {
    if (!canDrag || !geo) return
    const step = e.shiftKey ? 5 : 1
    // Arrow keys move the marker the way it looks: toward the page centre = bigger margin.
    const dir = side === "left" ? (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0) : e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const mine = side === "left" ? geo.leftPct : geo.rightPct
    const other = side === "left" ? geo.rightPct : geo.leftPct
    const next = Math.min(Math.max(0, mine + dir * step), 90 - other)
    if (side === "left") write(next, other)
    else write(other, next)
  }

  const preset = (width: SectionAttrs["width"], margin?: number) => {
    if (!active) return
    setSection(editor, active.pos, width === "custom" && margin !== undefined ? { width, marginStart: margin, marginEnd: margin } : { width })
    editor.view.focus()
  }

  const applyAll = () => {
    if (!active) return
    const { width, marginStart, marginEnd } = active.attrs
    let tr = editor.state.tr
    let changed = 0
    editor.state.doc.forEach((node, offset) => {
      if (node.type.name !== "pageSection" || node.attrs.kind !== "text") return
      const next = normalizeSectionAttrs({ ...node.attrs, width, marginStart, marginEnd })
      tr = tr.setNodeMarkup(offset, undefined, next as unknown as Record<string, unknown>)
      changed++
    })
    if (changed) {
      editor.view.dispatch(tr)
      onNotify?.(R.applyAllDone)
    }
  }

  const ticks = Array.from({ length: 21 }, (_, i) => i * 5)
  const left = geo?.leftPct ?? 0
  const right = geo?.rightPct ?? 0
  const startValue = rtl ? right : left
  const endValue = rtl ? left : right
  const width = active?.attrs.width

  return (
    <div className="bg-muted/90 sticky top-0 z-20 px-0 pt-2 pb-2 backdrop-blur" data-rc-ruler>
      <div className="mx-auto flex flex-wrap items-center gap-1.5 pb-1.5 text-xs" style={{ width: DEVICE_WIDTH[device] }}>
        <span className="text-muted-foreground me-1 font-medium">{R.label}</span>
        {(
          [
            ["reading", R.presetReading, () => preset("reading")],
            ["wide", R.presetWide, () => preset("wide")],
            ["full", R.presetFull, () => preset("full")],
          ] as const
        ).map(([id, label, run]) => (
          <button
            key={id}
            type="button"
            disabled={!active || active.attrs.kind !== "text"}
            aria-pressed={width === id}
            onClick={run}
            className={cn(
              "rounded-md border px-2 py-0.5 transition-colors disabled:opacity-40",
              width === id ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-accent",
            )}
          >
            {label}
          </button>
        ))}
        <span className="bg-border mx-1 h-4 w-px" aria-hidden />
        {(
          [
            [R.presetNarrow, 5],
            [R.presetNormal, 12],
            [R.presetWideMargin, 20],
          ] as const
        ).map(([label, margin]) => (
          <button
            key={margin}
            type="button"
            disabled={!active || active.attrs.kind !== "text"}
            onClick={() => preset("custom", margin)}
            className={cn(
              "rounded-md border px-2 py-0.5 transition-colors disabled:opacity-40",
              width === "custom" && active?.attrs.marginStart === margin && active?.attrs.marginEnd === margin
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background hover:bg-accent",
            )}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          disabled={!active || active.attrs.kind !== "text"}
          onClick={applyAll}
          className="bg-background hover:bg-accent ms-auto rounded-md border px-2 py-0.5 disabled:opacity-40"
        >
          {R.applyAll}
        </button>
        {geo ? (
          <span className="text-muted-foreground tabular-nums" dir="ltr">
            {Math.round(geo.pageWidth)}px · {startValue.toFixed(1)}% | {endValue.toFixed(1)}%
          </span>
        ) : null}
      </div>

      <div
        ref={barRef}
        dir="ltr"
        className="bg-background relative mx-auto h-7 select-none overflow-visible rounded-sm border"
        style={{ width: DEVICE_WIDTH[device] }}
        role="group"
        aria-label={R.label}
        title={geo ? (canDrag ? R.pick : NS.richPage.designer.desktop) : R.none}
      >
        {ticks.map((t) => (
          <span
            key={t}
            className={cn("bg-muted-foreground/50 absolute bottom-0 w-px", t % 25 === 0 ? "h-3" : t % 10 === 0 ? "h-2" : "h-1")}
            style={{ left: `${t}%` }}
          />
        ))}
        {geo ? (
          <>
            <div
              className="bg-primary/15 absolute inset-y-0"
              style={{ left: `${left}%`, right: `${right}%` }}
              aria-hidden
            />
            {(["left", "right"] as const).map((side) => {
              const pct = side === "left" ? left : right
              const logical = side === "left" ? (rtl ? R.end : R.start) : rtl ? R.start : R.end
              return (
                <div
                  key={side}
                  role="slider"
                  tabIndex={canDrag ? 0 : -1}
                  aria-label={logical}
                  aria-valuemin={SECTION_MARGIN.min}
                  aria-valuemax={SECTION_MARGIN.max}
                  aria-valuenow={Math.round(pct * 10) / 10}
                  aria-disabled={!canDrag}
                  onPointerDown={onDown(side)}
                  onPointerMove={onMove(side)}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onKeyDown={onKey(side)}
                  className={cn(
                    "absolute -top-0.5 bottom-0 flex w-3 -translate-x-1/2 touch-none items-end justify-center outline-none",
                    canDrag ? "cursor-ew-resize" : "cursor-not-allowed opacity-50",
                    "focus-visible:ring-ring rounded-sm focus-visible:ring-2",
                  )}
                  style={side === "left" ? { left: `${left}%` } : { left: `${100 - right}%` }}
                >
                  <span className="border-primary bg-primary block h-0 w-0 border-x-[5px] border-t-[8px] border-x-transparent" />
                </div>
              )
            })}
          </>
        ) : null}
      </div>
    </div>
  )
}
