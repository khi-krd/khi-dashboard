import type { Node as PMNode } from "@tiptap/pm/model"
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import {
  DEFAULT_CARD_GROUP,
  DEFAULT_FREE_ITEM,
  DEFAULT_TEXT_BOX,
  freeBoxToString,
  normalizeFreeItemAttrs,
  normalizeImageAttrs,
  normalizeSectionAttrs,
  parseFreeBox,
  type FreeBox,
} from "@/lib/rich-page/schema"
import { keepInside } from "@/lib/rich-page-section-fit"

const S = NS.richPage.float

/**
 * "Float" = take a block out of the text flow and place it anywhere on the
 * page, like Word's "Fixed position on page / In front of text". The block is
 * wrapped in a `freeItem` in the same document spot (so mobile still stacks it
 * in reading order) and positioned in % of its section. Nothing else changes.
 */

export type SectionRef = { pos: number; node: PMNode; dom: HTMLElement; free: boolean }

/** The section that holds document position `pos`. */
export function sectionAt(view: EditorView, pos: number): SectionRef | null {
  const $p = view.state.doc.resolve(Math.min(Math.max(pos, 0), view.state.doc.content.size))
  for (let d = $p.depth; d >= 1; d--) {
    const node = $p.node(d)
    if (node.type.name !== "pageSection") continue
    const at = $p.before(d)
    const dom = view.nodeDOM(at)
    if (!(dom instanceof HTMLElement)) return null
    return { pos: at, node, dom, free: normalizeSectionAttrs(node.attrs).kind === "free" }
  }
  return null
}

/** The box that item percentages are measured against (what CSS positions them in). */
export function hostOf(section: SectionRef): HTMLElement {
  if (section.free) return section.dom.querySelector<HTMLElement>(":scope > .rc-sec-body") ?? section.dom
  return section.dom
}

const r2 = (n: number) => Math.round(n * 100) / 100
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** A screen rectangle expressed as a free box inside `host` (RTL-aware: x is the inline-start offset). */
export function boxFromRect(rect: DOMRect, host: HTMLElement, z = 1): FreeBox {
  const h = host.getBoundingClientRect()
  const rtl = getComputedStyle(host).direction === "rtl"
  const w = h.width || 1
  const hh = h.height || 1
  return {
    x: clamp(r2(((rtl ? h.right - rect.right : rect.left - h.left) / w) * 100), -50, 150),
    y: clamp(r2(((rect.top - h.top) / hh) * 100), -50, 400),
    w: clamp(r2((rect.width / w) * 100), 5, 100),
    r: 0,
    z,
    h: 0,
  }
}

/** The next layer above everything already floating in this section. */
function topLayer(section: SectionRef): number {
  let z = 0
  section.node.descendants((n) => {
    if (n.type.name !== "freeItem") return true
    const box = parseFreeBox(normalizeFreeItemAttrs(n.attrs).d)
    if (box) z = Math.max(z, box.z)
    return false
  })
  return clamp(z + 1, 1, 50)
}

function freeItemOf(view: EditorView, box: FreeBox, content: PMNode | PMNode[]) {
  return view.state.schema.nodes.freeItem.create(
    { ...DEFAULT_FREE_ITEM, d: freeBoxToString(box) },
    content,
  )
}

/** Put the caret inside the floating item at `pos` so its toolbar opens. */
function focusItem(view: EditorView, tr: Transaction, pos: number) {
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)))
  } catch {
    // keep the selection the transaction already has
  }
  view.dispatch(tr.scrollIntoView())
  view.focus()
}

/**
 * Taking a block out of the flow shortens its section, and `y` is a % of the section's height —
 * so right after floating, re-measure and keep the item exactly where it was on screen.
 * (Not a history step of its own: undo takes back the floating and this nudge together.)
 */
function keepScreenTop(view: EditorView, itemPos: number, top: number) {
  const dom = view.nodeDOM(itemPos)
  const section = sectionAt(view, itemPos)
  const item = view.state.doc.nodeAt(itemPos)
  if (!(dom instanceof HTMLElement) || !section || !item) return
  const h = hostOf(section).getBoundingClientRect()
  if (!h.height) return
  const y = clamp(r2(((top - h.top) / h.height) * 100), -50, 400)
  const a = normalizeFreeItemAttrs(item.attrs)
  const box = parseFreeBox(a.d)
  if (!box || Math.abs(box.y - y) < 0.05) return
  view.dispatch(
    view.state.tr
      .setNodeMarkup(itemPos, undefined, { ...item.attrs, d: freeBoxToString({ ...box, y }) })
      .setMeta("addToHistory", false),
  )
}

