import type { JSONContent } from "@tiptap/core"
import { getSchema } from "@tiptap/core"
import { generateHTML, generateJSON } from "@tiptap/html/server"
import { describe, expect, it } from "vitest"

import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import { EXTRA_BLOCK_KINDS, extraSkeleton } from "@/lib/rich-page/extras"
import { createRichPageExtensions } from "@/lib/rich-page/schema"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}
const editorExt = createRichPageEditorExtensions(hooks)
const siteExt = createRichPageExtensions()
const schema = getSchema(siteExt)

const text = (t: string): JSONContent => ({ type: "text", text: t })
const node = (type: string, attrs: Record<string, unknown> | null, ...content: JSONContent[]): JSONContent => ({
  type,
  ...(attrs ? { attrs } : {}),
  ...(content.length ? { content } : {}),
})
const para = (t: string): JSONContent => node("paragraph", null, text(t))

const doc: JSONContent = node(
  "doc",
  null,
  node(
    "pageSection",
    {},
    node("readMore", { open: true }, node("readMoreSum", null, text("MORE")), node("readMoreBody", null, para("body"))),
    node("stepsBlock", { numbers: false }, node("stepItem", { icon: "star" }, node("stepTitle", null, text("T")), node("stepText", null, text("x")))),
    node("barsBlock", null, node("barItem", { value: 72 }, text("BAR"))),
    node("flipGrid", { cols: 4 }, node("flipCard", null, node("flipFront", null, para("f")), node("flipBack", null, para("b")))),
    node("marquee", { speed: "slow", pause: false }, node("marqueeItem", null, text("M"))),
    node("bentoGrid", { cols: 4 }, node("bentoCell", { c: 3, r: 2, look: "brand" }, para("c"))),
    node("tabsBlock", { look: "pills" }, node("tabItem", null, node("tabTitle", null, text("A")), node("tabBody", null, para("p")))),
  ),
)

