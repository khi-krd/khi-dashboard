import type { Guide, Target } from "@/components/about/rich-page/snap"

/** What a dragged item can connect to, read live from the page (screen coordinates). */
export function gatherTargets(root: HTMLElement, self: HTMLElement): { xs: Target[]; ys: Target[] } {
  const xs: Target[] = []
  const ys: Target[] = []
  const rect = (el: Element) => el.getBoundingClientRect()
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(".rc-free-item"))) {
    if (el === self || self.contains(el)) continue
    const r = rect(el)
    if (r.width < 2 || r.height < 2) continue
    xs.push({ v: r.left, kind: "item" }, { v: (r.left + r.right) / 2, kind: "item" }, { v: r.right, kind: "item" })
    ys.push({ v: r.top, kind: "item" }, { v: (r.top + r.bottom) / 2, kind: "item" }, { v: r.bottom, kind: "item" })
  }
  for (const sec of Array.from(root.querySelectorAll<HTMLElement>(":scope > .rc-sec"))) {
    const r = rect(sec)
    xs.push({ v: r.left, kind: "section" }, { v: (r.left + r.right) / 2, kind: "section" }, { v: r.right, kind: "section" })
    // The line between two sections is both one's bottom and the next one's top.
    ys.push({ v: r.top, kind: "section" }, { v: r.bottom, kind: "section" })
    const body = sec.querySelector<HTMLElement>(":scope > .rc-sec-body")
    if (body) {
      const b = rect(body)
      const cs = getComputedStyle(body)
      const l = b.left + (Number.parseFloat(cs.paddingLeft) || 0)
      const rr = b.right - (Number.parseFloat(cs.paddingRight) || 0)
      if (rr - l > 8) xs.push({ v: l, kind: "column" }, { v: rr, kind: "column" })
    }
  }
  return { xs, ys }
}

let layer: HTMLElement | null = null

/** Draw the connection lines on top of everything (fixed, screen coordinates, never saved). */
export function showGuides(guides: readonly Guide[]) {
  if (!guides.length) {
    hideGuides()
    return
  }
  if (!layer) {
    layer = document.createElement("div")
    layer.className = "rc-snap-guides"
    layer.setAttribute("aria-hidden", "true")
    document.body.appendChild(layer)
  }
  layer.replaceChildren(
    ...guides.map((g) => {
      const el = document.createElement("div")
      el.className = `rc-snap-line rc-snap-${g.axis} rc-snap-${g.kind}`
      el.style[g.axis === "x" ? "left" : "top"] = `${g.at}px`
      return el
    }),
  )
}

export function hideGuides() {
  layer?.remove()
  layer = null
}
