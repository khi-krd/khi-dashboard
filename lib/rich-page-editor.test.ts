import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { JSONContent } from "@tiptap/core"
import { generateHTML, generateJSON } from "@tiptap/html/server"
import { describe, expect, it } from "vitest"

import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import { createRichPageExtensions, IMAGE_LAYOUTS } from "@/lib/rich-page/schema"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}
/** The About designer's editor (node views, placeholder, paste, keys). */
const editorExtensions = createRichPageEditorExtensions(hooks)
/** The website's schema (lib/rich-page is the website's file, byte for byte). */
const siteExtensions = createRichPageExtensions()

const text = (value: string): JSONContent => ({ type: "text", text: value })
const doc: JSONContent = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2, textAlign: "center" }, content: [text("H2")] },
    ...IMAGE_LAYOUTS.map((layout) => ({
      type: "paragraph",
      content: [
        {
          type: "pageImage",
          attrs: { src: "https://cdn.test/a.jpg", alt: "A", layout, width: 40, x: 10, y: 5, opacity: 60, rounded: true, mobile: "keep", caption: "c" },
        },
        text(layout),
      ],
    })),
    { type: "videoEmbed", attrs: { provider: "youtube", id: "LFo3Zt6RAzU", title: "Intro" } },
    {
      type: "cardGroup",
      attrs: { columns: 2, image: "side", variant: "shadow", ratio: "1:1" },
      content: [
        {
          type: "card",
          attrs: { src: "https://cdn.test/c.jpg", alt: "C", href: "/services#4", newTab: true },
          content: [
            { type: "cardTitle", content: [text("Title")] },
            { type: "cardText", content: [{ type: "text", text: "b", marks: [{ type: "bold" }] }] },
          ],
        },
      ],
    },
  ],
}

describe("About designer schema", () => {
  it("stores exactly the HTML the website renders", () => {
    expect(generateHTML(doc, editorExtensions)).toBe(generateHTML(doc, siteExtensions))
  })

  it.each(["about-ckb.html", "about-ku.html"])(
    "loads the migrated %s without changing a byte",
    (name) => {
      const html = readFileSync(join(import.meta.dirname, "__fixtures__", name), "utf8")
      expect(generateHTML(generateJSON(html, editorExtensions), editorExtensions)).toBe(html)
    },
  )
})
