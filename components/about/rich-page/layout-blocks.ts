import { Extension, type Editor } from "@tiptap/core"
import { Fragment, type Node as PMNode } from "@tiptap/pm/model"
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
} from "@tiptap/pm/state"
import { Decoration, DecorationSet, type EditorView, type NodeView } from "@tiptap/pm/view"

import { NS } from "@/components/about/about-strings"
import { confirmDelete, toastUndo } from "@/components/about/rich-page/delete"
import {
  columnsWrapperAttrs,
  DEFAULT_SECTION_ATTRS,
  equalColumnWidths,
  normalizeColumnsAttrs,
  normalizeSpacerHeight,
  RANGES,
  spacerAttrs,
  type ColumnsAttrs,
} from "@/lib/rich-page/schema"

const S = NS.richPage

// ============================================================
// Spacer — the stored <div class="rc-spacer"> + a height handle
// ============================================================

const SPACER_STEP_REM = 0.25

/**
 * The spacer is exactly its stored height; the label and the bottom handle
 * are absolutely positioned inside it, so they never change its size.
 * Dragging previews live and commits ONE transaction on release.
 */
export class SpacerView implements NodeView {
  dom: HTMLElement
  private label: HTMLElement
  private chrome: HTMLElement
  private handle: HTMLButtonElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("div")
    this.chrome = document.createElement("div")
    this.chrome.className = "rc-spacer-chrome"
    this.chrome.contentEditable = "false"
    this.label = document.createElement("span")
    this.label.className = "rc-spacer-label"
    const handle = document.createElement("button")
    handle.type = "button"
    handle.className = "rc-spacer-handle"
    handle.title = S.layout.spacerResize
    handle.setAttribute("aria-label", S.layout.spacerResize)
    handle.addEventListener("pointerdown", (e) => this.startResize(e))
    this.handle = handle
    this.chrome.append(this.label, handle)
    this.dom.append(this.chrome)
    this.render(normalizeSpacerHeight(node.attrs.height))
  }

  private render(height: number) {
    for (const [k, v] of Object.entries(spacerAttrs(height))) this.dom.setAttribute(k, v)
    this.label.textContent = `${S.layout.spacer} · ${height}rem`
  }

  private startResize(e: PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const startY = e.clientY
    const startPx = this.dom.getBoundingClientRect().height
    let height = normalizeSpacerHeight(this.node.attrs.height)
    const move = (ev: PointerEvent) => {
      const raw = (startPx + ev.clientY - startY) / rem
      height = normalizeSpacerHeight(Math.round(raw / SPACER_STEP_REM) * SPACER_STEP_REM)
      this.render(height)
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      const pos = this.getPos()
      if (pos == null || height === this.node.attrs.height) {
        this.render(normalizeSpacerHeight(this.node.attrs.height))
        return
      }
      const tr = this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, height })
      this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render(normalizeSpacerHeight(node.attrs.height))
    return true
  }

  selectNode() {
    this.dom.classList.add("ProseMirror-selectednode")
  }

  deselectNode() {
    this.dom.classList.remove("ProseMirror-selectednode")
  }

  /** Only the handle's own events; a click anywhere else selects the spacer. */
  stopEvent(event: Event) {
    return !!event.target && this.handle.contains(event.target as Node)
  }

  ignoreMutation() {
    return true
  }
}

// ============================================================
// Columns — the stored <div class="rc-cols"> kept across updates
// ============================================================

/**
 * Same element as the schema renders; on update only its attributes are
 * rewritten (columns stay mounted). The divider overlay previews a drag by
 * setting --cols on it, so attribute changes are not read back as edits.
 */
export class ColumnsView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement

  constructor(private node: PMNode) {
    this.dom = document.createElement("div")
    this.contentDOM = this.dom
    this.render()
  }

  private render() {
    const attrs = columnsWrapperAttrs(normalizeColumnsAttrs(this.node.attrs, this.node.childCount))
    for (const name of ["data-widths", "data-stack", "style"]) {
      if (!(name in attrs)) this.dom.removeAttribute(name)
    }
    for (const [k, v] of Object.entries(attrs)) this.dom.setAttribute(k, v)
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: Node }) {
    return mutation.type === "attributes" && mutation.target === this.dom
  }
}

// ============================================================
// "+" between sections (and before the first one)
// ============================================================

const insertKey = new PluginKey("richPageSectionInserts")

function insertWidget(view: EditorView, getPos: () => number | undefined): HTMLElement {
  const wrap = document.createElement("div")
  wrap.className = "rc-sec-insert"
  wrap.contentEditable = "false"
  const button = document.createElement("button")
  button.type = "button"
  button.title = S.section.addHere
  button.setAttribute("aria-label", S.section.addHere)
  button.innerHTML =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>'
  const text = document.createElement("span")
  text.textContent = S.section.addHere
  button.append(text)
  // Keep the caret where it is until the click lands.
  button.addEventListener("mousedown", (e) => e.preventDefault())
  button.addEventListener("click", (e) => {
    e.preventDefault()
    const at = getPos()
    if (at == null) return
    const { schema } = view.state
    const section = schema.nodes.pageSection.create({ ...DEFAULT_SECTION_ATTRS }, schema.nodes.paragraph.create())
    const tr = view.state.tr.insert(at, section)
    view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))).scrollIntoView())
    view.focus()
  })
  wrap.append(button)
  return wrap
}

