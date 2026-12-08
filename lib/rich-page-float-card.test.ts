// @vitest-environment happy-dom
import { Editor } from "@tiptap/core"
import { NodeSelection } from "@tiptap/pm/state"
import { afterEach, describe, expect, it } from "vitest"

import {
  createRichPageEditorExtensions,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import { freeItemContext } from "@/components/about/rich-page/free-items"
import { floatableAt, floatBlock, floatCard, floatImage } from "@/components/about/rich-page/float"

const hooks: RichPageEditorHooks = {
  uploadImage: async () => ({ src: "https://cdn.test/x.jpg" }),
  pickCardImage: () => {},
  pickMedia: () => {},
  uploadFile: async () => "",
  openLinkDialog: () => {},
}
const card = (t: string) =>
  `<article class="rc-card"><div class="rc-card-body"><h3 class="rc-card-title">${t}</h3><p class="rc-card-text">text ${t}</p></div></article>`

let editor: Editor | null = null
afterEach(() => {
  editor?.destroy()
  editor = null
})
const make = (group: string) => {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: createRichPageEditorExtensions(hooks),
    content: `<section class="rc-sec"><div class="rc-sec-body"><p>before</p>${group}<p>after</p></div></section>`,
  })
  return editor
}
const posOf = (ed: Editor, name: string, nth = 0) => {
  let seen = 0
  let out = -1
  ed.state.doc.descendants((n, pos) => {
    if (out < 0 && n.type.name === name && seen++ === nth) out = pos
    return out < 0
  })
  return out
}
const groups = (ed: Editor) => {
  const out: { columns: number; ratio: string; cards: number; floating: boolean }[] = []
  ed.state.doc.descendants((n, _pos, parent) => {
    if (n.type.name === "cardGroup") {
      out.push({ columns: Number(n.attrs.columns), ratio: String(n.attrs.ratio), cards: n.childCount, floating: parent?.type.name === "freeItem" })
    }
    return true
  })
  return out
}

describe("floating one card out of a row", () => {
  it("the cards that stay share the row again instead of leaving an empty column", () => {
    const ed = make(`<div class="rc-cards" data-columns="3" data-ratio="16:9">${card("A")}${card("B")}${card("C")}</div>`)
    expect(floatCard(ed.view, posOf(ed, "card", 1))).not.toBeNull()
    const [row, floated] = groups(ed)
    expect(row).toMatchObject({ cards: 2, columns: 2, floating: false })
    expect(floated).toMatchObject({ cards: 1, columns: 1, floating: true })
  })

  it("keeps the number of columns when the row is still full", () => {
    const ed = make(`<div class="rc-cards" data-columns="2">${card("A")}${card("B")}${card("C")}${card("D")}</div>`)
    floatCard(ed.view, posOf(ed, "card", 0))
    expect(groups(ed)[0]).toMatchObject({ cards: 3, columns: 2 })
  })

  it("the floating card keeps the row's look (picture ratio), not the defaults", () => {
    const ed = make(`<div class="rc-cards" data-columns="3" data-ratio="16:9" data-variant="shadow">${card("A")}${card("B")}${card("C")}</div>`)
    floatCard(ed.view, posOf(ed, "card", 2))
    const floated = groups(ed).find((g) => g.floating)
    expect(floated?.ratio).toBe("16:9")
    let variant = ""
    ed.state.doc.descendants((n, _p, parent) => {
      if (n.type.name === "cardGroup" && parent?.type.name === "freeItem") variant = String(n.attrs.variant)
    })
    expect(variant).toBe("shadow")
  })

  it("the card's words are not lost", () => {
    const ed = make(`<div class="rc-cards" data-columns="3">${card("A")}${card("B")}${card("C")}</div>`)
    const before = ed.state.doc.textContent
    floatCard(ed.view, posOf(ed, "card", 1))
    const after = ed.state.doc.textContent
    // The floated card moves behind its old row, so the order differs — but every word is still there.
    expect(after).toHaveLength(before.length)
    for (const t of ["A", "B", "C"]) expect(after).toContain(`${t}text ${t}`)
  })
})

/** Every freeItem in the document, and whether one sits inside another (never allowed). */
const items = (ed: Editor) => {
  let count = 0
  let nested = 0
  ed.state.doc.descendants((n, _pos, parent) => {
    if (n.type.name === "freeItem") {
      count++
      if (parent?.type.name === "freeItem") nested++
    }
    return true
  })
  return { count, nested }
}
const withBody = (body: string) => {
  editor?.destroy()
  editor = new Editor({
    element: document.createElement("div"),
    extensions: createRichPageEditorExtensions(hooks),
    content: `<section class="rc-sec"><div class="rc-sec-body">${body}</div></section>`,
  })
  return editor
}
const textOf = (ed: Editor) => ed.state.doc.textContent.replace(/\s/g, "")

