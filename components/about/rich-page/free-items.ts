/**
 * Free layout editor — a `.rc-free-item` box inside a `data-kind="free"`
 * section: drag to move (x/y), corner-drag to resize (w), handle to rotate
 * (r). Values are stored as the box string "x y w r z" on data-d/t/m for the
 * device currently shown by the frame (`[data-device]` on .rc-device). The
 * rendered DOM always carries the same freeItemAttrs() output — controls are
 * contentEditable=false chrome.
 */
import type { Node as PMNode } from "@tiptap/pm/model"
import { NodeSelection, Plugin, PluginKey, Selection } from "@tiptap/pm/state"
import { Decoration, DecorationSet, type EditorView, type NodeView } from "@tiptap/pm/view"
import { NS } from "@/components/about/about-strings"
import { moveFreeItemToSection, sectionAt } from "@/components/about/rich-page/float"
import { keepScroll } from "@/components/about/rich-page/keep-scroll"
import { keepInside, neededHeight, ratioFor, reanchorBox, type PlacedItem } from "@/lib/rich-page-section-fit"
import { snapEdge, snapRect, type Guide } from "@/components/about/rich-page/snap"
import { gatherTargets, hideGuides, showGuides } from "@/components/about/rich-page/snap-guides"
import {
  freeBoxToString,
  freeItemAttrs,
  normalizeFreeItemAttrs,
  normalizeSectionAttrs,
  parseFreeBox,
  type FreeBox,
  type FreeItemAttrs,
} from "@/lib/rich-page/schema"

const S = NS.richPage

export type FreeDevice = "d" | "t" | "m"

export function currentDevice(el: HTMLElement): FreeDevice {
  const d = el.closest<HTMLElement>("[data-device]")?.dataset.device
  return d === "tablet" ? "t" : d === "mobile" ? "m" : "d"
}

/**
 * The box an item's percentages are measured against — whatever CSS positions it in:
 * a free section's body, or the whole section for an item floating over text.
 */
export function itemHost(el: HTMLElement): HTMLElement | null {
  return (el.offsetParent as HTMLElement | null) ?? el.parentElement
}

/** Box shown for `dev`: the stored box, else desktop's, else the default. */
export function freeItemBox(a: FreeItemAttrs, dev: FreeDevice): FreeBox {
  const raw = dev === "d" ? a.d : dev === "t" ? a.t || a.d : a.m || a.d
  return parseFreeBox(raw) ?? parseFreeBox(a.d) ?? { x: 0, y: 0, w: 50, r: 0, z: 1, h: 0 }
}

export function setFreeItemBox(
  view: EditorView,
  pos: number,
  node: PMNode,
  dev: FreeDevice,
  box: FreeBox,
) {
  const a = normalizeFreeItemAttrs(node.attrs)
  void a
  view.dispatch(
    view.state.tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      [dev]: freeBoxToString(box),
    } satisfies Record<string, unknown>),
  )
}

/** Nudge the current device's box by whole pixels (arrows / Shift+arrows). */
export function nudgeFreeItem(
  view: EditorView,
  pos: number,
  node: PMNode,
  dev: FreeDevice,
  dxPx: number,
  dyPx: number,
) {
  const stage = view.nodeDOM(pos) as HTMLElement | null
  const host = stage ? itemHost(stage) : null
  if (!stage || !host) return
  const rect = host.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return
  const box = freeItemBox(normalizeFreeItemAttrs(node.attrs), dev)
  const rtl = getComputedStyle(host).direction === "rtl"
  // x is inset-inline-start: in RTL it measures from the right edge, so a
  // visual move right shrinks x.
  setFreeItemBox(
    view,
    pos,
    node,
    dev,
    keepInside({
      ...box,
      x: box.x + ((rtl ? -dxPx : dxPx) / rect.width) * 100,
      y: box.y + (dyPx / rect.height) * 100,
    }),
  )
}

/** Align the item inside the section body for the current device. */
export function alignFreeItem(
  view: EditorView,
  pos: number,
  node: PMNode,
  dev: FreeDevice,
  mode: "start" | "center" | "end" | "top" | "middle" | "bottom",
) {
  const stage = view.nodeDOM(pos) as HTMLElement | null
  const host = stage ? itemHost(stage) : null
  if (!stage || !host) return
  const hRect = host.getBoundingClientRect()
  const iRect = stage.getBoundingClientRect()
  if (hRect.width === 0 || hRect.height === 0) return
  const a = normalizeFreeItemAttrs(node.attrs)
  const box = freeItemBox(a, dev)
  const itemW = (iRect.width / hRect.width) * 100
  const itemH = (iRect.height / hRect.height) * 100
  const horizontal = {
    start: 0,
    center: (100 - itemW) / 2,
    end: 100 - itemW,
  }[mode as "start" | "center" | "end"]
  const vertical = {
    top: 0,
    middle: (100 - itemH) / 2,
    bottom: 100 - itemH,
  }[mode as "top" | "middle" | "bottom"]
  const next: FreeBox = { ...box }
  if (mode === "start" || mode === "center" || mode === "end") next.x = horizontal ?? box.x
  if (mode === "top" || mode === "middle" || mode === "bottom") next.y = vertical ?? box.y
  setFreeItemBox(view, pos, node, dev, next)
}

