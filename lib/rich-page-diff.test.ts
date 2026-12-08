import { Window } from "happy-dom"
import { describe, expect, it } from "vitest"

import { markDiff } from "@/lib/rich-page-diff"

const parse = (html: string) => new new Window().DOMParser().parseFromString(`<body>${html}</body>`, "text/html") as unknown as Document
const sec = (...blocks: string[]) =>
  `<section class="rc-sec" data-kind="text"><div class="rc-sec-body">${blocks.join("")}</div></section>`
const marks = (html: string) => [...html.matchAll(/<(\w+)[^>]*data-rc-diff="(\w+)"[^>]*>([^<]*)/g)].map((m) => `${m[2]}:${m[1]}:${m[3]}`)

describe("version compare (§16.8)", () => {
  it("finds nothing when the two versions are the same", () => {
    const html = sec("<p>one</p>", "<p>two</p>") + sec("<p>three</p>")
    const d = markDiff(html, html, parse)
    expect([d.added, d.removed, d.changed]).toEqual([0, 0, 0])
    expect(d.old).not.toContain("data-rc-diff")
    expect(d.next).not.toContain("data-rc-diff")
  })

  it("marks the one block that changed, not the whole page", () => {
    const a = sec("<p>keep</p>", "<p>old words</p>", "<p>tail</p>")
    const b = sec("<p>keep</p>", "<p>new words</p>", "<p>tail</p>")
    const d = markDiff(a, b, parse)
    expect(d.changed).toBe(1)
    expect(marks(d.old).filter((m) => m.includes(":p:"))).toEqual(["changed:p:old words"])
    expect(marks(d.next).filter((m) => m.includes(":p:"))).toEqual(["changed:p:new words"])
  })

  it("sees an added and a removed block", () => {
    const d = markDiff(sec("<p>a</p>", "<p>gone</p>"), sec("<p>a</p>", "<p>fresh</p>", "<p>extra</p>"), parse)
    expect(d.changed).toBe(1) // gone → fresh
    expect(d.added).toBe(1) // extra
    expect(d.removed).toBe(0)
    const e = markDiff(sec("<p>a</p>", "<p>b</p>"), sec("<p>a</p>"), parse)
    expect(e.removed).toBe(1)
    expect(marks(e.old).some((m) => m === "removed:p:b")).toBe(true)
  })

  it("an added or removed whole section is one change", () => {
    const d = markDiff(sec("<p>one</p>"), sec("<p>one</p>") + sec("<p>two</p>"), parse)
    expect([d.added, d.removed, d.changed]).toEqual([1, 0, 0])
    expect(marks(d.next).some((m) => m.startsWith("added:section"))).toBe(true)
  })

  it("keeps every word of both versions", () => {
    const a = sec("<p>alpha</p>", "<p>beta</p>")
    const b = sec("<p>alpha</p>", "<p>gamma</p>")
    const d = markDiff(a, b, parse)
    const words = (h: string) => h.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean)
    expect(words(d.old)).toEqual(["alpha", "beta"])
    expect(words(d.next)).toEqual(["alpha", "gamma"])
  })
})