const refuse = () => {
  toast.error(S.cannot)
  return null
}

/** Tell the admin the thing is already free (nothing to do), instead of calling it an error. */
const alreadyFree = (pos: number) => {
  toast(S.already)
  return pos
}

/** True for a node that can become (part of) a floating item: a block of the page, not a layout part. */
export function canFloat(node: PMNode): boolean {
  if (node.type.name === "freeItem" || node.type.name === "pageSection") return false
  return node.isBlock && (node.type.spec.group ?? "").split(" ").includes("block")
}

const LAYOUT_PARENTS = new Set(["pageSection", "column", "freeItem"])

/**
 * The block to float for whatever is at `pos`: itself when it sits directly in a section / column /
 * floating item, otherwise the block around it that does (a table around a cell, the tabs around a
 * tab's paragraph) — so a part of a structure never gets torn out of it. Null when there is none.
 */
export function floatableAt(doc: PMNode, pos: number): number | null {
  const $p = doc.resolve(pos)
  const self = doc.nodeAt(pos)
  if (self && LAYOUT_PARENTS.has($p.parent.type.name) && canFloat(self)) return pos
  for (let d = $p.depth; d >= 1; d--) {
    if (LAYOUT_PARENTS.has($p.node(d - 1).type.name) && canFloat($p.node(d))) return $p.before(d)
  }
  return null
}

/**
 * Where a new floating item goes so that it is a direct child of its section: right after the section's
 * child that holds the node at `pos` (a column's block, a card of a floating group…). The document
 * order is the reading order on a phone.
 */
function afterSectionChild(doc: PMNode, pos: number, node: PMNode): number | null {
  const $p = doc.resolve(pos)
  if ($p.parent.type.name === "pageSection") return pos + node.nodeSize
  for (let d = $p.depth; d >= 1; d--) {
    if ($p.node(d - 1).type.name === "pageSection") return $p.after(d)
  }
  return null
}

/**
 * Take a node out of where it was without breaking its container: a column, a list item or a floating
 * item that would be left empty keeps an empty paragraph.
 */
function takeOut(tr: Transaction, pos: number, node: PMNode): boolean {
  const $f = tr.doc.resolve(pos)
  const index = $f.index()
  if ($f.parent.canReplace(index, index + 1)) {
    tr.delete(pos, pos + node.nodeSize)
    return true
  }
  const empty = tr.doc.type.schema.nodes.paragraph.createAndFill()
  if (empty && $f.parent.canReplaceWith(index, index + 1, empty.type)) {
    tr.replaceWith(pos, pos + node.nodeSize, empty)
    return true
  }
  return false
}

/**
 * Float something that sits inside another container (a column, a floating item, a list…): it leaves
 * through `remove` and arrives as a new floating item directly in the section, after the child it left.
 */
function liftOut(view: EditorView, at: number, remove: (tr: Transaction) => boolean, item: PMNode, top: number): number | null {
  const tr = view.state.tr
  try {
    if (!remove(tr)) return refuse()
    const insertAt = tr.mapping.map(at)
    tr.insert(insertAt, item)
    tr.doc.check() // never leave the page in a shape the schema refuses
    focusItem(view, tr, insertAt)
    keepScreenTop(view, insertAt, top)
    return insertAt
  } catch {
    return refuse()
  }
}

/**
 * Float the block at `blockPos` — a direct child of a section, or one that sits in a column, in
 * another floating item, in a text box…: Word's "in front of text", for everything. Returns the new
 * item's position.
 */
export function floatBlock(view: EditorView, blockPos: number): number | null {
  const node = view.state.doc.nodeAt(blockPos)
  if (!node) return null
  if (node.type.name === "card") return floatCard(view, blockPos)
  const $b = view.state.doc.resolve(blockPos)
  // Already floating — on its own, or as the only thing in its floating item.
  if (node.type.name === "freeItem") return alreadyFree(blockPos)
  if ($b.parent.type.name === "freeItem" && $b.parent.childCount === 1) return alreadyFree($b.before())
  if (!canFloat(node)) return refuse()
  const dom = view.nodeDOM(blockPos)
  const section = sectionAt(view, blockPos)
  if (!(dom instanceof HTMLElement) || !section) return null
  const rect = dom.getBoundingClientRect()
  const box = boxFromRect(rect, hostOf(section), topLayer(section))
  const item = freeItemOf(view, box, node)
  if ($b.parent.type.name !== "pageSection") {
    const at = afterSectionChild(view.state.doc, blockPos, node)
    return at == null ? refuse() : liftOut(view, at, (tr) => takeOut(tr, blockPos, node), item, rect.top)
  }
  try {
    const tr = view.state.tr.replaceWith(blockPos, blockPos + node.nodeSize, item)
    focusItem(view, tr, blockPos)
    keepScreenTop(view, blockPos, rect.top)
    return blockPos
  } catch {
    return refuse()
  }
}