/** Drop the current device's custom box so it inherits the desktop one. */
export function resetFreeItemDevice(
  view: EditorView,
  pos: number,
  node: PMNode,
  dev: FreeDevice,
) {
  const attrs = { ...node.attrs }
  delete attrs[dev]
  view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, attrs))
}

/** True when the current device stores its own box (≠ inherited desktop). */
export function freeItemHasOwnBox(a: FreeItemAttrs, dev: FreeDevice): boolean {
  if (dev === "d") return true
  const raw = dev === "t" ? a.t : a.m
  const own = parseFreeBox(raw)
  const desk = parseFreeBox(a.d) ?? { x: 0, y: 0, w: 50, r: 0, z: 1, h: 0 }
  return !!own && freeBoxToString(own) !== freeBoxToString(desk)
}

// ============================================================
// Auto-fit: a section is always tall enough for the items floating over it.
// The editor measures the lowest item edge and stores the section's
// width ÷ height (free sections: their body; text sections: the whole
// section box, which is what their items measure against). Also flags
// overlapping items with a badge on the section chrome.
// ============================================================

const DEV_HIDE: Record<FreeDevice, string> = {
  d: "desktop",
  t: "tablet",
  m: "mobile",
}
const AR_ATTR = {
  d: "freeAr",
  t: "freeArT",
  m: "freeArM",
} as const
/** Only rewrite the stored ratio when it moved this much. */
const AR_EPSILON = 0.02

interface Placed {
  el: HTMLElement
  box: FreeBox
  pos: number
  node: PMNode
  /** The box is the device's own (not inherited from desktop): it is re-expressed when the host changes height. */
  own: boolean
}

/** A free section's body is never shorter than this (rich-page.css). */
const FREE_BODY_MIN_REM = 10

/**
 * Recompute every section's stored ratio for the device the frame is currently showing, and
 * refresh overlap badges. When a section changes height, its items are re-expressed so they stay
 * at the same pixels (y is a % of the host). Safe to call often — it dispatches only when a stored
 * value actually changes.
 */
export function measureFreeFit(view: EditorView) {
  // Not while an item is being carried or resized: the section would grow under the pointer and
  // the item's start box would no longer mean the same pixels. The drop's own change runs the fit.
  if (document.documentElement.classList.contains("rc-item-dragging")) return
  const dev = currentDevice(view.dom)
  const hideName = DEV_HIDE[dev]
  const tr = view.state.tr
  let changed = false
  const remPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== "pageSection") return true
    const a = normalizeSectionAttrs(node.attrs)
    const free = a.kind === "free"
    const dom = view.nodeDOM(pos) as HTMLElement | null
    if (!dom) return false
    const body = dom.querySelector<HTMLElement>(":scope > .rc-sec-body")
    if (!body) return false
    const host = free ? body : dom

    // Collect the items that are absolutely placed on THIS device.
    const placed: Placed[] = []
    let sawStatic = false
    node.descendants((child, rel) => {
      if (child.type.name !== "freeItem") return true
      const itemPos = pos + 1 + rel
      const el = view.nodeDOM(itemPos)
      if (!(el instanceof HTMLElement)) return false
      const attrs = normalizeFreeItemAttrs(child.attrs)
      if (attrs.hidden.split(/\s+/).includes(hideName)) return false
      if (dev === "m" && !attrs.m) {
        // No phone box → this item stacks statically; the section keeps
        // natural height, so no ratio is stored for mobile.
        sawStatic = true
        return false
      }
      const own = dev === "d" ? attrs.d : dev === "t" ? attrs.t : attrs.m
      const box = freeItemBox(attrs, dev)
      placed.push({ el, box, pos: itemPos, node: child, own: !!parseFreeBox(own) && itemHost(el) === host })
      return false
    })

    // Everything in layout px of the page (the canvas may be zoomed).
    const hostRect = host.getBoundingClientRect()
    const w = host.offsetWidth
    const scale = w > 0 ? hostRect.width / w : 1
    const hostH = host.offsetHeight
    const items: PlacedItem[] = placed.map(({ el }) => {
      const r = el.getBoundingClientRect()
      return { top: (r.top - hostRect.top) / scale, height: r.height / scale }
    })
    let needH = w > 0 && !sawStatic ? neededHeight(items) : 0
    // A text section is as tall as its text anyway: only a lower item needs a stored height.
    let natural = 0
    if (!free && placed.length && !sawStatic) {
      const kept = dom.style.getPropertyValue("aspect-ratio")
      dom.style.setProperty("aspect-ratio", "auto")
      natural = dom.offsetHeight
      if (kept) dom.style.setProperty("aspect-ratio", kept)
      else dom.style.removeProperty("aspect-ratio")
      if (needH <= natural + 1) needH = 0
    }
    const wantAr = needH > 0 ? ratioFor(w, needH) : 0
    const cur = a[AR_ATTR[dev]]
    if (Math.abs(wantAr - cur) > AR_EPSILON || (wantAr === 0) !== (cur === 0)) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, [AR_ATTR[dev]]: wantAr })
      changed = true
      // The host's height after this change: the items keep their pixels.
      const nextH = wantAr > 0 ? Math.max(w / wantAr, free ? FREE_BODY_MIN_REM * remPx : natural) : free ? 0 : natural
      if (nextH > 0 && hostH > 0 && Math.abs(nextH - hostH) > 1) {
        for (const it of placed) {
          if (!it.own) continue
          const next = reanchorBox(it.box, hostH, nextH)
          const raw = freeBoxToString(next)
          if (raw === freeBoxToString(it.box)) continue
          tr.setNodeMarkup(it.pos, undefined, { ...it.node.attrs, [dev]: raw })
        }
      }
    }

    // Overlap badge — only meaningful while items are absolutely placed.
    let overlap = false
    if (!sawStatic && placed.length > 1) {
      const rects = placed.map(({ el }) => el.getBoundingClientRect())
      for (let i = 0; i < rects.length && !overlap; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]
          const b = rects[j]
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
          const inter = ix * iy
          if (inter <= 0) continue
          const smaller = Math.min(a.width * a.height, b.width * b.height)
          if (smaller > 0 && inter / smaller > 0.04) {
            overlap = true
            break
          }
        }
      }
    }
    setOverlapBadge(dom, overlap)
    return false
  })
  if (changed) view.dispatch(tr)
}

