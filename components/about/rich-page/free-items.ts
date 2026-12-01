/**
 * Free layout editor — a `.rc-free-item` box inside a `data-kind="free"`
 * section: drag to move (x/y), corner-drag to resize (w), handle to rotate
 * (r). Values are stored as the box string "x y w r z" on data-d/t/m for the
 * device currently shown by the frame (`[data-device]` on .rc-device). The
 * rendered DOM always carries the same freeItemAttrs() output — controls are
 * contentEditable=false chrome.
 */
import type { Node as PMNode } from "@tiptap/pm/model"
import { Selection } from "@tiptap/pm/state"
import type { EditorView, NodeView } from "@tiptap/pm/view"
import { NS } from "@/components/about/about-strings"
import {
  DEFAULT_FREE_ITEM,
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

/** Box shown for `dev`: the stored box, else desktop's, else the default. */
export function freeItemBox(a: FreeItemAttrs, dev: FreeDevice): FreeBox {
  const raw = dev === "d" ? a.d : dev === "t" ? a.t || a.d : a.m || a.d
  return parseFreeBox(raw) ?? parseFreeBox(a.d) ?? { x: 0, y: 0, w: 50, r: 0, z: 1 }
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
  const host = stage?.parentElement
  if (!stage || !host) return
  const rect = host.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return
  const box = freeItemBox(normalizeFreeItemAttrs(node.attrs), dev)
  const rtl = getComputedStyle(host).direction === "rtl"
  // x is inset-inline-start: in RTL it measures from the right edge, so a
  // visual move right shrinks x.
  setFreeItemBox(view, pos, node, dev, {
    ...box,
    x: box.x + ((rtl ? -dxPx : dxPx) / rect.width) * 100,
    y: box.y + (dyPx / rect.height) * 100,
  })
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
  const host = stage?.parentElement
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
  const desk = parseFreeBox(a.d) ?? { x: 0, y: 0, w: 50, r: 0, z: 1 }
  return !!own && freeBoxToString(own) !== freeBoxToString(desk)
}

// ============================================================
// Auto-fit: measure the lowest item edge and store the section's
// aspect-ratio so the canvas is always tall enough. Also flags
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
/** px of breathing room added below the lowest item. */
const FIT_PAD = 10
/** Only rewrite the stored ratio when it moved this much. */
const AR_EPSILON = 0.02

interface Placed {
  el: HTMLElement
  box: FreeBox
}

/**
 * Recompute every free section's aspect-ratio for the device the frame is
 * currently showing, and refresh overlap badges. Safe to call often — it
 * dispatches only when a stored ratio actually changes.
 */
export function measureFreeFit(view: EditorView) {
  const dev = currentDevice(view.dom)
  const hideName = DEV_HIDE[dev]
  const tr = view.state.tr
  let changed = false
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== "pageSection") return true
    const a = normalizeSectionAttrs(node.attrs)
    if (a.kind !== "free") return false
    const dom = view.nodeDOM(pos) as HTMLElement | null
    if (!dom) return false
    const body = dom.querySelector<HTMLElement>(":scope > .rc-sec-body")
    if (!body) return false

    // Collect the items that are absolutely placed on THIS device.
    const placed: Placed[] = []
    let sawStatic = false
    for (const el of Array.from(body.querySelectorAll<HTMLElement>(".rc-free-item"))) {
      const hide = (el.getAttribute("data-hide") ?? "").split(/\s+/)
      if (hide.includes(hideName)) continue
      if (dev === "m" && !el.hasAttribute("data-m")) {
        // No phone box → this item stacks statically; the section keeps
        // natural height, so no ratio is stored for mobile.
        sawStatic = true
        continue
      }
      const raw =
        dev === "d"
          ? el.getAttribute("data-d")
          : dev === "t"
            ? (el.getAttribute("data-t") ?? el.getAttribute("data-d"))
            : el.getAttribute("data-m")
      const box = parseFreeBox(raw)
      if (box) placed.push({ el, box })
    }

    // Needed height: for every item, y%·H + hPx ≤ H  →  H ≥ hPx/(1−y/100).
    const w = body.getBoundingClientRect().width
    let needH = 0
    if (w > 0 && !sawStatic) {
      for (const { el, box } of placed) {
        const h = el.getBoundingClientRect().height
        const y = Math.min(box.y, 95)
        const denom = Math.max(0.05, 1 - y / 100)
        needH = Math.max(needH, h / denom)
      }
      needH += FIT_PAD
    }
    const wantAr = needH > 0 && w > 0 ? Math.min(8, Math.max(0.3, w / needH)) : 0
    const cur = a[AR_ATTR[dev]]
    if (Math.abs(wantAr - cur) > AR_EPSILON || (wantAr === 0) !== (cur === 0)) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, [AR_ATTR[dev]]: wantAr })
      changed = true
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