/** Float one image (an inline atom inside a paragraph). */
export function floatImage(view: EditorView, imagePos: number): number | null {
  const image = view.state.doc.nodeAt(imagePos)
  if (!image || image.type.name !== "pageImage") return null
  const dom = view.nodeDOM(imagePos)
  const section = sectionAt(view, imagePos)
  if (!(dom instanceof HTMLElement) || !section) return null
  const $i = view.state.doc.resolve(imagePos)
  const paragraph = $i.parent
  const paragraphPos = $i.before()
  const $para = view.state.doc.resolve(paragraphPos)
  const direct = $para.parent.type.name === "pageSection"
  // The only thing in its floating item: it floats already.
  if ($para.parent.type.name === "freeItem" && $para.parent.childCount === 1 && paragraph.childCount === 1) {
    return alreadyFree($para.before())
  }
  const rect = dom.getBoundingClientRect()
  const box = boxFromRect(rect, hostOf(section), topLayer(section))
  // Inside the item the picture fills the box (the item's width is the picture's width).
  const attrs = normalizeImageAttrs({ ...image.attrs, layout: "block", width: 100, align: "center", x: 0, y: 0 })
  const placed = image.type.create(attrs)
  const schema = view.state.schema
  if (!direct) {
    // In a column, a list, a text box or another floating item: it leaves for a floating item of its own.
    const at = afterSectionChild(view.state.doc, paragraphPos, paragraph)
    if (at == null) return refuse()
    if (paragraph.childCount === 1) {
      const item = freeItemOf(view, box, schema.nodes.paragraph.create(paragraph.attrs, placed))
      return liftOut(view, at, (tr) => takeOut(tr, paragraphPos, paragraph), item, rect.top)
    }
    const item = freeItemOf(view, box, schema.nodes.paragraph.create(null, placed))
    return liftOut(view, at, (tr) => (tr.delete(imagePos, imagePos + image.nodeSize), true), item, rect.top)
  }
  try {
    const tr = view.state.tr
    if (paragraph.childCount === 1) {
      // The paragraph holds only the picture: it becomes the floating item.
      const item = freeItemOf(view, box, schema.nodes.paragraph.create(paragraph.attrs, placed))
      tr.replaceWith(paragraphPos, paragraphPos + paragraph.nodeSize, item)
      focusItem(view, tr, paragraphPos)
      keepScreenTop(view, paragraphPos, rect.top)
      return paragraphPos
    }
    // Text around it stays; the picture moves into a new item right after the paragraph.
    const item = freeItemOf(view, box, schema.nodes.paragraph.create(null, placed))
    tr.delete(imagePos, imagePos + image.nodeSize)
    const after = tr.mapping.map(paragraphPos + paragraph.nodeSize)
    tr.insert(after, item)
    focusItem(view, tr, after)
    keepScreenTop(view, after, rect.top)
    return after
  } catch {
    return refuse()
  }
}

/** Float one card: it leaves its group and becomes a one-card group that can sit anywhere. */
export function floatCard(view: EditorView, cardPos: number): number | null {
  const card = view.state.doc.nodeAt(cardPos)
  if (!card || card.type.name !== "card") return null
  const $c = view.state.doc.resolve(cardPos)
  const group = $c.parent
  const groupPos = $c.before()
  if (group.type.name !== "cardGroup") return null
  if (group.childCount === 1) return floatBlock(view, groupPos)
  const dom = view.nodeDOM(cardPos)
  const section = sectionAt(view, cardPos)
  if (!(dom instanceof HTMLElement) || !section) return null
  // The group may itself be floating (or sit in a column): the card still leaves it as an item of its own,
  // directly in the section.
  const afterGroup = afterSectionChild(view.state.doc, groupPos, group)
  if (afterGroup == null) return refuse()
  const cardRect = dom.getBoundingClientRect()
  const box = boxFromRect(cardRect, hostOf(section), topLayer(section))
  const schema = view.state.schema
  try {
    // The card keeps the group's look (picture ratio, frame, hover) as a one-column group.
    const single = schema.nodes.cardGroup.create({ ...DEFAULT_CARD_GROUP, ...group.attrs, columns: 1, layout: "grid" }, card)
    const item = freeItemOf(view, box, single)
    const tr = view.state.tr.delete(cardPos, cardPos + card.nodeSize)
    // The cards that stay share the row again: a 3-column group left with two cards would keep an
    // empty third, with a hole where the card was.
    const left = group.childCount - 1
    if (left < Number(group.attrs.columns)) tr.setNodeMarkup(groupPos, undefined, { ...group.attrs, columns: Math.max(1, left) })
    const after = tr.mapping.map(afterGroup)
    tr.insert(after, item)
    tr.doc.check()
    focusItem(view, tr, after)
    keepScreenTop(view, after, cardRect.top)
    return after
  } catch {
    return refuse()
  }
}

