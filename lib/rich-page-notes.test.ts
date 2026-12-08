import type { JSONContent } from "@tiptap/core"
import { generateHTML, generateJSON } from "@tiptap/html/server"
import { describe, expect, it } from "vitest"

import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import { DEFAULT_BLOCK_SETTINGS, normalizeBlockSettings, normalizeNote, NOTE_MAX } from "@/lib/rich-page/formats"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}
const ext = createRichPageEditorExtensions(hooks)
const text = (value: string): JSONContent => ({ type: "text", text: value })

describe("private notes (§16.8)", () => {
  it("cleans a note: one line, no control characters, capped", () => {
    expect(normalizeNote("  two   lines\nhere \u0007 ")).toBe("two lines here")
    expect(normalizeNote("   ")).toBeNull()
    expect(normalizeNote(42)).toBeNull()
    expect(normalizeNote("x".repeat(900))?.length).toBe(NOTE_MAX)
  })

  it("a block setting with only a note is still a block setting (and plain stays plain)", () => {
    const s = normalizeBlockSettings({ ...DEFAULT_BLOCK_SETTINGS, note: "check" })
    expect(s.note).toBe("check")
    expect(normalizeBlockSettings({}).note).toBeNull()
  })

  it("a paragraph's note survives the editor's save and load", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "pageSection",
          attrs: { note: "ask before changing" },
          content: [
            {
              type: "paragraph",
              attrs: { block: normalizeBlockSettings({ note: "verify the date" }) },
              content: [text("Hello")],
            },
          ],
        },
      ],
    }
    const html = generateHTML(doc, ext)
    expect(html).toContain('data-note="ask before changing"')
    expect(html).toContain('<p data-note="verify the date">Hello</p>')
    // Load it again: the same bytes come back, so nothing is lost on reopen.
    expect(generateHTML(generateJSON(html, ext), ext)).toBe(html)
  })

  it("a page without notes has no note markup at all", () => {
    const doc: JSONContent = { type: "doc", content: [{ type: "pageSection", content: [{ type: "paragraph", content: [text("x")] }] }] }
    expect(generateHTML(doc, ext)).not.toContain("data-note")
  })
})
