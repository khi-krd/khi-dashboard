import { getSchema } from "@tiptap/core"
import { Node as PMNode } from "@tiptap/pm/model"
import { EditorState, TextSelection } from "@tiptap/pm/state"
import { describe, expect, it } from "vitest"

import {
  createRichPageEditorExtensions,
  selectWithinTr,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import { grabsWhole, widthOnly } from "@/components/about/rich-page/free-items"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}
const schema = getSchema(createRichPageEditorExtensions(hooks))
const T = (text: string) => ({ type: "text", text })

const stateOf = (content: unknown[]) =>
  EditorState.create({
    doc: PMNode.fromJSON(schema, { type: "doc", content: [{ type: "pageSection", content }] }),
  })

/** The position just after the first character of `text`. */
const caretIn = (state: EditorState, text: string) => {
  let at = -1
  state.doc.descendants((n, pos) => {
    if (at < 0 && n.isText && n.text?.includes(text)) at = pos + n.text.indexOf(text) + 1
    return at < 0
  })
  if (at < 0) throw new Error(`no text ${text}`)
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)))
}
const selectedText = (state: EditorState) => state.doc.textBetween(state.selection.from, state.selection.to, " | ")

const box = (text: string) => ({
  type: "textBox",
  attrs: { tbox: "plain" },
  content: [{ type: "paragraph", content: [T(text)] }, { type: "paragraph", content: [T("second line")] }],
})
const page = [
  { type: "paragraph", content: [T("before the box")] },
  { type: "freeItem", attrs: { d: "10 10 40 0 2" }, content: [box("inside the box")] },
  { type: "paragraph", content: [T("after the box")] },
]

describe("Ctrl/Cmd+A inside a box selects that box's text first", () => {
  it("selects only the floating text box the caret is in", () => {
    const state = caretIn(stateOf(page), "inside")
    const tr = selectWithinTr(state)
    expect(tr).not.toBeNull()
    const next = state.apply(tr!)
    expect(selectedText(next)).toBe("inside the box | second line")
  })

  it("widens to the whole page when the box is already all selected", () => {
    const state = caretIn(stateOf(page), "inside")
    const inBox = state.apply(selectWithinTr(state)!)
    // Nothing narrower than the page is left: the editor's own select-all takes over.
    expect(selectWithinTr(inBox)).toBeNull()
  })

  it("does nothing special in ordinary page text", () => {
    const state = caretIn(stateOf(page), "before")
    expect(selectWithinTr(state)).toBeNull()
  })

  it("works for a text box in the text flow too", () => {
    const state = caretIn(stateOf([{ type: "paragraph", content: [T("plain")] }, box("framed words")]), "framed")
    const next = state.apply(selectWithinTr(state)!)
    expect(selectedText(next)).toBe("framed words | second line")
  })

  it("a card: its title and text first, then the floating item around it", () => {
    const card = {
      type: "cardGroup",
      content: [
        {
          type: "card",
          content: [
            { type: "cardTitle", content: [T("Library")] },
            { type: "cardText", content: [T("Reading hall and books")] },
          ],
        },
      ],
    }
    const state = caretIn(stateOf([{ type: "freeItem", attrs: { d: "10 10 40 0 2" }, content: [card] }]), "Reading")
    const next = state.apply(selectWithinTr(state)!)
    expect(selectedText(next)).toBe("Library | Reading hall and books")
    // The item holds just this card: all of it is selected already, so the page is next.
    expect(selectWithinTr(next)).toBeNull()
  })
})

describe("what a floating item lets you do with the pointer", () => {
  const item = (content: unknown) => PMNode.fromJSON(schema, { type: "freeItem", attrs: { d: "10 10 40 0 2" }, content: [content] })
  it("a card or a picture is grabbed anywhere on its face; a text box only from its ring", () => {
    const card = { type: "cardGroup", content: [{ type: "card", content: [{ type: "cardTitle", content: [T("A")] }, { type: "cardText", content: [T("b")] }] }] }
    const picture = { type: "paragraph", content: [{ type: "pageImage", attrs: { src: "https://cdn.test/x.jpg", alt: "x" } }] }
    expect(grabsWhole(item(card))).toBe(true)
    expect(grabsWhole(item(picture))).toBe(true)
    expect(grabsWhole(item(box("words")))).toBe(false)
  })
  it("a card group resizes in height too (its box is stored with a height), a picture keeps its proportions", () => {
    const card = { type: "cardGroup", content: [{ type: "card", content: [{ type: "cardTitle", content: [T("A")] }, { type: "cardText", content: [T("b")] }] }] }
    const picture = { type: "paragraph", content: [{ type: "pageImage", attrs: { src: "https://cdn.test/x.jpg", alt: "x" } }] }
    // The node view hides the top/bottom handles of width-only items (data-rc-wonly).
    expect(widthOnly(item(card))).toBe(false)
    expect(widthOnly(item(box("words")))).toBe(false)
    expect(widthOnly(item(picture))).toBe(true)
  })
})
