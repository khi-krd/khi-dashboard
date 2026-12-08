import { Extension, type Editor } from "@tiptap/core"
import type { Mark } from "@tiptap/pm/model"
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state"
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view"
import { sinkListItem } from "@tiptap/pm/schema-list"

import {
  canNestDeeper,
  copyFormat,
  findMatches,
  type FindMatch,
  type FindOptions,
  listDepth,
  pasteFormat,
  replaceMatches,
  setBlockFormat,
  stepIndent,
  toggleSimpleMark,
  type BlockFormat,
} from "@/lib/rich-page-text-commands"

const ctxOfView = (view: EditorView) => ({
  get state() {
    return view.state
  },
  dispatch: view.dispatch.bind(view),
})

// ============================================================
// Format painter (§4.2) — copy a text's formats, paint them on the next selection
// ============================================================

type PainterState = { marks: readonly Mark[]; from: number; to: number } | null
const painterKey = new PluginKey<PainterState>("richPageFormatPainter")

/** Arms (copies the current selection's formats) or disarms the painter. */
export function armFormatPainter(editor: Editor, on: boolean) {
  const { state, view } = editor
  view.dispatch(
    state.tr.setMeta(
      painterKey,
      on ? { marks: copyFormat(state), from: state.selection.from, to: state.selection.to } : null,
    ),
  )
  view.focus()
}

export function formatPainterArmed(editor: Editor): boolean {
  return !!painterKey.getState(editor.state)
}

/** Paints once the admin has selected something other than the source text. */
function paintIfReady(view: EditorView) {
  const armed = painterKey.getState(view.state)
  if (!armed) return
  const { from, to, empty } = view.state.selection
  if (empty || (from === armed.from && to === armed.to)) return
  pasteFormat(ctxOfView(view), armed.marks)
  view.dispatch(view.state.tr.setMeta(painterKey, null))
}

export const FormatPainter = Extension.create({
  name: "formatPainter",
  addProseMirrorPlugins() {
    return [
      new Plugin<PainterState>({
        key: painterKey,
        state: {
          init: () => null,
          apply: (tr, value) => {
            const meta = tr.getMeta(painterKey)
            return meta !== undefined ? meta : value
          },
        },
        props: {
          attributes: (state): Record<string, string> => (painterKey.getState(state) ? { "data-painter": "armed" } : {}),
          handleDOMEvents: {
            mouseup: (view) => {
              // The selection settles after the event.
              setTimeout(() => !view.isDestroyed && paintIfReady(view), 0)
              return false
            },
            keyup: (view, event) => {
              if ((event as KeyboardEvent).key.startsWith("Shift") || (event as KeyboardEvent).shiftKey) paintIfReady(view)
              return false
            },
          },
        },
      }),
    ]
  },
})

// ============================================================
// Find and replace (§4.6) — highlights live in decorations, never in the content
// ============================================================

export type FindState = {
  query: string
  opts: FindOptions
  matches: FindMatch[]
  /** Index of the current match (-1 = none). */
  active: number
}
const EMPTY_FIND: FindState = { query: "", opts: { matchCase: false, wholeWord: false }, matches: [], active: -1 }
const findKey = new PluginKey<FindState>("richPageFind")

type FindMeta = { set: { query: string; opts: FindOptions } } | { active: number } | { clear: true }

export function getFindState(editor: Editor): FindState {
  return findKey.getState(editor.state) ?? EMPTY_FIND
}

export function setFind(editor: Editor, query: string, opts: FindOptions) {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { set: { query, opts } } satisfies FindMeta))
}

export function clearFind(editor: Editor) {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { clear: true } satisfies FindMeta))
}

/** Moves to the next / previous match and scrolls it into view. */
export function stepFind(editor: Editor, delta: 1 | -1) {
  const s = getFindState(editor)
  if (!s.matches.length) return
  const active = (s.active + delta + s.matches.length) % s.matches.length
  const m = s.matches[active]
  const tr = editor.state.tr.setMeta(findKey, { active } satisfies FindMeta)
  editor.view.dispatch(tr)
  scrollToPos(editor.view, m.from)
}