/** True when the selection sits inside something that is already floating. */
export function floatingContext(view: EditorView): { pos: number; node: PMNode } | null {
  const $f = view.state.selection.$from
  for (let d = $f.depth; d >= 0; d--) {
    const n = $f.node(d)
    if (n.type.name === "freeItem") return { pos: $f.before(d), node: n }
  }
  return null
}

/** The step that puts a floating item back into the text flow, where it sits in the document. */
export function unfloatTr(state: EditorState, pos: number): Transaction | null {
  const item = state.doc.nodeAt(pos)
  if (!item || item.type.name !== "freeItem") return null
  const box = parseFreeBox(normalizeFreeItemAttrs(item.attrs).d)
  const blocks: PMNode[] = []
  item.forEach((child) => {
    // A lone picture goes back to roughly the width it had on the page.
    if (child.type.name === "paragraph" && child.childCount === 1 && child.firstChild?.type.name === "pageImage") {
      const img = child.firstChild
      const attrs = normalizeImageAttrs({ ...img.attrs, width: clamp(Math.round(box?.w ?? 60), 10, 100) })
      blocks.push(child.type.create(child.attrs, img.type.create(attrs)))
    } else {
      blocks.push(child)
    }
  })
  try {
    const tr = state.tr.replaceWith(pos, pos + item.nodeSize, blocks)
    return tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)))
  } catch {
    return null
  }
}

/** Put a floating item back into the text flow. */
export function unfloat(view: EditorView, pos: number): boolean {
  const tr = unfloatTr(view.state, pos)
  if (!tr) return false
  view.dispatch(tr.scrollIntoView())
  view.focus()
  return true
}

/**
 * Insert > Text box (Word's): an empty box that floats over the page, written in the page's own
 * text design (no frame — a frame is one click away in the box's toolbar). It lands in the middle
 * of what the admin is looking at, in the section of the caret, ready to drag, resize and type in.
 */
export function insertFloatingTextBox(view: EditorView, style: "outline" | "plain" | "note" = "plain"): boolean {
  const { state } = view
  const section = sectionAt(view, state.selection.from)
  if (!section) return false
  const host = hostOf(section)
  const h = host.getBoundingClientRect()
  // Vertical centre of the part of the section that is on screen.
  const top = Math.max(h.top, 0)
  const bottom = Math.min(h.bottom, window.innerHeight)
  const midY = bottom > top ? (top + bottom) / 2 : h.top + h.height / 2
  const w = 36
  const box: FreeBox = {
    x: r2((100 - w) / 2),
    y: clamp(r2(((midY - h.top) / (h.height || 1)) * 100 - 6), 0, 90),
    w,
    r: 0,
    z: topLayer(section),
    h: 0,
  }
  const schema = state.schema
  const content = schema.nodes.textBox.create({ ...DEFAULT_TEXT_BOX, tbox: style }, schema.nodes.paragraph.create())
  const item = freeItemOf(view, box, content)
  // Right after the block the caret is in (document order = mobile order), else at the section's end.
  const $f = state.selection.$from
  let at = section.pos + section.node.nodeSize - 1
  for (let d = $f.depth; d >= 1; d--) {
    if ($f.node(d - 1).type.name === "pageSection") {
      at = $f.after(d)
      break
    }
  }
  try {
    const tr = state.tr.insert(at, item)
    // Caret inside the text box's first paragraph.
    tr.setSelection(TextSelection.near(tr.doc.resolve(at + 3)))
    view.dispatch(tr.scrollIntoView())
    view.focus()
    return true
  } catch {
    return false
  }
}