describe("extra blocks in the About designer", () => {
  it("every Insert-panel skeleton is a valid, empty block (never sample text)", () => {
    for (const kind of EXTRA_BLOCK_KINDS) {
      const n = extraSkeleton(schema, kind)
      expect(n, kind).not.toBeNull()
      n?.check()
      expect(n?.textContent, `${kind} must not carry sample text`).toBe("")
    }
  })

  it("the editor stores exactly the HTML the website renders", () => {
    expect(generateHTML(doc, editorExt)).toBe(generateHTML(doc, siteExt))
  })

  it("survives save and reload unchanged, with every value kept", () => {
    const html = generateHTML(doc, editorExt)
    expect(generateHTML(generateJSON(html, editorExt), editorExt)).toBe(html)
    expect(html).toContain('data-open="true"')
    expect(html).toContain('data-numbers="false"')
    expect(html).toContain('data-icon="star"')
    expect(html).toContain('data-value="72"')
    expect(html).toContain("--v: 72%;")
    expect(html).toContain('data-cols="4"')
    expect(html).toContain('data-speed="slow"')
    expect(html).toContain('data-pause="false"')
    expect(html).toContain('data-c="3"')
    expect(html).toContain('data-r="2"')
    expect(html).toContain('data-look="brand"')
    expect(html).toContain('data-look="pills"')
  })

  it("clamps what a hand-edited document could carry", () => {
    const bad = generateHTML(
      node(
        "doc",
        null,
        node("pageSection", {}, node("barsBlock", null, node("barItem", { value: 9999 }, text("x"))), node("bentoGrid", { cols: 9 }, node("bentoCell", { c: 99, r: 99, look: "evil" }, para("c")))),
      ),
      editorExt,
    )
    expect(bad).toContain('data-value="100"')
    expect(bad).not.toContain('data-cols="9"')
    expect(bad).toContain('data-c="3"')
    expect(bad).toContain('data-r="2"')
    expect(bad).not.toContain("evil")
  })

  it("contact block and QR code round-trip with every value, in both schemas", () => {
    const d: JSONContent = node(
      "doc",
      null,
      node(
        "pageSection",
        {},
        node("contactBlock", {
          address: "12 Library Street",
          phone: "+964 750 123 4567",
          email: "info@example.org",
          wa: "9647501234567",
          waText: "Hello",
          hours: { sat: "09:00-17:00", sun: "closed", mon: "", tue: "", wed: "", thu: "", fri: "" },
        }),
        node("qrBlock", { kind: "whatsapp", value: "9647501234567", size: "l", label: "Scan" }),
      ),
    )
    const html = generateHTML(d, editorExt)
    expect(html).toBe(generateHTML(d, siteExt))
    expect(generateHTML(generateJSON(html, editorExt), editorExt)).toBe(html)
    expect(html).toContain('data-phone="+964 750 123 4567"')
    expect(html).toContain('data-h-sun="closed"')
    expect(html).toContain('data-kind="whatsapp"')
    expect(html).toContain('data-size="l"')
    // Placeholders only: nothing drawn is stored.
    expect(html).not.toContain("<svg")
    expect(html).not.toContain("<table")
  })

  it("an empty contact block or QR stores nothing but its class", () => {
    const html = generateHTML(
      node("doc", null, node("pageSection", {}, node("contactBlock", null), node("qrBlock", null))),
      editorExt,
    )
    expect(html).toContain('<div class="rc-contact"></div>')
    expect(html).toContain('<div class="rc-qr" data-kind="page"></div>')
  })

  it("before/after, audio and PDF round-trip with every value, in both schemas", () => {
    const d: JSONContent = node(
      "doc",
      null,
      node(
        "pageSection",
        {},
        node("beforeAfter", {
          before: "https://cdn.example/b.jpg",
          after: "https://cdn.example/a.jpg",
          altBefore: "old",
          altAfter: "new",
          pos: 30,
        }),
        node("audioBlock", { src: "https://cdn.example/m.mp3", title: "Message" }),
        node("pdfBlock", { src: "https://cdn.example/p.pdf", title: "Profile", vh: 90 }),
      ),
    )
    const html = generateHTML(d, editorExt)
    expect(html).toBe(generateHTML(d, siteExt))
    expect(generateHTML(generateJSON(html, editorExt), editorExt)).toBe(html)
    expect(html).toContain('data-pos="30"')
    expect(html).toContain('data-alt-b="old"')
    expect(html).toContain('data-vh="90"')
    expect(html).not.toContain("<audio")
    expect(html).not.toContain("<iframe")
  })

  it("refuses unsafe media addresses in all three", () => {
    const html = generateHTML(
      node(
        "doc",
        null,
        node(
          "pageSection",
          {},
          node("beforeAfter", { before: "javascript:alert(1)", after: "https://cdn.example/a.jpg" }),
          node("audioBlock", { src: "data:audio/mp3;base64,AAAA" }),
          node("pdfBlock", { src: "//evil.example/x.pdf" }),
        ),
      ),
      editorExt,
    )
    expect(html).not.toContain("javascript:")
    expect(html).not.toContain("data:audio")
    expect(html).not.toContain("evil.example")
  })

  it("an image keeps its shape mask and filters through save and reload", () => {
    const d: JSONContent = node(
      "doc",
      null,
      node(
        "pageSection",
        {},
        node("paragraph", null, node("pageImage", { src: "https://cdn.example/a.jpg", alt: "A", mask: "blob", fb: 130, fc: 80, fs: 0, fg: 100, fbl: 4 })),
      ),
    )
    const html = generateHTML(d, editorExt)
    expect(html).toBe(generateHTML(d, siteExt))
    expect(generateHTML(generateJSON(html, editorExt), editorExt)).toBe(html)
    for (const part of ['data-mask="blob"', 'data-fb="130"', 'data-fc="80"', 'data-fs="0"', 'data-fg="100"', 'data-fbl="4"', "--fb: 1.3;", "--fs: 0;", "--fbl: 4px;"]) {
      expect(html, part).toContain(part)
    }
  })

  it("a footnote stores only its note as data, and survives save and reload", () => {
    const d: JSONContent = node(
      "doc",
      null,
      node(
        "pageSection",
        {},
        node("paragraph", null, text("A claim"), node("footnote", { text: "Source: archive box A" }), text(" goes on.")),
      ),
    )
    const html = generateHTML(d, editorExt)
    expect(html).toBe(generateHTML(d, siteExt))
    expect(html).toContain('<sup class="rc-fn" data-fn="Source: archive box A"></sup>')
    expect(generateHTML(generateJSON(html, editorExt), editorExt)).toBe(html)
    // The superscript MARK still works next to it (they share the <sup> tag).
    const sup = generateHTML(
      node("doc", null, node("pageSection", {}, node("paragraph", null, { type: "text", text: "2", marks: [{ type: "superscript" }] }))),
      editorExt,
    )
    expect(sup).toContain("<sup>2</sup>")
    expect(generateHTML(generateJSON(sup, editorExt), editorExt)).toBe(sup)
  })

  it("a snippet stores only its id (the text lives in the settings), and a bad id never survives", () => {
    const d: JSONContent = node(
      "doc",
      null,
      node("pageSection", {}, node("paragraph", null, text("Call "), node("snippet", { id: "phone" }), text("."))),
    )
    const html = generateHTML(d, editorExt)
    expect(html).toBe(generateHTML(d, siteExt))
    expect(html).toContain('<span class="rc-snip" data-id="phone"></span>')
    expect(generateHTML(generateJSON(html, editorExt), editorExt)).toBe(html)
    const bad = generateJSON('<p>x<span class="rc-snip" data-id="Bad Id"></span>y</p>', editorExt)
    expect(JSON.stringify(bad)).not.toContain("snippet")
  })
})
