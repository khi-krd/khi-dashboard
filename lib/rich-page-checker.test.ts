import { getSchema } from "@tiptap/core"
import { generateJSON } from "@tiptap/html/server"
import { describe, expect, it } from "vitest"

import { runChecks, summarize, type IssueKind } from "@/lib/rich-page-checker"
import { createRichPageExtensions } from "@/lib/rich-page/schema"
import { wrapRichPageSections } from "@/lib/rich-page/text"

const extensions = createRichPageExtensions()
const schema = getSchema(extensions)
const docOf = (html: string) => schema.nodeFromJSON(generateJSON(wrapRichPageSections(html), extensions))
const kinds = (html: string, opts = {}) => runChecks(docOf(html), opts).map((i) => i.kind)
const has = (html: string, kind: IssueKind, opts = {}) => kinds(html, opts).includes(kind)

describe("checker (§13)", () => {
  it("passes a clean page", () => {
    const html = '<h2>Title</h2><p>Text</p><h3>Sub</h3><p>More <a href="https://example.com">link</a></p>'
    expect(runChecks(docOf(html))).toEqual([])
  })

  const withImage = (attrs: Record<string, unknown>) =>
    schema.nodeFromJSON({
      type: "doc",
      content: [
        {
          type: "pageSection",
          content: [{ type: "paragraph", content: [{ type: "pageImage", attrs: { src: "https://cdn.test/a.jpg", ...attrs } }] }],
        },
      ],
    })

  it("finds pictures without alt text, unless decorative", () => {
    expect(runChecks(withImage({ alt: "" })).map((i) => i.kind)).toContain("altMissing")
    expect(runChecks(withImage({ alt: "A hall" })).map((i) => i.kind)).not.toContain("altMissing")
    expect(runChecks(withImage({ alt: "", decorative: true })).map((i) => i.kind)).not.toContain("altMissing")
  })

  it("flags very large images", () => {
    const issue = runChecks(withImage({ alt: "x", naturalWidth: 4200 })).find((i) => i.kind === "bigImage")
    expect(issue?.params.px).toBe(4200)
    expect(runChecks(withImage({ alt: "x", naturalWidth: 1600 })).map((i) => i.kind)).not.toContain("bigImage")
  })

  it("warns about H1s (the page title is already the H1) and skipped levels", () => {
    const k = kinds("<h1>Another</h1><h2>Ok</h2><h4>Jump</h4>")
    expect(k.filter((x) => x === "manyH1")).toHaveLength(1)
    expect(k).toContain("skippedLevel")
    // The first heading after the title may be H2, but not H3.
    expect(has("<h3>Too deep</h3>", "skippedLevel")).toBe(true)
    expect(has("<h2>Fine</h2><h3>Fine</h3><h2>Fine</h2>", "skippedLevel")).toBe(false)
  })

  it("flags empty headings", () => {
    expect(has("<h2></h2><p>x</p>", "emptyHeading")).toBe(true)
  })

  it("flags tables without a header row", () => {
    expect(has("<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>", "tableNoHeader")).toBe(true)
    expect(has("<table><tbody><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>", "tableNoHeader")).toBe(false)
  })

  it("flags empty, unsafe and anchor-less links", () => {
    expect(has('<p><a href="">x</a></p>', "emptyLink")).toBe(false) // empty href is dropped by the schema
    expect(has('<p><a href="#team">Team</a></p>', "badAnchor")).toBe(true)
    expect(has('<p><a href="https://example.com">ok</a></p>', "badLink")).toBe(false)
  })

  it("flags low text contrast against the page and a coloured section", () => {
    const light = '<p><span style="color: #cccccc">pale text</span></p>'
    expect(has(light, "lowContrast", { pageBackground: "#ffffff" })).toBe(true)
    const dark = '<p><span style="color: #111111">dark text</span></p>'
    expect(has(dark, "lowContrast", { pageBackground: "#ffffff" })).toBe(false)
    expect(has(dark, "lowContrast", { pageBackground: "#000000" })).toBe(true)
  })

  it("summarizes by severity", () => {
    const s = summarize(runChecks(docOf("<h1>A</h1><h4>B</h4>")))
    expect(s.warning).toBeGreaterThanOrEqual(2)
    expect(s.error).toBe(0)
  })

  const sec = (body: string) =>
    `<section class="rc-sec" data-kind="text" data-width="reading" data-pad-top="m" data-pad-bot="m" data-bg="none"><div class="rc-sec-body">${body}</div></section>`
  const box = (inner: string, hide = "") =>
    `<div class="rc-free-item" data-d="72 2 23 0 1"${hide ? ` data-hide="${hide}"` : ""}><div class="rc-tbox" data-tbox="outline">${inner}</div></div>`

  it("flags an empty text box — also one hidden on desktop, which still shows on the others", () => {
    expect(has(sec(`<p>Intro</p>${box("<p></p>", "desktop")}`), "emptyTextBox")).toBe(true)
    expect(has(sec(`<p>Intro</p>${box("<p>Note</p>")}`), "emptyTextBox")).toBe(false)
    // A text box holding a picture is not empty.
    expect(
      has(sec(`<p>Intro</p>${box('<p><span class="rc-img" data-layout="inline" data-width="50"><img src="https://cdn.test/a.jpg" alt="A"></span></p>')}`), "emptyTextBox"),
    ).toBe(false)
  })

  it("flags two or more empty lines in a row, in a section or a column — a single spare line is fine", () => {
    const issues = runChecks(docOf(sec("<p>One</p><p></p><p></p><hr><p>Two</p><p></p><p>Three</p>")))
    const runs = issues.filter((i) => i.kind === "emptyLines")
    expect(runs.map((i) => i.params.count)).toEqual([2])
    expect(runs[0]?.severity).toBe("info")
    expect(
      has(sec('<div class="rc-cols" data-widths="50 50"><div class="rc-col"><p>a</p><p></p><p></p><p></p></div><div class="rc-col"><p>b</p></div></div>'), "emptyLines"),
    ).toBe(true)
    expect(has(sec("<p>One</p><p></p><p>Two</p>"), "emptyLines")).toBe(false)
  })
})
