import { describe, expect, it } from "vitest"

import { snapEdge, snapRect, SNAP_PX, type Rect, type Target } from "@/components/about/rich-page/snap"

const rect = (left: number, top: number, w: number, h: number): Rect => ({ left, top, right: left + w, bottom: top + h })
const X = (...v: number[]): Target[] => v.map((n) => ({ v: n, kind: "item" as const }))

describe("smart connecting of floating items", () => {
  it("connects an edge that is within a few pixels, and says which line to draw", () => {
    const s = snapRect(rect(103, 40, 200, 100), X(100), [])
    expect(s.dx).toBe(-3)
    expect(s.dy).toBe(0)
    expect(s.guides).toEqual([{ axis: "x", at: 100, kind: "item" }])
  })

  it("does nothing beyond the threshold", () => {
    const s = snapRect(rect(100 + SNAP_PX + 1, 0, 50, 50), X(100), X(400))
    expect(s).toEqual({ dx: 0, dy: 0, guides: [] })
  })

  it("connects the centre as well as the edges", () => {
    // centre at 252, a target at 250
    const s = snapRect(rect(152, 0, 200, 50), X(250), [])
    expect(s.dx).toBe(-2)
  })

  it("picks the nearest of several candidates", () => {
    const s = snapRect(rect(107, 0, 50, 50), X(100, 105), [])
    expect(s.dx).toBe(-2) // 105 is nearer than 100
  })

  it("sits flush on the line between two sections (its bottom edge on the boundary)", () => {
    const boundary: Target[] = [{ v: 600, kind: "section" }]
    const s = snapRect(rect(50, 505, 120, 91), [], boundary) // bottom = 596, boundary 600
    expect(s.dy).toBe(4)
    expect(s.guides[0]).toEqual({ axis: "y", at: 600, kind: "section" })
    // and its top edge on the same line, when carried into the lower section
    const lower = snapRect(rect(50, 604, 120, 91), [], boundary)
    expect(lower.dy).toBe(-4)
  })

  it("shows every line that lines up after snapping, not only the nearest", () => {
    // left edge → 100 (d=2) and right edge → 300 (also lines up after the nudge)
    const s = snapRect(rect(102, 0, 198, 50), X(100, 298), [])
    expect(s.dx).toBe(-2)
    expect(s.guides.map((g) => g.at).sort()).toEqual([100, 298])
  })

  it("snaps a single moving edge when resizing", () => {
    expect(snapEdge(397, X(400), "x")).toEqual({ d: 3, guides: [{ axis: "x", at: 400, kind: "item" }] })
    expect(snapEdge(380, X(400), "x").d).toBe(0)
  })
})
