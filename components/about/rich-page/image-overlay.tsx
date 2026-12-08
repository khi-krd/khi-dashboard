"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection } from "@tiptap/pm/state"

import { NS } from "@/components/about/about-strings"
import { beginFloatDrag, floatImage } from "@/components/about/rich-page/float"
import {
  acceptsImage,
  moveImage,
  selectedImage,
} from "@/components/about/rich-page/editor-extensions"
import {
  FREE_LAYOUTS,
  normalizeImageAttrs,
  RANGES,
  WRAP_LAYOUTS,
} from "@/lib/rich-page/schema"

const S = NS.richPage.image
const SNAP_PX = 6
const QUICK_SIZES = [25, 50, 75, 100]

type Box = { left: number; top: number; width: number; height: number }
type Guide = { axis: "x" | "y"; at: number }
type Caret = { left: number; top: number; width: number; height: number }

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Word-style handles over the selected image: an outline, four corner resize
 * handles (aspect ratio kept, width stored in % of the content), a move
 * surface and alignment guides. Behind-text images can't be clicked through
 * the text, so each gets a small anchor chip that selects and drags it.
 *
 * Everything here is an overlay above the document — it never changes the
 * document's layout, so the canvas stays identical to the website. All moves
 * are committed as ONE transaction on release (one undo step).
 */