function scrollToPos(view: EditorView, pos: number) {
  try {
    const dom = view.domAtPos(pos).node
    const el = dom instanceof Element ? dom : dom.parentElement
    el?.scrollIntoView({ block: "center", behavior: "smooth" })
  } catch {
    // Position not in the DOM (collapsed node) — nothing to scroll to.
  }
}

export function replaceCurrent(editor: Editor, replacement: string): boolean {
  const s = getFindState(editor)
  const m = s.matches[s.active]
  if (!m) return false
  const ok = replaceMatches(ctxOfView(editor.view), [m], replacement)
  // The doc changed, so the plugin recomputed the matches; keep the cursor index.
  return ok
}

export function replaceAllMatches(editor: Editor, replacement: string): number {
  const s = getFindState(editor)
  const n = s.matches.length
  if (!n) return 0
  replaceMatches(ctxOfView(editor.view), s.matches, replacement)
  return n
}

export const FindReplace = Extension.create({
  name: "findReplace",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => EMPTY_FIND,
          apply: (tr, value, _old, state) => {
            const meta = tr.getMeta(findKey) as FindMeta | undefined
            if (meta && "clear" in meta) return EMPTY_FIND
            if (meta && "set" in meta) {
              const matches = findMatches(state.doc, meta.set.query, meta.set.opts)
              return { query: meta.set.query, opts: meta.set.opts, matches, active: matches.length ? 0 : -1 }
            }
            if (meta && "active" in meta) return { ...value, active: meta.active }
            if (tr.docChanged && value.query) {
              const matches = findMatches(state.doc, value.query, value.opts)
              return { ...value, matches, active: matches.length ? Math.min(Math.max(value.active, 0), matches.length - 1) : -1 }
            }
            return value
          },
        },
        props: {
          decorations: (state: EditorState) => {
            const s = findKey.getState(state)
            if (!s || !s.matches.length) return null
            return DecorationSet.create(
              state.doc,
              s.matches.map((m, i) =>
                Decoration.inline(m.from, m.to, { class: i === s.active ? "rc-find-hit rc-find-active" : "rc-find-hit" }),
              ),
            )
          },
        },
      }),
    ]
  },
})

// ============================================================
// Keyboard shortcuts (§4.6) and list nesting limit (§4.4)
// ============================================================

const FORMAT_KEYS: [string, BlockFormat][] = [
  ["Mod-Alt-0", { kind: "paragraph", variant: null }],
  ["Mod-Alt-1", { kind: "heading", level: 1 }],
  ["Mod-Alt-2", { kind: "heading", level: 2 }],
  ["Mod-Alt-3", { kind: "heading", level: 3 }],
  ["Mod-Alt-4", { kind: "heading", level: 4 }],
  ["Mod-Alt-5", { kind: "heading", level: 5 }],
  ["Mod-Alt-6", { kind: "heading", level: 6 }],
  ["Mod-Alt-7", { kind: "paragraph", variant: "lead" }],
  ["Mod-Alt-8", { kind: "paragraph", variant: "small" }],
  ["Mod-Alt-9", { kind: "paragraph", variant: "caption" }],
  ["Mod-Alt-q", { kind: "quote", variant: "line" }],
]

