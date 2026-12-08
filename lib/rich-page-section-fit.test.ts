import { describe, expect, it } from "vitest"

import { FIT_PAD, keepInside, neededHeight, ratioFor, reanchorBox } from "@/lib/rich-page-section-fit"
import { applySectionPreset, presetOf, SECTION_PRESETS } from "@/lib/rich-page-section-presets"
import { DEFAULT_SECTION_ATTRS, freeBoxToString, parseFreeBox } from "@/lib/rich-page/schema"

const box = (s: string) => parseFreeBox(s)!

describe("a section grows to hold its floating items", () => {
  it("needs the lowest edge plus the pad, nothing without items", () => {
    expect(neededHeight([])).toBe(0)
    expect(neededHeight([{ top: 100, height: 300 }, { top: 500, height: 120 }], 10)).toBe(630)
    expect(neededHeight([{ top: 0, height: 100 }])).toBe(100 + FIT_PAD)
  })

  it("stores width ÷ height with two decimals inside the schema's limits", () => {
    expect(ratioFor(1200, 630)).toBe(1.9)
    expect(ratioFor(1200, 0)).toBe(0)
    expect(ratioFor(1200, 100)).toBe(8)
    expect(ratioFor(300, 2000)).toBe(0.3)
  })

  it("keeps an item at the same pixels when the section changes height", () => {
    // y = 50 % of 400 px = 200 px from the top; the section grows to 800 px → still 200 px.
    const b = reanchorBox(box("10 50 40 0 1 25"), 400, 800)
    expect(b.y).toBe(25)
    expect(b.h).toBe(12.5)
    expect(freeBoxToString(reanchorBox(box("10 50 40 0 1"), 400, 400))).toBe("10 50 40 0 1")
    // An automatic height stays automatic.
    expect(reanchorBox(box("10 50 40 0 1"), 400, 800).h).toBe(0)
  })

  it("never lets an item start above its section, and keeps a tenth of it on the section sideways", () => {
    expect(keepInside(box("-20 -10 40 0 1"))).toMatchObject({ x: -20, y: 0, w: 40 })
    expect(keepInside(box("-45 10 40 0 1")).x).toBe(-30)
    expect(keepInside(box("95 30 40 0 1"))).toMatchObject({ x: 90, y: 30 })
    // A wide box can still travel: it is not pinned to the edges.
    expect(keepInside(box("-30 5 90 0 1")).x).toBe(-30)
    // Below the bottom is allowed: the section grows instead.
    expect(keepInside(box("5 150 40 0 1")).y).toBe(150)
  })
})

describe("section style presets", () => {
  it("applies one click of style and knows which style a section has", () => {
    const band = applySectionPreset(DEFAULT_SECTION_ATTRS, "band")
    expect(band.bg).toBe("site")
    expect(band.padTop).toBe("l")
    expect(presetOf(band)).toBe("band")
    expect(presetOf(DEFAULT_SECTION_ATTRS)).toBe("plain")
    const wave = applySectionPreset(band, "wave")
    expect(wave.divider).toBe("wave")
    expect(presetOf(wave)).toBe("wave")
    // Back to plain removes the wave again.
    expect(applySectionPreset(wave, "plain").divider).toBe("none")
  })

  it("keeps what the preset does not say (width, anchor, note)", () => {
    const a = applySectionPreset({ ...DEFAULT_SECTION_ATTRS, width: "wide", anchor: "team", note: "x" }, "gradient")
    expect(a.width).toBe("wide")
    expect(a.anchor).toBe("team")
    expect(a.note).toBe("x")
  })

  it("every preset is recognised after it is applied", () => {
    for (const p of SECTION_PRESETS) expect(presetOf(applySectionPreset(DEFAULT_SECTION_ATTRS, p.id))).toBe(p.id)
  })
})