/** The section nearest to a vertical screen position (the stage's grey margins have none under them). */
export function nearestSection(view: EditorView, y: number): SectionRef | null {
  let best: { el: HTMLElement; d: number } | null = null
  for (const el of Array.from(view.dom.querySelectorAll<HTMLElement>(":scope > .rc-sec"))) {
    const r = el.getBoundingClientRect()
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    if (!best || d < best.d) best = { el, d }
  }
  if (!best) return null
  let found: SectionRef | null = null
  view.state.doc.forEach((child, offset) => {
    if (child.type.name === "pageSection" && view.nodeDOM(offset) === best!.el) found = sectionAt(view, offset + 1)
  })
  return found
}

/**
 * "Add text box" at a spot the admin pointed at (a click, or a dragged rectangle): the box is
 * created exactly there — in the section under that spot, over the text, in a free section, or on
 * the white space beside the text — in the page's own text design, with the caret in it.
 */
export function insertFloatingTextBoxAt(
  view: EditorView,
  at: { left: number; top: number; width?: number },
  style: "outline" | "plain" | "note" = "plain",
): boolean {
  const section = nearestSection(view, at.top + 8)
  if (!section) return false
  const host = hostOf(section)
  const h = host.getBoundingClientRect()
  // A plain click centres a default-width box on the spot; a drawn rectangle sets the width.
  const wPx = at.width && at.width > 40 ? at.width : (h.width || 600) * 0.36
  const left = at.width && at.width > 40 ? at.left : at.left - wPx / 2
  const box = boxFromRect(new DOMRect(left, at.top, wPx, 40), host, topLayer(section))
  const schema = view.state.schema
  const content = schema.nodes.textBox.create({ ...DEFAULT_TEXT_BOX, tbox: style }, schema.nodes.paragraph.create())
  const item = freeItemOf(view, box, content)
  // Document order = reading order on a phone: right after the last block that starts above the spot.
  let insertAt = section.pos + section.node.nodeSize - 1
  if (!section.free) {
    let after = section.pos + 1
    section.node.forEach((child, offset) => {
      const pos = section.pos + 1 + offset
      const dom = view.nodeDOM(pos)
      if (child.type.name !== "freeItem" && dom instanceof HTMLElement && dom.getBoundingClientRect().top <= at.top) {
        after = pos + child.nodeSize
      }
    })
    insertAt = after
  }
  try {
    const tr = view.state.tr.insert(insertAt, item)
    tr.setSelection(TextSelection.near(tr.doc.resolve(insertAt + 3)))
    view.dispatch(tr.scrollIntoView())
    view.focus()
    return true
  } catch {
    return false
  }
}

/** Move a floating item (that is being dragged) into another section. */
export function moveFreeItemToSection(
  view: EditorView,
  pos: number,
  target: SectionRef,
  rect: DOMRect,
): number | null {
  const item = view.state.doc.nodeAt(pos)
  if (!item || item.type.name !== "freeItem") return null
  const host = hostOf(target)
  const box = boxFromRect(rect, host, topLayer(target))
  const attrs = normalizeFreeItemAttrs(item.attrs)
  const old = parseFreeBox(attrs.d)
  // A height the admin set is a % of the old section's height: it is re-measured against the new one.
  const h = old && old.h > 0 ? clamp(r2((rect.height / (host.getBoundingClientRect().height || 1)) * 100), 3, 400) : 0
  const moved = item.type.create(
    { ...item.attrs, d: freeBoxToString(keepInside({ ...box, r: old?.r ?? 0, h })), t: "", m: "" },
    item.content,
  )
  try {
    const tr = view.state.tr.delete(pos, pos + item.nodeSize)
    // The target section moved if it sat below the deleted item.
    const targetPos = tr.mapping.map(target.pos)
    const targetNode = tr.doc.nodeAt(targetPos)
    if (!targetNode) return null
    const at = targetPos + targetNode.nodeSize - 1
    tr.insert(at, moved)
    tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)))
    view.dispatch(tr.scrollIntoView())
    return at
  } catch {
    return null
  }
}

/**
 * Continue a drag that started on something else: the new floating item's own move handle is
 * given the same pointer-down, so one press floats the thing and carries it along.
 */
export function beginFloatDrag(
  view: EditorView,
  itemPos: number | null,
  e: { clientX: number; clientY: number },
): void {
  if (itemPos == null) return
  const dom = view.nodeDOM(itemPos)
  const handle = dom instanceof HTMLElement ? dom.querySelector<HTMLElement>(".rc-free-move") : null
  handle?.dispatchEvent(
    new PointerEvent("pointerdown", { clientX: e.clientX, clientY: e.clientY, button: 0, bubbles: true, cancelable: true }),
  )
}