/**
 * A card floated out of a row of several columns kept that row's column count, so it sat in one
 * quarter of a box four times its size: the ring looked huge, the handles were far away and resizing
 * the box barely changed the card. The box becomes the card: one column, a quarter of the width.
 * Runs with the fit; one undoable change per item, never again once tidy.
 */
export function tidyFloatedCards(view: EditorView): boolean {
  const tr = view.state.tr
  let changed = false
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== "freeItem") return true
    const only = node.childCount === 1 ? node.firstChild : null
    if (!only || only.type.name !== "cardGroup" || only.childCount !== 1) return false
    const cols = Number(only.attrs.columns) || 1
    if (cols <= 1) return false
    const a = normalizeFreeItemAttrs(node.attrs)
    const attrs: Record<string, unknown> = { ...node.attrs }
    for (const dev of ["d", "t", "m"] as const) {
      const box = parseFreeBox(a[dev])
      if (!box) continue
      attrs[dev] = freeBoxToString({ ...box, w: Math.max(5, box.w / cols) })
    }
    tr.setNodeMarkup(pos + 1, undefined, { ...only.attrs, columns: 1 })
    tr.setNodeMarkup(pos, undefined, attrs)
    changed = true
    return false
  })
  if (changed) view.dispatch(tr)
  return changed
}

/** Show/hide the "items overlap" warning pinned to the section chrome. */
function setOverlapBadge(sectionDom: HTMLElement, show: boolean) {
  let badge = sectionDom.querySelector<HTMLElement>(":scope > .rc-free-warn")
  if (!show) {
    if (badge) badge.hidden = true
    return
  }
  if (!badge) {
    badge = document.createElement("div")
    badge.className = "rc-free-warn"
    badge.contentEditable = "false"
    badge.textContent = S.free.overlap
    sectionDom.appendChild(badge)
  }
  badge.hidden = false
}

/** Which free item the selection sits in, or has selected as a whole (for the floating toolbar). */
export function freeItemContext(state: EditorView["state"]) {
  const { selection } = state
  if (selection instanceof NodeSelection && selection.node.type.name === "freeItem") {
    return { pos: selection.from, node: selection.node }
  }
  const { $from } = selection
  for (let d = $from.depth; d >= 0; d--) {
    const n = $from.node(d)
    if (n.type.name === "freeItem") return { pos: $from.before(d), node: n }
  }
  return null
}

const HANDLE_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5v13M1.5 8h13M8 1.5 6 3.5M8 1.5 10 3.5M8 14.5 6 12.5M8 14.5l2-2M1.5 8 3.5 6M1.5 8l2 2M14.5 8 12.5 6m2 2-2 2"/></svg>'
const ROTATE_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 1.5v3h-3"/></svg>'

