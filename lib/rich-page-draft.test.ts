// @vitest-environment happy-dom
import { Editor } from "@tiptap/core"
import { undo } from "@tiptap/pm/history"
import { NodeSelection } from "@tiptap/pm/state"
import { afterEach, describe, expect, it, vi } from "vitest"

import { missingAltCount } from "@/components/about/rich-page/alt"
import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import { formatServerClock, serverTime } from "@/components/about/rich-page/server-time"
import { normalizeAboutRichDraft } from "@/lib/about-normalize"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}

describe("draft payload", () => {
  it("normalizes the backend draft with safe defaults", () => {
    expect(normalizeAboutRichDraft({ data: undefined })).toMatchObject({
      richBodyCkb: "",
      richBodyKmr: "",
      revision: 0,
      richPublished: false,
      unpublishedChanges: false,
      versionId: null,
    })
    expect(
      normalizeAboutRichDraft({ richBodyCkb: "<p>a</p>", revision: "7", richPublished: true, unpublishedChanges: "true", versionId: 12 }),
    ).toMatchObject({ richBodyCkb: "<p>a</p>", revision: 7, richPublished: true, unpublishedChanges: true, versionId: 12 })
  })

  it("reads server timestamps as UTC (the server clock)", () => {
    expect(serverTime("2026-12-01 13:20:05")?.toISOString()).toBe("2026-12-01T13:20:05.000Z")
    expect(serverTime(null)).toBeNull()
    expect(serverTime("not a date")).toBeNull()
    expect(formatServerClock("2026-12-01 13:20:05")).toMatch(/^\d\d:\d\d$/)
  })
})

describe("alt text before publishing", () => {
  it("counts pictures without a description, except decorative ones", () => {
    const html = [
      '<p><span class="rc-img" data-layout="inline"><img src="/a.jpg" alt="Described"></span></p>',
      '<p><span class="rc-img" data-layout="inline"><img src="/b.jpg" alt=""></span></p>',
      '<p><span class="rc-img" data-layout="inline" data-decorative="true"><img src="/c.jpg" alt=""></span></p>',
      '<div class="rc-cards"><article class="rc-card"><div class="rc-card-media"><img src="/d.jpg" alt=" "></div></article>',
      '<article class="rc-card" data-decorative="true"><div class="rc-card-media"><img src="/e.jpg" alt=""></div></article></div>',
    ].join("")
    expect(missingAltCount(html)).toBe(2)
    expect(missingAltCount("")).toBe(0)
  })
})

describe("deleting blocks asks first and can be undone", () => {
  let editor: Editor | null = null
  afterEach(() => {
    editor?.destroy()
    editor = null
    vi.restoreAllMocks()
  })

  const make = () =>
    new Editor({
      element: document.createElement("div"),
      extensions: createRichPageEditorExtensions(hooks),
      content:
        '<section class="rc-sec"><div class="rc-sec-body"><p>before</p><p><span class="rc-img" data-layout="block" data-align="center" data-width="50"><img src="https://cdn.test/a.jpg" alt="A"></span></p><p>after</p></div></section>',
    })

  const imagePos = (ed: Editor) => {
    let pos = -1
    ed.state.doc.descendants((node, p) => {
      if (node.type.name === "pageImage") pos = p
      return pos < 0
    })
    return pos
  }

  const pressBackspace = (ed: Editor) =>
    ed.view.someProp("handleKeyDown", (f) =>
      f(ed.view, new KeyboardEvent("keydown", { key: "Backspace", bubbles: true })),
    )

  it("keeps the block when the admin cancels", () => {
    editor = make()
    const confirm = vi.fn(() => false)
    window.confirm = confirm
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, imagePos(editor))))

    expect(pressBackspace(editor)).toBe(true)
    expect(confirm).toHaveBeenCalledOnce()
    expect(imagePos(editor)).toBeGreaterThan(-1)
  })

  it("deletes after confirming, and undo brings it back", () => {
    editor = make()
    window.confirm = vi.fn(() => true)
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, imagePos(editor))))

    pressBackspace(editor)
    expect(imagePos(editor)).toBe(-1)
    expect(editor.getText()).toContain("before")

    undo(editor.view.state, editor.view.dispatch)
    expect(imagePos(editor)).toBeGreaterThan(-1)
  })

  it("leaves ordinary text deletion alone", () => {
    editor = make()
    const confirm = vi.fn(() => true)
    window.confirm = confirm
    editor.commands.setTextSelection(3)

    pressBackspace(editor)
    expect(confirm).not.toHaveBeenCalled()
  })
})