/** Which free item the selection sits in (for the floating toolbar). */
export function freeItemContext(state: EditorView["state"]) {
  const { $from } = state.selection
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

export class FreeItemView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private chrome: HTMLElement
  private guide: HTMLElement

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

    const resize = document.createElement("button")
    resize.type = "button"
    resize.className = "rc-free-resize"
    resize.title = S.free.resize
    resize.setAttribute("aria-label", S.free.resize)
    resize.addEventListener("pointerdown", (e) => this.startDrag(e, "resize"))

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

    this.chrome.append(move, rotate, resize)
    this.dom.append(this.chrome, this.contentDOM, this.guide)
    this.dom.addEventListener("pointerdown", (e) => {
      // Clicking the box (not its chrome) selects the node so the toolbar opens.
      if ((e.target as HTMLElement).closest(".rc-free-chrome")) return
      const pos = this.getPos()
      if (pos == null) return
      const tr = this.view.state.tr.setSelection(Selection.near(this.view.state.doc.resolve(pos + 1)))
      this.view.dispatch(tr)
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
    this.dom.className = `rc-free-item${a.lock ? " rc-free-locked" : ""}${a.name ? " rc-free-named" : ""}`
    if (a.name) this.dom.setAttribute("data-rc-name", a.name)
    else this.dom.removeAttribute("data-rc-name")
  }

  /** Drag move / corner resize / rotate — box math in % of the section body. */
  private startDrag(e: PointerEvent, mode: "move" | "resize" | "rotate") {
    e.preventDefault()
    e.stopPropagation()
    const pos = this.getPos()
    const stage = this.dom.parentElement
    if (pos == null || !stage) return
    const a = normalizeFreeItemAttrs(this.node.attrs)
    if (a.lock) return
    const dev = currentDevice(this.dom)
    const start = freeItemBox(a, dev)
    const rect = stage.getBoundingClientRect()
    const boxRect = this.dom.getBoundingClientRect()
    const center = { x: boxRect.left + boxRect.width / 2, y: boxRect.top + boxRect.height / 2 }
    const grab = { x: e.clientX, y: e.clientY }
    let box = start
    this.guide.hidden = false

    const snap = (v: number, targets: number[]) => {
      for (const t of targets) if (Math.abs(v - t) < 1.5) return t
      return v
    }
    // 10% grid — positions and sizes land on round numbers.
    const gridTargets = (max: number) => {
      const out: number[] = []
      for (let g = 0; g <= max + 0.01; g += 10) out.push(g)
      return out
    }
    const move = (ev: PointerEvent) => {
      const dx = ((ev.clientX - grab.x) / rect.width) * 100
      const dy = ((ev.clientY - grab.y) / rect.height) * 100
      if (mode === "move") {
        box = {
          ...start,
          // Snap to the grid, edges + the section's horizontal center line.
          x: snap(start.x + dx, [
            ...gridTargets(100 - start.w),
            50 - start.w / 2,
            100 - start.w,
            start.x,
          ]),
          y: snap(start.y + dy, [...gridTargets(100), start.y]),
        }
        this.guide.style.setProperty("--gx", box.x === 50 - box.w / 2 ? "50" : "-1")
      } else if (mode === "resize") {
        box = {
          ...start,
          w: snap(start.w + dx, [...gridTargets(100), 25, 33.33, 50, 66.67, 75, start.w]),
        }
      } else {
        const ang = (Math.atan2(ev.clientY - center.y, ev.clientX - center.x) * 180) / Math.PI + 90
        box = { ...start, r: snap(Math.round((ang + 180) % 360) - 180, [-90, -45, 0, 45, 90]) }
      }
      setFreeItemBox(this.view, pos, this.node, dev, box)
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointercancel", up)
      this.guide.hidden = true
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
    window.addEventListener("pointercancel", up, { once: true })
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  stopEvent(event: Event) {
    const target = event.target as HTMLElement | null
    return !!target && !this.contentDOM.contains(target)
  }

  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: Node }) {
    if (mutation.type === "selection") return false
    return !this.contentDOM.contains(mutation.target as globalThis.Node)
  }
}