/** The eight resize handles: the edges (n e s w) and the corners — physical directions on the screen. */
const RESIZE_DIRS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const
type ResizeDir = (typeof RESIZE_DIRS)[number]

/** The one block an item holds, when it holds exactly one. */
function soleChild(node: PMNode): PMNode | null {
  return node.childCount === 1 ? node.firstChild : null
}

/** A picture or a video keeps its proportions: only its width can be chosen (cards and text boxes resize both ways). */
export function widthOnly(node: PMNode): boolean {
  const only = soleChild(node)
  if (!only) return false
  if (only.type.name === "videoEmbed") return true
  return only.type.name === "paragraph" && only.childCount === 1 && only.firstChild?.type.name === "pageImage"
}

/**
 * A floating card, picture or video is grabbed anywhere on its face, like an object in a design tool:
 * the first click selects and drags it, a click on the selected item puts the caret in its text.
 * A text box is for typing, so it is moved from its ring and handle only.
 */
export function grabsWhole(node: PMNode): boolean {
  const only = soleChild(node)
  return !!only && (only.type.name === "cardGroup" || widthOnly(node))
}

export class FreeItemView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private chrome: HTMLElement
  private guide: HTMLElement
  private sizeTag: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("div")
    this.contentDOM = document.createElement("div")
    this.contentDOM.className = "rc-free-item-body"
    this.chrome = document.createElement("div")
    this.chrome.className = "rc-free-chrome"
    this.chrome.contentEditable = "false"

    const move = document.createElement("button")
    move.type = "button"
    move.className = "rc-free-move"
    move.title = S.free.move
    move.setAttribute("aria-label", S.free.move)
    move.innerHTML = HANDLE_SVG
    move.addEventListener("pointerdown", (e) => this.startDrag(e, "move"))

    const rotate = document.createElement("button")
    rotate.type = "button"
    rotate.className = "rc-free-rotate"
    rotate.title = S.free.rotate
    rotate.setAttribute("aria-label", S.free.rotate)
    rotate.innerHTML = ROTATE_SVG
    rotate.addEventListener("pointerdown", (e) => this.startDrag(e, "rotate"))

    this.guide = document.createElement("div")
    this.guide.className = "rc-free-guide"
    this.guide.hidden = true

    // Eight handles around the box — drag an edge or a corner to resize it, like in Word.
    this.sizeTag = document.createElement("div")
    this.sizeTag.className = "rc-free-size"
    this.sizeTag.contentEditable = "false"
    this.sizeTag.hidden = true
    this.sizeTag.dir = "ltr"
    const handles = RESIZE_DIRS.map((dir) => {
      const h = document.createElement("div")
      h.className = `rc-free-handle rc-free-h-${dir}`
      h.contentEditable = "false"
      h.title = S.free.resize
      h.addEventListener("pointerdown", (e) => this.startResize(e, dir))
      return h
    })

    this.chrome.append(move, rotate)
    this.dom.append(this.chrome, this.contentDOM, this.guide, this.sizeTag, ...handles)
    this.dom.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest(".rc-free-chrome, .rc-free-handle")) return
      const pos = this.getPos()
      if (pos == null) return
      const a = normalizeFreeItemAttrs(this.node.attrs)
      // A card or a picture is carried from anywhere on its face — also when it is already selected
      // (the browser's own drag of a selected block used to take over then and drop the card into the
      // text, where it lost its box). A press that does not move: the first one selects the item, the
      // next puts the caret in its text.
      const grab = e.button === 0 && !a.lock && (e.target === this.dom || grabsWhole(this.node))
      const wasSelected = this.selectedWhole()
      // Clicking the box (not its chrome) selects the node so the toolbar opens …
      this.view.dispatch(this.view.state.tr.setSelection(Selection.near(this.view.state.doc.resolve(pos + 1))))
      // … and the grab ring around the box (its ::before targets the item itself) drags it from any edge.
      if (grab) this.startDrag(e, "move", wasSelected)
    })
    this.render()
  }

  private render() {
    const a = normalizeFreeItemAttrs(this.node.attrs)
    for (const k of ["data-d", "data-t", "data-m", "data-lock", "data-hide", "data-name", "style"]) {
      this.dom.removeAttribute(k)
    }
    for (const [k, v] of Object.entries(freeItemAttrs(a))) {
      if (k !== "class") this.dom.setAttribute(k, v)
    }
    // Toggle (never overwrite) the classes: ProseMirror decorations and the drag add their own.
    this.dom.classList.add("rc-free-item")
    this.dom.classList.toggle("rc-free-locked", a.lock)
    this.dom.classList.toggle("rc-free-named", !!a.name)
    this.dom.toggleAttribute("data-rc-wonly", widthOnly(this.node))
    this.dom.toggleAttribute("data-rc-grab", grabsWhole(this.node))
    if (a.name) this.dom.setAttribute("data-rc-name", a.name)
    else this.dom.removeAttribute("data-rc-name")
  }

  /** True while a pointer gesture (move, rotate or resize) is carrying this item. */
  private gesture = false

  /**
   * Show a box on the item itself while it is being carried: only the element's style changes, so
   * every frame costs one layout and nothing else. The document is written once, when the pointer is
   * released (`commit`), which is what makes the drag feel immediate — a document change per pointer
   * move used to re-render the whole designer (toolbars, dirty check, checker) for every pixel.
   */
  private preview(dev: FreeDevice, box: FreeBox) {
    const s = this.dom.style
    s.setProperty(`--${dev}x`, `${box.x}%`)
    s.setProperty(`--${dev}y`, `${box.y}%`)
    s.setProperty(`--${dev}w`, `${box.w}%`)
    s.setProperty(`--${dev}r`, `${box.r}deg`)
    s.setProperty(`--${dev}z`, `${box.z}`)
    if (box.h > 0) s.setProperty(`--${dev}h`, `${box.h}%`)
    else s.removeProperty(`--${dev}h`)
    // The device rules only apply to an item that has a box for that device.
    this.dom.setAttribute(`data-${dev}`, freeBoxToString(box))
  }

  /** Write the box the gesture ended on into the document (one transaction), or put the preview away. */
  private commit(pos: number, dev: FreeDevice, start: FreeBox, box: FreeBox) {
    this.gesture = false
    if (freeBoxToString(box) !== freeBoxToString(start)) setFreeItemBox(this.view, pos, this.node, dev, box)
    else this.render()
  }

  /**
   * Drag move / rotate — box math in % of the item's host (its free section, or the whole section
   * when it floats over text). Works in RTL (x is the inline-start offset), while the stage scrolls,
   * and under the canvas zoom. Pointer events are coalesced to one computation per animation frame.
   *
   * Smart connecting: while moving, the item's edges and centre snap to the edges and centres of
   * other floating items, to the text column, and to every section's edges — so a card can sit
   * flush on the line between two sections — and the connecting lines are drawn. The section the
   * item is over lights up, and dropping there moves the item into it. Alt turns snapping off.
   */
  private startDrag(e: PointerEvent, mode: "move" | "rotate", caretOnClick = false) {
    e.preventDefault()
    e.stopPropagation()
    const pos = this.getPos()
    const host = itemHost(this.dom)
    if (pos == null || !host || this.gesture) return
    const a = normalizeFreeItemAttrs(this.node.attrs)
    if (a.lock) return
    const dev = currentDevice(this.dom)
    const start = freeItemBox(a, dev)
    const rtl = getComputedStyle(host).direction === "rtl"
    const sign = rtl ? -1 : 1
    const h0 = host.getBoundingClientRect()
    const boxRect = this.dom.getBoundingClientRect()
    const center = { x: boxRect.left + boxRect.width / 2, y: boxRect.top + boxRect.height / 2 }
    const grab = { x: e.clientX, y: e.clientY }
    const gridOn = this.dom.closest(".rc-editor-frame")?.getAttribute("data-grid") !== "off"
    const scroller = this.dom.closest<HTMLElement>(".rc-stage")
    const root = this.view.dom as HTMLElement
    let box = start
    let last = e
    let dirty = false
    let moved = false
    let lit: HTMLElement | null = null
    // What the item can connect to, measured once; measured again only when the stage scrolls.
    let targets = mode === "move" ? gatherTargets(root, this.dom) : null
    let scrollAt = scroller?.scrollTop ?? 0
    this.gesture = true
    this.guide.hidden = false
    this.sizeTag.hidden = mode !== "move"
    this.dom.classList.add("rc-free-dragging")
    // The floating bars would sit over the item being carried: they step out of the way until it is dropped.
    document.documentElement.classList.add("rc-item-dragging")

    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
    // Grid lines catch the box only within a few pixels, so it can still be placed exactly beside them.
    const snapGrid = (v: number, targets: number[], within: number) => {
      for (const t of targets) if (Math.abs(v - t) < within) return t
      return v
    }
    // The 10% grid — only while the grid is shown, and only where nothing else connected.
    const gridTargets = (max: number) => {
      const out: number[] = []
      for (let g = 0; g <= max + 0.01; g += 10) out.push(g)
      return out
    }
    /** Light up the section the item would land in when dropped (when it is not its own). */
    const highlight = () => {
      const next = this.landingSection()
      if (next !== lit) {
        lit?.classList.remove("rc-sec-drop")
        next?.classList.add("rc-sec-drop")
        lit = next
      }
    }

    const apply = (ev: PointerEvent) => {
      const free = ev.altKey // Alt: no snapping at all
      const h = host.getBoundingClientRect()
      const hw = h.width || 1
      const hh = h.height || 1
      // Pointer travel minus how far the host itself moved (the stage scrolled).
      let dxPx = ev.clientX - grab.x - (rtl ? h.right - h0.right : h.left - h0.left)
      let dyPx = ev.clientY - grab.y - (h.top - h0.top)
      let guides: Guide[] = []
      let sx = false
      let sy = false
      if (!free && mode === "move" && targets) {
        if (scroller && scroller.scrollTop !== scrollAt) {
          targets = gatherTargets(root, this.dom)
          scrollAt = scroller.scrollTop
        }
        // Where the item would be on screen if it simply followed the pointer.
        const px = ev.clientX - grab.x
        const py = ev.clientY - grab.y
        const s = snapRect(
          { left: boxRect.left + px, right: boxRect.right + px, top: boxRect.top + py, bottom: boxRect.bottom + py },
          targets.xs,
          targets.ys,
        )
        guides = s.guides
        sx = s.guides.some((g) => g.axis === "x")
        sy = s.guides.some((g) => g.axis === "y")
        dxPx += s.dx
        dyPx += s.dy
      }
      showGuides(guides)
      const dx = ((sign * dxPx) / hw) * 100
      const dy = (dyPx / hh) * 100
      if (mode === "move") {
        let x = start.x + dx
        let y = start.y + dy
        if (!free && gridOn) {
          if (!sx) x = snapGrid(x, gridTargets(100 - start.w), (6 / hw) * 100)
          if (!sy) y = snapGrid(y, gridTargets(100), (6 / hh) * 100)
        }
        box = { ...start, x: clamp(x, -50, 150), y: clamp(y, -50, 400) }
        this.guide.style.setProperty("--gx", "-1")
        // The position in page pixels, like a design tool's X / Y readout.
        this.sizeTag.textContent = `${Math.round((box.x / 100) * host.offsetWidth)}, ${Math.round((box.y / 100) * host.offsetHeight)} px`
      } else {
        const ang = (Math.atan2(ev.clientY - center.y, ev.clientX - center.x) * 180) / Math.PI + 90
        box = { ...start, r: free ? Math.round((ang + 180) % 360) - 180 : snapGrid(Math.round((ang + 180) % 360) - 180, [-90, -45, 0, 45, 90], 1.5) }
      }
      this.preview(dev, box)
      if (mode === "move") highlight()
    }

    const move = (ev: PointerEvent) => {
      last = ev
      dirty = true
      if (Math.hypot(ev.clientX - grab.x, ev.clientY - grab.y) > 3) moved = true
    }

    // One frame loop: applies the newest pointer position, and auto-scrolls the stage while the
    // pointer rests near its top or bottom edge, so an item can be carried far down (or up) the page.
    let raf = 0
    const edge = 56
    const tick = () => {
      if (scroller && mode === "move") {
        const r = scroller.getBoundingClientRect()
        const y = last.clientY
        const speed = y < r.top + edge ? -(r.top + edge - y) : y > r.bottom - edge ? y - (r.bottom - edge) : 0
        if (speed) {
          scroller.scrollTop += Math.max(-24, Math.min(24, speed / 2))
          dirty = true
        }
      }
      if (dirty) {
        dirty = false
        apply(last)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    const up = (ev: PointerEvent) => {
      cancelAnimationFrame(raf)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointercancel", up)
      if (dirty) apply(last)
      hideGuides()
      lit?.classList.remove("rc-sec-drop")
      lit = null
      this.guide.hidden = true
      this.sizeTag.hidden = true
      this.dom.classList.remove("rc-free-dragging")
      document.documentElement.classList.remove("rc-item-dragging")
      const dropped = ev.type === "pointerup"
      // Dropped over another section it moves there; dropped in its own, it stays inside it (the
      // section grows downwards when the item reaches below its end).
      const leaving = mode === "move" && dropped && moved && !!this.landingSection()
      this.commit(pos, dev, start, dropped ? (leaving ? box : keepInside(box)) : start)
      if (mode === "move" && dropped) {
        if (leaving) this.rehome()
        else if (!moved) {
          if (caretOnClick) this.placeCaret(ev)
          else this.selectWhole()
        }
      }
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
    window.addEventListener("pointercancel", up, { once: true })
  }

  /** Select the whole item (a click on its move handle): arrow keys nudge it, Delete removes it. */
  /** The caret where the item was clicked (a click on the selected card edits its text). */
  private placeCaret(e: PointerEvent) {
    const hit = this.view.posAtCoords({ left: e.clientX, top: e.clientY })
    const pos = this.getPos()
    if (pos == null) return
    const inside = hit && hit.pos > pos && hit.pos < pos + this.node.nodeSize ? hit.pos : pos + 1
    this.view.dispatch(this.view.state.tr.setSelection(Selection.near(this.view.state.doc.resolve(inside))))
    this.view.focus()
  }

  private selectWhole() {
    const pos = this.getPos()
    if (pos == null) return
    // (Held in place: Firefox would scroll to the selection's place in the text flow.)
    keepScroll(this.view.dom, () => {
      this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)))
      this.view.focus()
    })
  }

  /** Whether the item is selected as a whole (its outline and handles show, arrows nudge it). */
  private selectedWhole(): boolean {
    const sel = this.view.state.selection
    return sel instanceof NodeSelection && sel.from === this.getPos()
  }

  /**
   * Resize from one of the eight handles — an edge or a corner, anchored on the opposite side, like
   * a design tool. Width is a % of the host and the height is stored as a minimum height (a % of the
   * host's height; "auto" while the box is no taller than its content). The moving edges connect to
   * the other items, the text column and the section edges (Alt = free), and a label shows the size
   * in pixels. RTL, a scrolling stage, the canvas zoom and a rotated box are all taken into account.
   * The element previews every frame; the document is written once, on release.
   */
  private startResize(e: PointerEvent, dir: ResizeDir) {
    e.preventDefault()
    e.stopPropagation()
    const pos = this.getPos()
    const host = itemHost(this.dom)
    if (pos == null || !host || e.button !== 0 || this.gesture) return
    const a = normalizeFreeItemAttrs(this.node.attrs)
    if (a.lock) return
    const dev = currentDevice(this.dom)
    const start = freeItemBox(a, dev)
    const rtl = getComputedStyle(host).direction === "rtl"
    const h0 = host.getBoundingClientRect()
    const r0 = this.dom.getBoundingClientRect()
    const canHeight = !widthOnly(this.node)
    const north = canHeight && dir.includes("n")
    const south = canHeight && dir.includes("s")
    const east = dir.includes("e")
    const west = dir.includes("w")
    // Two heights of the content: `natural` is what the box is with no height of its own (a card's
    // picture at its full proportions) — reaching it puts the box back to "auto"; `floor` is the
    // shortest it can be — in a box with a height a card's picture gives way (it is cropped), so only
    // the text counts, while a text box is never shorter than its text.
    const kept = { min: this.dom.style.minHeight, h: this.dom.style.getPropertyValue(`--${dev}h`) }
    this.dom.style.minHeight = "0px"
    this.dom.style.setProperty(`--${dev}h`, "0px")
    const floor = this.dom.getBoundingClientRect().height
    this.dom.style.removeProperty(`--${dev}h`)
    const natural = this.dom.getBoundingClientRect().height
    this.dom.style.minHeight = kept.min
    if (kept.h) this.dom.style.setProperty(`--${dev}h`, kept.h)
    // Where the item's edges are, measured from the host's top-left corner (so a scrolling stage does not matter).
    const rel0 = { left: r0.left - h0.left, right: r0.right - h0.left, top: r0.top - h0.top, bottom: r0.bottom - h0.top }
    // A rotated box is resized along its own axes.
    const angle = (start.r * Math.PI) / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const grab = { x: e.clientX, y: e.clientY }
    const root = this.view.dom as HTMLElement
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
    // The screen scale of the page (the canvas zoom): page pixels for the label.
    const scale = h0.width / (host.offsetWidth || 1) || 1
    const targets = gatherTargets(root, this.dom)
    let box = start
    let last = e
    let frame = 0
    this.gesture = true
    this.dom.classList.add("rc-free-resizing")
    document.documentElement.classList.add("rc-item-dragging")
    this.sizeTag.hidden = false

    const apply = (ev: PointerEvent) => {
      const h = host.getBoundingClientRect()
      const hw = h.width || 1
      const hh = h.height || 1
      let dx = ev.clientX - grab.x - (h.left - h0.left)
      let dy = ev.clientY - grab.y - (h.top - h0.top)
      if (angle) [dx, dy] = [dx * cos + dy * sin, -dx * sin + dy * cos]
      let L = rel0.left + (west ? dx : 0)
      let R = rel0.right + (east ? dx : 0)
      let T = rel0.top + (north ? dy : 0)
      let B = rel0.bottom + (south ? dy : 0)
      let guides: Guide[] = []
      if (!ev.altKey && !angle) {
        // Connect the edges that are moving (in screen coordinates) to what is around.
        const snap = (edge: number, ts: typeof targets.xs, axis: "x" | "y", origin: number) => {
          const s = snapEdge(origin + edge, ts, axis)
          guides = guides.concat(s.guides)
          return edge + s.d
        }
        if (east) R = snap(R, targets.xs, "x", h.left)
        if (west) L = snap(L, targets.xs, "x", h.left)
        if (south) B = snap(B, targets.ys, "y", h.top)
        if (north) T = snap(T, targets.ys, "y", h.top)
      }
      showGuides(guides)
      // Width: 5–100 % of the host, the opposite edge stays where it is.
      let wPx = clamp(R - L, hw * 0.05, hw)
      if (west && !east) L = R - wPx
      else R = L + wPx
      wPx = R - L
      // Height: never below the floor; "auto" when it is the content's own height.
      let hPx = Math.max(B - T, floor)
      if (north && !south) T = B - hPx
      else B = T + hPx
      hPx = B - T
      const explicit = canHeight && Math.abs(hPx - natural) > 2
      const hPct = clamp((hPx / hh) * 100, 3, 400)
      // x is the inline-start offset: the left edge in LTR, the right edge in RTL.
      const x = rtl ? ((hw - R) / hw) * 100 : (L / hw) * 100
      const y = (T / hh) * 100
      box = keepInside({
        ...start,
        x: clamp(x, -50, 150),
        y: canHeight ? clamp(y, -50, 400) : start.y,
        w: clamp((wPx / hw) * 100, 5, 100),
        h: explicit ? hPct : 0,
      })
      this.sizeTag.textContent = `${Math.round(wPx / scale)} × ${Math.round(hPx / scale)} px`
      this.preview(dev, box)
    }
    const move = (ev: PointerEvent) => {
      last = ev
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          apply(last)
        })
      }
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointercancel", up)
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
        apply(last)
      }
      hideGuides()
      this.sizeTag.hidden = true
      this.dom.classList.remove("rc-free-resizing")
      document.documentElement.classList.remove("rc-item-dragging")
      this.commit(pos, dev, start, ev.type === "pointerup" ? box : start)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
    window.addEventListener("pointercancel", up, { once: true })
  }

  /**
   * The other section this item would move into if it were dropped now: the one whose band holds the
   * item's middle. Null when that is its own section — or when the item could not keep its place
   * there (a box can start at most half its section's height above it, or four heights below), in
   * which case moving it would make it jump, so it stays where it is.
   */
  private landingSection(): HTMLElement | null {
    const mine = this.dom.closest<HTMLElement>(".rc-sec")
    const r = this.dom.getBoundingClientRect()
    const cy = r.top + r.height / 2
    // Sections stack vertically.
    const under = Array.from(this.view.dom.querySelectorAll<HTMLElement>(":scope > .rc-sec")).find((el) => {
      const sr = el.getBoundingClientRect()
      return cy >= sr.top && cy < sr.bottom
    })
    if (!under || !mine || under === mine) return null
    const host = under.matches('[data-kind="free"]') ? (under.querySelector<HTMLElement>(":scope > .rc-sec-body") ?? under) : under
    const h = host.getBoundingClientRect()
    const y = ((r.top - h.top) / (h.height || 1)) * 100
    return y < -50 || y > 400 ? null : under
  }

  /** Dropped with its middle over a different section: the item moves into it (keeping where it landed). */
  private rehome() {
    const pos = this.getPos()
    if (pos == null) return
    const under = this.landingSection()
    if (!under) return
    const r = this.dom.getBoundingClientRect()
    let targetPos = -1
    this.view.state.doc.forEach((child, offset) => {
      if (child.type.name === "pageSection" && this.view.nodeDOM(offset) === under) targetPos = offset
    })
    if (targetPos < 0) return
    const target = sectionAt(this.view, targetPos + 1)
    if (!target) return
    moveFreeItemToSection(this.view, pos, target, r)
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  stopEvent(event: Event) {
    // While the item is carried, the editor must not read the pointer as a text selection.
    if (this.gesture) return true
    const target = event.target as HTMLElement | null
    return !!target && !this.contentDOM.contains(target)
  }

  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: Node }) {
    if (mutation.type === "selection") return false
    return !this.contentDOM.contains(mutation.target as globalThis.Node)
  }
}

/**
 * Marks the floating item the caret is in (or that is selected as a whole), so its handles and outline
 * show while you work in it — the editor itself keeps the focus, so `:focus-within` never matches.
 */
export function freeActivePlugin() {
  return new Plugin({
    key: new PluginKey("richPageFreeActive"),
    props: {
      decorations(state) {
        const ctx = freeItemContext(state)
        if (!ctx) return null
        return DecorationSet.create(state.doc, [
          Decoration.node(ctx.pos, ctx.pos + ctx.node.nodeSize, { class: "rc-free-active" }),
        ])
      },
    },
  })
}