/** Zero-height insert points at every section boundary — never in the stored HTML. */
export const SectionInserts = Extension.create({
  name: "richPageSectionInserts",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: insertKey,
        props: {
          decorations(state) {
            const at: number[] = [0]
            state.doc.forEach((node, offset) => at.push(offset + node.nodeSize))
            return DecorationSet.create(
              state.doc,
              at.map((pos, i) =>
                Decoration.widget(pos, insertWidget, {
                  side: i === 0 ? -1 : 1,
                  key: `rc-ins-${i}-${at.length}`,
                  ignoreSelection: true,
                  stopEvent: () => true,
                }),
              ),
            )
          },
        },
      }),
    ]
  },
})

// ============================================================
// Columns — context, insert, count / widths / order, unwrap, delete
// ============================================================

export type ColumnsContext = {
  pos: number
  node: PMNode
  attrs: ColumnsAttrs
  /** The column holding the selection, if inside one. */
  index: number | null
}

export function columnsContext(state: EditorState): ColumnsContext | null {
  const sel = state.selection
  if (sel instanceof NodeSelection && sel.node.type.name === "columns") {
    return { pos: sel.from, node: sel.node, attrs: normalizeColumnsAttrs(sel.node.attrs, sel.node.childCount), index: null }
  }
  const { $from } = sel
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name !== "columns") continue
    return {
      pos: $from.before(d),
      node,
      attrs: normalizeColumnsAttrs(node.attrs, node.childCount),
      index: d < $from.depth ? $from.index(d) : null,
    }
  }
  return null
}

/** Depth of the section holding the selection, or -1. */
function sectionDepth(state: EditorState): number {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name === "pageSection") return d
  }
  return -1
}

/**
 * Columns go between the section's blocks: after the block holding the caret
 * (an empty paragraph is replaced). The caret lands in the first column.
 */
export function insertColumns(editor: Editor, count: number, widths?: number[]): boolean {
  const { state, view } = editor
  const d = sectionDepth(state)
  if (d < 0) return false
  const { schema } = state
  const columns = schema.nodes.columns.create(
    { widths: widths ?? equalColumnWidths(count), stack: "normal" },
    Array.from({ length: count }, () => schema.nodes.column.create(null, schema.nodes.paragraph.create())),
  )
  const { $from } = state.selection
  let at: number
  let tr = state.tr
  if ($from.depth > d) {
    const block = $from.node(d + 1)
    const start = $from.before(d + 1)
    if (block.type.name === "paragraph" && block.content.size === 0) {
      tr = tr.replaceWith(start, start + block.nodeSize, columns)
      at = start
    } else {
      at = start + block.nodeSize
      tr = tr.insert(at, columns)
    }
  } else {
    at = state.selection.to
    tr = tr.insert(at, columns)
  }
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 3))).scrollIntoView())
  view.focus()
  return true
}

/** A spacer after the block holding the caret, in its section or column. */
export function insertSpacer(editor: Editor): boolean {
  const { state, view } = editor
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (name !== "pageSection" && name !== "column") continue
    const at = d < $from.depth ? $from.after(d + 1) : state.selection.to
    const tr = state.tr.insert(at, state.schema.nodes.spacer.create())
    view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView())
    view.focus()
    return true
  }
  return false
}

export function setColumnsAttrs(view: EditorView, ctx: ColumnsContext, attrs: Partial<ColumnsAttrs>) {
  view.dispatch(view.state.tr.setNodeMarkup(ctx.pos, undefined, { ...ctx.node.attrs, ...attrs }))
}

/**
 * More columns: empty ones are added. Fewer: the removed columns' content is
 * appended to the last kept column — nothing is lost (and Undo restores it).
 */
export function setColumnCount(view: EditorView, ctx: ColumnsContext, count: number) {
  const { schema } = view.state
  const n = Math.min(RANGES.columnCount.max, Math.max(RANGES.columnCount.min, count))
  const cols: PMNode[] = []
  ctx.node.forEach((c) => cols.push(c))
  if (n === cols.length) return
  let merged = false
  if (n > cols.length) {
    while (cols.length < n) cols.push(schema.nodes.column.create(null, schema.nodes.paragraph.create()))
  } else {
    const extra = cols.splice(n)
    const keep = cols[n - 1]
    const moved = extra.flatMap((c) => {
      const blocks: PMNode[] = []
      c.forEach((b) => {
        if (!(b.type.name === "paragraph" && b.content.size === 0)) blocks.push(b)
      })
      return blocks
    })
    if (moved.length) {
      cols[n - 1] = keep.copy(keep.content.append(Fragment.from(moved)))
      merged = true
    }
  }
  const next = ctx.node.type.create({ ...ctx.node.attrs, widths: equalColumnWidths(n) }, cols)
  view.dispatch(view.state.tr.replaceWith(ctx.pos, ctx.pos + ctx.node.nodeSize, next))
  if (merged) toastUndo(view, S.layout.merged)
}

/** Removes the columns but keeps every block, one after another, in the section. */
export function unwrapColumns(view: EditorView, ctx: ColumnsContext) {
  const blocks: PMNode[] = []
  ctx.node.forEach((col) =>
    col.forEach((b) => {
      if (!(b.type.name === "paragraph" && b.content.size === 0)) blocks.push(b)
    }),
  )
  if (!blocks.length) blocks.push(view.state.schema.nodes.paragraph.create())
  const tr = view.state.tr.replaceWith(ctx.pos, ctx.pos + ctx.node.nodeSize, blocks)
  view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(ctx.pos + 1))))
  view.focus()
}

export function deleteColumns(view: EditorView, ctx: ColumnsContext) {
  confirmDelete(view, S.deletes.columns, () => {
    const tr = view.state.tr.delete(ctx.pos, ctx.pos + ctx.node.nodeSize)
    view.dispatch(tr)
    view.focus()
  })
}