export const TextShortcuts = Extension.create({
  name: "textShortcuts",
  // Above the list item's own Tab so the depth limit wins.
  priority: 200,

  addKeyboardShortcuts() {
    const shortcuts: Record<string, (p: { editor: Editor }) => boolean> = {}
    for (const [key, fmt] of FORMAT_KEYS) {
      shortcuts[key] = ({ editor }) => setBlockFormat(ctxOfView(editor.view), fmt)
    }
    return {
      ...shortcuts,
      "Mod-Shift-x": ({ editor }) => toggleSimpleMark(ctxOfView(editor.view), "strike"),
      "Mod-]": ({ editor }) => stepIndent(ctxOfView(editor.view), 1),
      "Mod-[": ({ editor }) => stepIndent(ctxOfView(editor.view), -1),
      // Definition lists: Enter in a term → its description, in a description → the
      // next term; Enter in an empty description leaves the list.
      Enter: ({ editor }) => definitionEnter(editor),
      // Tab only means "nest" inside a list — elsewhere it keeps moving focus
      // (a keyboard trap would lock keyboard users inside the editor).
      Tab: ({ editor }) => {
        if (!listDepth(editor.state)) return false
        if (!canNestDeeper(editor.state)) return true
        return sinkListItem(editor.state.schema.nodes.listItem)(editor.state, editor.view.dispatch)
      },
    }
  },
})

function definitionEnter(editor: Editor): boolean {
  const { state, view } = editor
  const { $from, empty } = state.selection
  const kind = $from.parent.type.name
  if (!empty || (kind !== "definitionTerm" && kind !== "definitionDesc")) return false
  const { schema } = state
  if (kind === "definitionDesc" && $from.parent.content.size === 0) {
    // Leave the list: drop the empty description, continue in a paragraph after it.
    const listDepth = $from.depth - 1
    const list = $from.node(listDepth)
    const afterList = $from.after(listDepth)
    const tr = state.tr
    if (list.childCount > 2) tr.delete($from.before(), $from.after())
    const insertAt = tr.mapping.map(afterList)
    tr.insert(insertAt, schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.near(tr.doc.resolve(insertAt + 1)))
    view.dispatch(tr.scrollIntoView())
    return true
  }
  const next = kind === "definitionTerm" ? schema.nodes.definitionDesc : schema.nodes.definitionTerm
  const at = $from.after()
  const tr = state.tr.insert(at, next.create())
  tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)))
  view.dispatch(tr.scrollIntoView())
  return true
}

/** All the extensions of the text tools. */
export const textToolExtensions = (blockNames: Record<string, string> = {}) => [
  FormatPainter,
  FindReplace,
  TextShortcuts,
  BlockOutlines.configure({ names: blockNames }),
]

// ============================================================
// Block outlines + hover names (§13 "show outlines of all blocks")
// ============================================================

const outlineKey = new PluginKey<boolean>("richPageOutlines")
/** Container blocks that get an outline and a name label (never lists items or paragraphs). */
const OUTLINED = new Set([
  "pageSection",
  "columns",
  "column",
  "table",
  "cardGroup",
  "card",
  "freeItem",
  "textBox",
  "blockquote",
  "callout",
  "buttonGroup",
  "timeline",
  "aboutStats",
  "aboutFaq",
  "aboutGallery",
  "aboutLogos",
  "aboutQuote",
  "aboutSocial",
  "aboutMap",
  "aboutToc",
  "videoEmbed",
])

export function setBlockOutlines(editor: Editor, on: boolean) {
  editor.view.dispatch(editor.state.tr.setMeta(outlineKey, on))
}

export function blockOutlinesOn(editor: Editor): boolean {
  return !!outlineKey.getState(editor.state)
}

export const BlockOutlines = Extension.create<{ names: Record<string, string> }>({
  name: "blockOutlines",
  addOptions() {
    return { names: {} }
  },
  addProseMirrorPlugins() {
    const names = this.options.names
    return [
      new Plugin<boolean>({
        key: outlineKey,
        state: {
          init: () => false,
          apply: (tr, value) => {
            const meta = tr.getMeta(outlineKey)
            return typeof meta === "boolean" ? meta : value
          },
        },
        props: {
          decorations: (state) => {
            if (!outlineKey.getState(state)) return null
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              const name = node.type.name
              if (OUTLINED.has(name)) {
                decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "rc-outlined", "data-rc-name": names[name] ?? name }))
              }
              return true
            })
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})
