"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"

import { NS } from "@/components/about/about-strings"
import { normalizeColumnsAttrs, RANGES } from "@/lib/rich-page/schema"

const S = NS.richPage.layout
/** Ratios a divider snaps to (share of the two columns it separates, %). */
const SNAPS = [25, 100 / 3, 50, 200 / 3, 75]
const SNAP_WITHIN = 2

type Divider = {
  /** Position of the columns node, and the divider between columns i and i+1. */
  pos: number
  i: number
  left: number
  top: number
  height: number
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Drag handles in the gaps between layout columns. Shown only while the
 * columns sit side by side (not when the tablet layout wraps four into two
 * rows, nor on phones, where they stack). Dragging previews by setting the
 * grid tracks on the element; release commits the widths in ONE transaction.
 */
export function ColumnsOverlay({ editor }: { editor: Editor }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [dividers, setDividers] = useState<Divider[]>([])
  const [label, setLabel] = useState<{ left: number; top: number; text: string } | null>(null)
  const dragging = useRef(false)
  const view = editor.view

  const measure = useCallback(() => {
    const root = rootRef.current
    if (!root || dragging.current) return
    const frame = root.getBoundingClientRect()
    const out: Divider[] = []
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "columns") return node.type.name === "doc" || node.type.name === "pageSection"
      const dom = view.nodeDOM(pos)
      if (!(dom instanceof HTMLElement) || dom.offsetParent === null) return false
      const cols = Array.from(dom.children).filter((c) => c.classList.contains("rc-col")) as HTMLElement[]
      const rects = cols.map((c) => c.getBoundingClientRect())
      const oneRow = rects.length > 1 && rects.every((r) => Math.abs(r.top - rects[0].top) < 2)
      if (!oneRow) return false
      const box = dom.getBoundingClientRect()
      for (let i = 0; i < rects.length - 1; i++) {
        const a = rects[i]
        const b = rects[i + 1]
        const gapStart = Math.min(a.right, b.right)
        const gapEnd = Math.max(a.left, b.left)
        out.push({
          pos,
          i,
          left: (gapStart + gapEnd) / 2 - frame.left,
          top: box.top - frame.top,
          height: box.height,
        })
      }
      return false
    })
    setDividers(out)
  }, [editor, view])

  useEffect(() => {
    const update = () => measure()
    update()
    editor.on("transaction", update)
    window.addEventListener("resize", update)
    const dom = view.dom
    dom.addEventListener("load", update, true)
    const ro = new ResizeObserver(update)
    ro.observe(dom)
    return () => {
      editor.off("transaction", update)
      window.removeEventListener("resize", update)
      dom.removeEventListener("load", update, true)
      ro.disconnect()
    }
  }, [editor, view, measure])

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const pos = Number(e.currentTarget.dataset.pos)
    const i = Number(e.currentTarget.dataset.i)
    const node = view.state.doc.nodeAt(pos)
    const dom = view.nodeDOM(pos)
    if (!node || node.type.name !== "columns" || !(dom instanceof HTMLElement)) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = true

    const widths = [...normalizeColumnsAttrs(node.attrs, node.childCount).widths]
    const cols = Array.from(dom.children).filter((c) => c.classList.contains("rc-col")) as HTMLElement[]
    const a = cols[i].getBoundingClientRect()
    const b = cols[i + 1].getBoundingClientRect()
    const rtl = a.left > b.left
    // From the far edge of column i to the far edge of column i+1.
    const outer = rtl ? a.right : a.left
    const span = Math.abs((rtl ? b.left : b.right) - outer)
    const gap = span - a.width - b.width
    const pair = widths[i] + widths[i + 1]
    const min = RANGES.columnWidth.min
    let next = widths
    const frame = rootRef.current?.getBoundingClientRect()

    const move = (ev: PointerEvent) => {
      const fromOuter = Math.abs(ev.clientX - outer) - gap / 2
      let share = (Math.min(Math.max(fromOuter, 0), span - gap) / (span - gap)) * 100
      if (!ev.shiftKey) {
        const snap = SNAPS.find((s) => Math.abs(s - share) <= SNAP_WITHIN)
        if (snap != null) share = snap
      }
      const first = Math.min(pair - min, Math.max(min, round1((pair * share) / 100)))
      next = [...widths]
      next[i] = first
      next[i + 1] = round1(pair - first)
      dom.style.setProperty("--cols", next.map((w) => `${w}fr`).join(" "))
      if (frame) {
        setLabel({
          left: ev.clientX - frame.left,
          top: ev.clientY - frame.top,
          text: next.map((w) => `${Math.round(w)}%`).join(" · "),
        })
      }
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      dragging.current = false
      setLabel(null)
      dom.style.removeProperty("--cols")
      const current = view.state.doc.nodeAt(pos)
      if (current?.type.name !== "columns" || next === widths) {
        measure()
        return
      }
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, widths: next }))
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  return (
    <div ref={rootRef} className="rc-overlay rc-cols-overlay" aria-hidden={dividers.length === 0}>
      {dividers.map((d) => (
        <button
          key={`${d.pos}-${d.i}`}
          type="button"
          className="rc-col-divider"
          title={S.resize}
          aria-label={S.resize}
          data-pos={d.pos}
          data-i={d.i}
          style={{ left: d.left, top: d.top, height: d.height }}
          onPointerDown={onPointerDown}
        />
      ))}
      {label ? (
        <span className="rc-size-label" style={{ left: label.left, top: label.top - 28, translate: "-50% 0" }}>
          {label.text}
        </span>
      ) : null}
    </div>
  )
}