export function ImageOverlay({ editor }: { editor: Editor }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{
    sel: { pos: number; box: Box; free: boolean } | null
    chips: { pos: number; box: Box }[]
  }>({ sel: null, chips: [] })
  const [guides, setGuides] = useState<Guide[]>([])
  const [caret, setCaret] = useState<Caret | null>(null)
  const [sizeLabel, setSizeLabel] = useState<string | null>(null)
  const dragging = useRef(false)
  const view = editor.view

  /** Read the selected image's and every behind-image's box from the DOM. */
  const measure = useCallback(
    (force = false) => {
      const root = rootRef.current
      if (!root || (dragging.current && !force)) return
      const frameRect = root.getBoundingClientRect()
      const toBox = (r: DOMRect): Box => ({
        left: r.left - frameRect.left,
        top: r.top - frameRect.top,
        width: r.width,
        height: r.height,
      })
      const s = selectedImage(editor.state)
      const img = s ? (view.nodeDOM(s.pos) as HTMLElement | null)?.querySelector("img") : null
      const chips: { pos: number; box: Box }[] = []
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "pageImage" && node.attrs.layout === "behind") {
          const chipImg = (view.nodeDOM(pos) as HTMLElement | null)?.querySelector("img")
          if (chipImg) chips.push({ pos, box: toBox(chipImg.getBoundingClientRect()) })
        }
        return true
      })
      setLayout({
        sel:
          s && img
            ? { pos: s.pos, box: toBox(img.getBoundingClientRect()), free: FREE_LAYOUTS.includes(s.node.attrs.layout) }
            : null,
        chips,
      })
    },
    [editor, view],
  )

  useEffect(() => {
    const update = () => measure()
    update()
    editor.on("transaction", update)
    window.addEventListener("resize", update)
    const dom = view.dom
    // Images finishing loading change heights; capture because load doesn't bubble.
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

  const frameRect = () => rootRef.current?.getBoundingClientRect() ?? new DOMRect()
  const rerender = () => measure(true)
  const sel = layout.sel ? selectedImage(editor.state) : null
  const box = layout.sel?.box ?? null
  const free = layout.sel?.free ?? false
  const chips = layout.chips

  const select = (pos: number) => {
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)))
    view.focus()
  }

  /** Containing block the width / x / y percentages are measured against. */
  const anchorOf = (dom: HTMLElement) =>
    (FREE_LAYOUTS.includes(dom.getAttribute("data-layout") as never)
      ? (dom.offsetParent as HTMLElement | null)
      : dom.closest<HTMLElement>("p, h2, h3")) ?? (view.dom as HTMLElement)

  // ── Resize ────────────────────────────────────────────────────────────────
  const startResize = (e: React.PointerEvent<HTMLElement>) => {
    const corner = e.currentTarget.dataset.corner ?? "se"
    const sel = selectedImage(view.state)
    const selDom = sel ? (view.nodeDOM(sel.pos) as HTMLElement | null) : null
    const selImg = selDom?.querySelector("img")
    if (!sel || !selDom || !selImg) return
    const attrs = normalizeImageAttrs(sel.node.attrs)
    e.preventDefault()
    e.stopPropagation()
    const anchor = anchorOf(selDom)
    const base = anchor.clientWidth || 1
    const start = selImg.getBoundingClientRect()
    const startX = e.clientX
    const east = corner.includes("e")
    let width = attrs.width
    let x = attrs.x
    dragging.current = true
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      let px = clamp(start.width + (east ? dx : -dx), 24, base)
      let pct = (px / base) * 100
      // Snap to the quick sizes.
      const near = QUICK_SIZES.find((q) => Math.abs(q - pct) < 1.5)
      if (near) {
        pct = near
        px = (near / 100) * base
      }
      width = clamp(round1(pct), RANGES.width.min, RANGES.width.max)
      selDom.style.setProperty("--w", `${width}%`)
      if (FREE_LAYOUTS.includes(attrs.layout) && !east) {
        // Growing from a west corner keeps the right edge where it was.
        const anchorRect = anchor.getBoundingClientRect()
        const left = start.right - px - anchorRect.left
        x = clamp(round1((left / anchorRect.width) * 100), RANGES.x.min, RANGES.x.max)
        selDom.style.setProperty("--x", `${x}%`)
      }
      setSizeLabel(`${Math.round(width)}%`)
      rerender()
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      dragging.current = false
      setSizeLabel(null)
      const pos = sel.pos
      const tr = view.state.tr.setNodeMarkup(pos, undefined, { ...sel.node.attrs, width, x })
      view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
  }

  // ── Float anywhere (Word's "fixed position on page") ──────────────────────
  const startFloat = (e: React.PointerEvent<HTMLElement>) => {
    const pos = Number(e.currentTarget.dataset.pos)
    if (e.button > 0 || Number.isNaN(pos)) return
    e.preventDefault()
    e.stopPropagation()
    beginFloatDrag(view, floatImage(view, pos), e)
  }

  // ── Move ──────────────────────────────────────────────────────────────────
  const startMove = (e: React.PointerEvent<HTMLElement>) => {
    const pos = Number(e.currentTarget.dataset.pos)
    const node = view.state.doc.nodeAt(pos)
    const dom = view.nodeDOM(pos) as HTMLElement | null
    const img = dom?.querySelector("img")
    if (!node || !dom || !img || e.button > 0) return
    // Alt + drag on a picture in the text: lift it out and carry it anywhere on the page.
    if (e.altKey && !FREE_LAYOUTS.includes(normalizeImageAttrs(node.attrs).layout)) {
      startFloat(e)
      return
    }
    e.preventDefault()
    e.stopPropagation()
    if (!(view.state.selection instanceof NodeSelection) || view.state.selection.from !== pos) {
      select(pos)
    }
    const a = normalizeImageAttrs(node.attrs)
    const isFree = FREE_LAYOUTS.includes(a.layout)
    const startX = e.clientX
    const startY = e.clientY
    const start = img.getBoundingClientRect()
    const anchor = anchorOf(dom)
    const anchorRect = anchor.getBoundingClientRect()
    const docRect = view.dom.getBoundingClientRect()
    let moved = false
    let target: number | null = null
    let left = start.left
    let top = start.top
    dragging.current = true
    // While dragging, hit-testing must see the text under the picture.
    const prevPointer = dom.style.pointerEvents
    dom.style.pointerEvents = "none"
    if (!isFree) dom.style.opacity = "0.45"

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return
      moved = true
      if (isFree) {
        left = start.left + dx
        top = start.top + dy
        const found: Guide[] = []
        const fr = frameRect()
        // Snap the picture's left / centre / right to the content's edges and centre.
        const xs = [docRect.left, docRect.left + docRect.width / 2, docRect.right]
        const edges = [0, start.width / 2, start.width]
        outer: for (const g of xs) {
          for (const off of edges) {
            if (Math.abs(left + off - g) < SNAP_PX) {
              left = g - off
              found.push({ axis: "x", at: g - fr.left })
              break outer
            }
          }
        }
        // …and its top / middle / bottom to the anchor paragraph's.
        const ys = [anchorRect.top, anchorRect.top + anchorRect.height / 2, anchorRect.bottom]
        const vEdges = [0, start.height / 2, start.height]
        outerY: for (const g of ys) {
          for (const off of vEdges) {
            if (Math.abs(top + off - g) < SNAP_PX) {
              top = g - off
              found.push({ axis: "y", at: g - fr.top })
              break outerY
            }
          }
        }
        setGuides(found)
        dom.style.setProperty("--x", `${((left - anchorRect.left) / anchorRect.width) * 100}%`)
        dom.style.setProperty("--y", `${((top - anchorRect.top) / (anchorRect.height || 1)) * 100}%`)
        rerender()
        return
      }
      // In-flow: show where the picture will land.
      const hit = view.posAtCoords({ left: ev.clientX, top: ev.clientY })
      if (!hit) return
      let at = hit.pos
      if (WRAP_LAYOUTS.includes(a.layout) && acceptsImage(view.state, at)) {
        at = view.state.doc.resolve(at).start() // wrap images belong to a paragraph
      }
      if (!acceptsImage(view.state, at)) {
        target = null
        setCaret(null)
        return
      }
      target = at
      const block = view.nodeDOM(view.state.doc.resolve(at).before()) as HTMLElement | null
      const fr = frameRect()
      if (WRAP_LAYOUTS.includes(a.layout) && block) {
        const r = block.getBoundingClientRect()
        setCaret({ left: r.left - fr.left, top: r.top - fr.top - 2, width: r.width, height: 3 })
      } else {
        const c = view.coordsAtPos(at)
        setCaret({ left: c.left - fr.left - 1, top: c.top - fr.top, width: 3, height: Math.max(16, c.bottom - c.top) })
      }
    }

    const up = () => {
      window.removeEventListener("pointermove", move)
      dragging.current = false
      dom.style.pointerEvents = prevPointer
      dom.style.opacity = ""
      setGuides([])
      setCaret(null)
      if (!moved) return
      if (isFree) {
        commitFreeMove(pos, left, top)
      } else if (target != null) {
        moveImage(view, pos, target)
      } else {
        rerender()
      }
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
  }

  /**
   * Behind / in front: re-anchor to the paragraph under the picture's top-left
   * corner (so it moves with that paragraph) and store x / y in % of it.
   */
  const commitFreeMove = (pos: number, left: number, top: number) => {
    const node = view.state.doc.nodeAt(pos)
    if (!node) return
    const hit = view.posAtCoords({ left: left + 2, top: top + 2 })
    let to = pos
    let anchorEl = (view.nodeDOM(pos) as HTMLElement | null)?.offsetParent as HTMLElement | null
    if (hit) {
      const start = view.state.doc.resolve(hit.pos).start()
      if (acceptsImage(view.state, start)) {
        to = start
        anchorEl = view.nodeDOM(start - 1) as HTMLElement | null
      }
    }
    if (!anchorEl) return
    const r = anchorEl.getBoundingClientRect()
    const x = clamp(round1(((left - r.left) / r.width) * 100), RANGES.x.min, RANGES.x.max)
    const y = clamp(round1(((top - r.top) / (r.height || 1)) * 100), RANGES.y.min, RANGES.y.max)
    const $from = view.state.doc.resolve(pos)
    const sameBlock = $from.start() === to
    moveImage(view, pos, sameBlock ? pos : to, { x, y })
  }

  return (
    <div ref={rootRef} className="rc-overlay">
      {chips.map((chip) => (
        <button
          key={chip.pos}
          type="button"
          className="rc-anchor-chip"
          title={S.select}
          aria-label={S.select}
          style={{ left: chip.box.left, top: chip.box.top }}
          data-pos={chip.pos}
          onPointerDown={startMove}
          onClick={() => select(chip.pos)}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1.5a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Zm0 3.6v9.4m-5-4c0 2.6 2.2 4 5 4s5-1.4 5-4M5.5 7.5h5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      ))}

      {sel && box ? (
        <div
          className="rc-sel-box"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        >
          <div
            className="rc-sel-move"
            title={free ? S.moveFree : S.moveFlow}
            data-pos={sel.pos}
            onPointerDown={startMove}
          />
          {!free ? (
            <button
              type="button"
              className="rc-sel-float"
              title={NS.richPage.float.grip}
              aria-label={NS.richPage.float.grip}
              data-pos={sel.pos}
              onPointerDown={startFloat}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 1.5v13M1.5 8h13M8 1.5 6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
          {(["nw", "ne", "sw", "se"] as const).map((corner) => (
            <span
              key={corner}
              role="presentation"
              title={S.resize}
              className={`rc-handle rc-handle-${corner}`}
              data-corner={corner}
              onPointerDown={startResize}
            />
          ))}
          {sizeLabel ? <span className="rc-size-label">{sizeLabel}</span> : null}
        </div>
      ) : null}

      {guides.map((g, i) => (
        <div
          key={i}
          className={`rc-guide rc-guide-${g.axis}`}
          style={g.axis === "x" ? { left: g.at } : { top: g.at }}
        />
      ))}
      {caret ? (
        <div
          className="rc-drop-caret"
          style={{ left: caret.left, top: caret.top, width: caret.width, height: caret.height }}
        />
      ) : null}
    </div>
  )
}
