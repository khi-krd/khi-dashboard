import { getSchema } from "@tiptap/core"
import { Node as PMNode } from "@tiptap/pm/model"
import { EditorState } from "@tiptap/pm/state"
import { describe, expect, it } from "vitest"

import { unfloatTr } from "@/components/about/rich-page/float"
import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"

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

const find = (state: EditorState, name: string) => {
  let out = -1
  state.doc.descendants((n, pos) => {
    if (out < 0 && n.type.name === name) out = pos
    return out < 0
  })
  return out
}

describe("floating items go back into the text flow", () => {
  it("a floating text box returns as an ordinary block in the same spot", () => {
    const state = stateOf([
      { type: "paragraph", content: [T("before")] },
      { type: "freeItem", attrs: { d: "31.5 44 36 0 2" }, content: [{ type: "textBox", attrs: { tbox: "outline" }, content: [{ type: "paragraph", content: [T("inside")] }] }] },
      { type: "paragraph", content: [T("after")] },
    ])
    const tr = unfloatTr(state, find(state, "freeItem"))
    expect(tr).not.toBeNull()
    const doc = state.apply(tr!).doc
    expect(find(state.apply(tr!), "freeItem")).toBe(-1)
    const section = doc.firstChild!
    expect(section.childCount).toBe(3)
    expect(section.child(1).type.name).toBe("textBox")
    expect(section.child(1).attrs.tbox).toBe("outline")
    expect(section.child(0).textContent + section.child(1).textContent + section.child(2).textContent).toBe("beforeinsideafter")
  })

  it("a floating picture gets roughly its page width back instead of filling the whole line", () => {
    const state = stateOf([
      { type: "freeItem", attrs: { d: "10 20 33 0 1" }, content: [{ type: "paragraph", content: [{ type: "pageImage", attrs: { src: "https://cdn.test/a.jpg", layout: "block", width: 100 } }] }] },
    ])
    const doc = state.apply(unfloatTr(state, find(state, "freeItem"))!).doc
    const img = doc.firstChild!.firstChild!.firstChild!
    expect(img.type.name).toBe("pageImage")
    expect(img.attrs.width).toBe(33)
  })

  it("refuses something that is not a floating item", () => {
    const state = stateOf([{ type: "paragraph", content: [T("x")] }])
    expect(unfloatTr(state, find(state, "paragraph"))).toBeNull()
  })
})