describe("floating anything, from anywhere (\"full free space\")", () => {
  it("a block in a column floats out of it and the column keeps a place for its words", () => {
    const ed = withBody('<p>intro</p><div class="rc-cols" data-widths="50 50"><div class="rc-col"><p>left one</p><p>left two</p></div><div class="rc-col"><p>right</p></div></div><p>outro</p>')
    const before = textOf(ed)
    const at = posOf(ed, "paragraph", 1) // "left one"
    expect(floatBlock(ed.view, at)).not.toBeNull()
    expect(items(ed)).toEqual({ count: 1, nested: 0 })
    expect(textOf(ed)).toHaveLength(before.length)
    ed.state.doc.check()
    // The floating item is a direct child of the section, after the columns (phone reading order).
    const section = ed.state.doc.firstChild!
    const names: string[] = []
    section.forEach((c) => names.push(c.type.name))
    expect(names.indexOf("freeItem")).toBeGreaterThan(names.indexOf("columns"))
  })

  it("the only block of a column can float too — the column is left with an empty paragraph, not broken", () => {
    const ed = withBody('<div class="rc-cols" data-widths="50 50"><div class="rc-col"><p>alone</p></div><div class="rc-col"><p>right</p></div></div>')
    expect(floatBlock(ed.view, posOf(ed, "paragraph", 0))).not.toBeNull()
    expect(items(ed).count).toBe(1)
    ed.state.doc.check()
    expect(textOf(ed)).toContain("alone")
    expect(textOf(ed)).toContain("right")
  })

  it("a card of a floating group floats on its own — no floating item inside another one", () => {
    const ed = withBody(`<p>x</p><div class="rc-free-item" data-d="10 10 60 0 1"><div class="rc-cards" data-columns="3">${card("A")}${card("B")}${card("C")}</div></div>`)
    expect(floatCard(ed.view, posOf(ed, "card", 1))).not.toBeNull()
    expect(items(ed)).toEqual({ count: 2, nested: 0 })
    const g = groups(ed)
    expect(g.find((x) => x.cards === 2)).toBeDefined()
    expect(g.find((x) => x.cards === 1)).toBeDefined()
    ed.state.doc.check()
  })

  it("something that already floats on its own is left alone (and says so instead of failing)", () => {
    const ed = withBody('<div class="rc-free-item" data-d="10 10 40 0 1"><p>only</p></div>')
    const before = ed.state.doc.toJSON()
    const pos = floatBlock(ed.view, posOf(ed, "paragraph", 0))
    expect(pos).toBe(posOf(ed, "freeItem"))
    expect(ed.state.doc.toJSON()).toEqual(before)
  })

  it("a picture in a column floats out of it", () => {
    const ed = withBody('<div class="rc-cols" data-widths="50 50"><div class="rc-col"><p><span class="rc-img" data-layout="inline" data-width="50"><img src="https://cdn.test/a.jpg" alt="A" width="10" height="10"></span></p></div><div class="rc-col"><p>right</p></div></div>')
    expect(floatImage(ed.view, posOf(ed, "pageImage"))).not.toBeNull()
    expect(items(ed)).toEqual({ count: 1, nested: 0 })
    ed.state.doc.check()
  })

  it("for a part of a structure, the block around it is what floats (a table around its cell paragraph)", () => {
    const ed = withBody("<p>x</p><table><tbody><tr><td><p>cell</p></td></tr></tbody></table>")
    const cellParagraph = posOf(ed, "paragraph", 1)
    const at = floatableAt(ed.state.doc, cellParagraph)
    expect(at).not.toBeNull()
    expect(ed.state.doc.nodeAt(at!)?.type.name).toBe("table")
  })
})

describe("the selected floating item", () => {
  it("the item's bar also shows when the whole item is selected, not only when the caret is inside it", () => {
    const ed = withBody('<p>x</p><div class="rc-free-item" data-d="10 10 40 0 1 20"><p>inside</p></div>')
    const pos = posOf(ed, "freeItem")
    expect(freeItemContext(ed.state)).toBeNull() // caret not in it
    ed.view.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.state.doc, pos)))
    expect(freeItemContext(ed.state)?.pos).toBe(pos)
    expect(ed.state.doc.nodeAt(pos)?.attrs.d).toBe("10 10 40 0 1 20") // the height survives parsing
  })
})

