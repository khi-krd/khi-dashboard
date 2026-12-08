/**
 * Smart snapping for floating items — pure geometry (screen pixels), so it is the same under any
 * zoom and easy to test. An item "connects" when one of its edges or its centre comes within a few
 * pixels of an edge or centre of something else: another floating item, the text column, or a
 * section's own edges (the line between two sections included).
 */
export type Rect = { left: number; top: number; right: number; bottom: number }
export type TargetKind = "item" | "section" | "column"
export type Target = { v: number; kind: TargetKind }
export type Guide = { axis: "x" | "y"; at: number; kind: TargetKind }
export type Snap = { dx: number; dy: number; guides: Guide[] }

/** How close (screen px) counts as "connected". */
export const SNAP_PX = 8

function axis(mine: number[], targets: readonly Target[], threshold: number, a: "x" | "y") {
  let best: number | null = null
  for (const t of targets) {
    for (const m of mine) {
      const d = t.v - m
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d
    }
  }
  if (best === null) return { d: 0, guides: [] as Guide[] }
  // Every line that lines up once snapped is shown, not only the nearest one.
  const guides: Guide[] = []
  const seen = new Set<number>()
  for (const t of targets) {
    for (const m of mine) {
      if (Math.abs(t.v - (m + best)) >= 0.5) continue
      const key = Math.round(t.v * 2)
      if (seen.has(key)) continue
      seen.add(key)
      guides.push({ axis: a, at: t.v, kind: t.kind })
    }
  }
  return { d: best, guides }
}

/** The nudge (dx, dy) that connects `r` to the nearest edges/centres, and the lines to draw. */
export function snapRect(r: Rect, xs: readonly Target[], ys: readonly Target[], threshold = SNAP_PX): Snap {
  const x = axis([r.left, (r.left + r.right) / 2, r.right], xs, threshold, "x")
  const y = axis([r.top, (r.top + r.bottom) / 2, r.bottom], ys, threshold, "y")
  return { dx: x.d, dy: y.d, guides: [...x.guides, ...y.guides] }
}

/** Snap a single moving edge (resizing): the nudge that puts `edge` on the nearest target. */
export function snapEdge(edge: number, targets: readonly Target[], a: "x" | "y", threshold = SNAP_PX) {
  const { d, guides } = axis([edge], targets, threshold, a)
  return { d, guides }
}
