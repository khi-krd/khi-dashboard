// @vitest-environment happy-dom
import { Editor } from "@tiptap/core"
import { generateHTML, generateJSON } from "@tiptap/html/server"
import { undo } from "@tiptap/pm/history"
import { NodeSelection, TextSelection } from "@tiptap/pm/state"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import {
  columnsContext,
  insertColumns,
  insertSpacer,
  setColumnCount,
  setColumnsAttrs,
  unwrapColumns,
} from "@/components/about/rich-page/layout-blocks"
import { createRichPageExtensions } from "@/lib/rich-page/schema"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}
const site = createRichPageExtensions()
const SECTION = (body: string) => `<section class="rc-sec"><div class="rc-sec-body">${body}</div></section>`

let editor: Editor | null = null
afterEach(() => {
  editor?.destroy()
  editor = null
})
const make = (body: string) => {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: createRichPageEditorExtensions(hooks),
    content: SECTION(body),
  })
  return editor
}
/** Caret at the end of the paragraph containing `text`. */
const caretIn = (ed: Editor, text: string) => {
  let at = -1
  ed.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent.includes(text)) at = pos + node.nodeSize - 1
    return at < 0
  })
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, at)))
}
const words = (ed: Editor) => ed.getText({ blockSeparator: " " }).split(/\s+/).filter(Boolean)

describe("columns and spacers in the designer", () => {
  it("stores exactly what the website's schema renders", () => {
    const ed = make(
      '<div class="rc-cols" data-widths="30 70" data-stack="reverse"><div class="rc-col"><p>a</p></div><div class="rc-col"><p>b</p><div class="rc-spacer" data-h="2.5"></div></div></div>',
    )
    const html = ed.getHTML()
    expect(html).toContain(
      '<div class="rc-cols" data-widths="30 70" data-stack="reverse" style="--cols: 30fr 70fr;">',
    )
    expect(html).toContain('<div class="rc-spacer" data-h="2.5" aria-hidden="true" style="--h: 2.5rem;"></div>')
    expect(generateHTML(generateJSON(html, site), site)).toBe(html)
  })

  it("inserts columns after the block holding the caret, caret in the first column", () => {
    const ed = make("<p>intro</p><p>after</p>")
    caretIn(ed, "intro")
    insertColumns(ed, 3)
    const html = ed.getHTML()
    expect(html.indexOf("intro")).toBeLessThan(html.indexOf("rc-cols"))
    expect(html.indexOf("rc-cols")).toBeLessThan(html.indexOf("after"))
    expect(html).toContain('data-widths="33.3 33.3 33.4"')
    expect(columnsContext(ed.state)?.index).toBe(0)
  })

  it("replaces an empty paragraph, and never nests columns", () => {
    const ed = make("<p>x</p><p></p>")
    ed.commands.setTextSelection(ed.state.doc.content.size - 3)
    insertColumns(ed, 2)
    expect(ed.getHTML()).not.toContain("<p></p><div")
    insertColumns(ed, 2) // caret is inside the first column now
    const html = ed.getHTML()
    expect(html.match(/class="rc-cols"/g)).toHaveLength(2)
    expect(html).not.toMatch(/class="rc-col"><div class="rc-cols"/)
  })

  it("fewer columns moves their content into the last kept one — nothing is lost", () => {
    const ed = make(
      '<div class="rc-cols"><div class="rc-col"><p>one</p></div><div class="rc-col"><p>two</p></div><div class="rc-col"><p>three</p></div></div>',
    )
    caretIn(ed, "one")
    setColumnCount(ed.view, columnsContext(ed.state)!, 2)
    const html = ed.getHTML()
    expect(html).toContain('data-widths="50 50"')
    expect(html).toContain('<div class="rc-col"><p>two</p><p>three</p></div>')
    expect(words(ed)).toEqual(["one", "two", "three"])

    undo(ed.view.state, ed.view.dispatch)
    expect(ed.getHTML().match(/class="rc-col"/g)).toHaveLength(3)
  })

  it("more columns adds empty ones; widths and phone order are settings", () => {
    const ed = make('<div class="rc-cols"><div class="rc-col"><p>a</p></div><div class="rc-col"><p>b</p></div></div>')
    caretIn(ed, "a")
    setColumnCount(ed.view, columnsContext(ed.state)!, 4)
    expect(ed.getHTML()).toContain('data-widths="25 25 25 25"')
    setColumnsAttrs(ed.view, columnsContext(ed.state)!, { widths: [10, 20, 30, 40], stack: "reverse" })
    expect(ed.getHTML()).toContain('data-widths="10 20 30 40" data-stack="reverse" style="--cols: 10fr 20fr 30fr 40fr;"')
  })

  it("removing the columns layout keeps every block in order", () => {
    const ed = make(
      '<p>before</p><div class="rc-cols"><div class="rc-col"><p>left</p><ul><li><p>item</p></li></ul></div><div class="rc-col"><p>right</p></div></div>',
    )
    caretIn(ed, "left")
    unwrapColumns(ed.view, columnsContext(ed.state)!)
    const html = ed.getHTML()
    expect(html).not.toContain("rc-cols")
    expect(words(ed)).toEqual(["before", "left", "item", "right"])
  })

  it("inserts a spacer after the current block and asks before deleting it", () => {
    const ed = make("<p>top</p><p>bottom</p>")
    caretIn(ed, "top")
    insertSpacer(ed)
    expect(ed.getHTML()).toContain('<p>top</p><div class="rc-spacer" data-h="3"')
    expect(ed.state.selection).toBeInstanceOf(NodeSelection)

    const confirm = vi.fn(() => false)
    window.confirm = confirm
    ed.view.someProp("handleKeyDown", (f) => f(ed.view, new KeyboardEvent("keydown", { key: "Backspace" })))
    expect(confirm).toHaveBeenCalled()
    expect(ed.getHTML()).toContain("rc-spacer")
  })
})
