/**
 * Editor commands for the About designer's text formats (spec §4).
 *
 * Plain ProseMirror, no DOM: every command takes a `{ state, dispatch }`
 * context (an EditorView, or a fake in tests) and reads `state` fresh, so
 * the toolbar, the shortcuts and the unit tests share one implementation.
 * What is stored always goes through the shared normalizers in
 * lib/rich-page/formats.ts — the same ones both sanitizers use.
 */
import { lift, wrapIn } from "@tiptap/pm/commands"
import type { Mark, MarkType, Node as PMNode, NodeType } from "@tiptap/pm/model"
import {
  type EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state"

import {
  type BlockSettings,
  type CalloutAttrs,
  type CalloutTone,
  type CheckMark,
  type CodeVariant,
  CUSTOM_STYLE_ID,
  DEFAULT_BLOCK_SETTINGS,
  type HeadingLevel,
  type InlineStyle,
  type ListAttrs,
  MAX_LIST_DEPTH,
  type ParagraphVariant,
  type QuoteVariant,
  normalizeBlockSettings,
  normalizeCalloutAttrs,
  normalizeInlineStyle,
  normalizeListAttrs,
  normalizeUnderline,
  type StyleProps,
  type UnderlineAttrs,
} from "@/lib/rich-page/formats"

export type Ctx = {
  state: EditorState
  dispatch: (tr: Transaction) => void
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// ============================================================
// Block formats — the "Format" dropdown
// ============================================================

export type BlockFormat =
  | { kind: "paragraph"; variant: ParagraphVariant | null }
  | { kind: "heading"; level: HeadingLevel }
  | { kind: "quote"; variant: QuoteVariant }
  | { kind: "callout"; tone: CalloutTone }
  | { kind: "code"; variant: CodeVariant }

/** Stable id of a format, used as the dropdown's value. */
export function blockFormatId(f: BlockFormat): string {
  switch (f.kind) {
    case "paragraph":
      return f.variant ?? "p"
    case "heading":
      return `h${f.level}`
    case "quote":
      return `quote-${f.variant}`
    case "callout":
      return `callout-${f.tone}`
    case "code":
      return `code-${f.variant}`
  }
}

type Wrapper = { pos: number; node: PMNode; depth: number }

/** The closest ancestor of the selection of a given type. */
function wrapperAt(state: EditorState, type: NodeType): Wrapper | null {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type === type) return { pos: $from.before(d), node: $from.node(d), depth: d }
  }
  return null
}

/** Textblocks the selection touches (paragraphs, headings, code blocks, …). */
export function textblocksInSelection(state: EditorState): { pos: number; node: PMNode }[] {
  const out: { pos: number; node: PMNode }[] = []
  const { from, to } = state.selection
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock) {
      out.push({ pos, node })
      return false
    }
    return true
  })
  if (!out.length && state.selection instanceof NodeSelection) {
    // An isolating wrapper selected as a whole — format its first textblock.
    state.selection.node.descendants((node, offset) => {
      if (node.isTextblock && !out.length) out.push({ pos: state.selection.from + 1 + offset, node })
      return !out.length
    })
  }
  return out
}

const PRESERVED = ["textAlign", "block"] as const

/** The format of the block the cursor is in (null for exotic selections). */
export function currentBlockFormat(state: EditorState): BlockFormat | null {
  const { nodes } = state.schema
  const callout = wrapperAt(state, nodes.callout)
  if (callout) {
    return { kind: "callout", tone: normalizeCalloutAttrs(callout.node.attrs).tone }
  }
  const quote = wrapperAt(state, nodes.blockquote)
  if (quote) {
    return { kind: "quote", variant: (quote.node.attrs.quote as QuoteVariant | null) ?? "line" }
  }
  const first = textblocksInSelection(state)[0]
  if (!first) return null
  const { node } = first
  if (node.type === nodes.heading) {
    return { kind: "heading", level: node.attrs.level as HeadingLevel }
  }
  if (node.type === nodes.codeBlock) {
    return { kind: "code", variant: node.attrs.code === "plain" ? "plain" : "code" }
  }
  if (node.type === nodes.paragraph) {
    return { kind: "paragraph", variant: (node.attrs.variant as ParagraphVariant | null) ?? null }
  }
  return null
}

/** True when the parent of the node at `pos` accepts `type` in its place. */
function canBecome(state: EditorState, pos: number, type: NodeType): boolean {
  const $pos = state.doc.resolve(pos)
  return $pos.parent.canReplaceWith($pos.index(), $pos.index() + 1, type)
}

/** Turns the selected textblocks into `type`, keeping alignment and paragraph settings. */
function convertTextblocks(
  ctx: Ctx,
  type: NodeType,
  attrs: Record<string, unknown>,
  keep: readonly string[] = PRESERVED,
) {
  const tr = ctx.state.tr
  for (const { pos, node } of textblocksInSelection(ctx.state)) {
    if (!canBecome(ctx.state, pos, type)) continue
    const next: Record<string, unknown> = { ...attrs }
    for (const k of keep) if (type.spec.attrs && k in type.spec.attrs) next[k] = node.attrs[k] ?? null
    // setBlockType also strips the marks the new type can't hold (code blocks).
    tr.setBlockType(pos, pos + node.nodeSize, type, next)
  }
  if (!tr.docChanged) return false
  ctx.dispatch(tr.scrollIntoView())
  return true
}

/** Lifts the selection out of a quote / callout when a plain format is chosen. */
function unwrapQuotes(ctx: Ctx) {
  const { nodes } = ctx.state.schema
  for (let guard = 0; guard < 4; guard++) {
    if (!wrapperAt(ctx.state, nodes.blockquote) && !wrapperAt(ctx.state, nodes.callout)) return
    if (!lift(ctx.state, ctx.dispatch)) return
  }
}

export function setBlockFormat(ctx: Ctx, fmt: BlockFormat): boolean {
  const { nodes } = ctx.state.schema

  if (fmt.kind === "quote" || fmt.kind === "callout") {
    const type = fmt.kind === "quote" ? nodes.blockquote : nodes.callout
    const attrs =
      fmt.kind === "quote"
        ? { quote: fmt.variant === "line" ? null : fmt.variant }
        : { ...normalizeCalloutAttrs({ tone: fmt.tone }) }
    const existing = wrapperAt(ctx.state, type)
    if (existing) {
      ctx.dispatch(ctx.state.tr.setNodeMarkup(existing.pos, type, { ...existing.node.attrs, ...attrs }))
      return true
    }
    // A quote inside a callout (or the reverse) would be refused by the schema.
    unwrapQuotes(ctx)
    return wrapIn(type, attrs)(ctx.state, ctx.dispatch)
  }

  unwrapQuotes(ctx)
  if (fmt.kind === "paragraph") {
    return convertTextblocks(ctx, nodes.paragraph, { variant: fmt.variant })
  }
  if (fmt.kind === "heading") {
    return convertTextblocks(ctx, nodes.heading, { level: fmt.level, look: null })
  }
  return convertTextblocks(ctx, nodes.codeBlock, { code: fmt.variant === "plain" ? "plain" : null }, [])
}

/** The callout around the selection (null when not in one). */
export function calloutAt(state: EditorState): { pos: number; node: PMNode } | null {
  const w = wrapperAt(state, state.schema.nodes.callout)
  return w ? { pos: w.pos, node: w.node } : null
}

/** Icon / background / border of the callout around the selection. */
export function patchCallout(ctx: Ctx, patch: Partial<CalloutAttrs>): boolean {
  const c = calloutAt(ctx.state)
  if (!c) return false
  const next = normalizeCalloutAttrs({ ...c.node.attrs, ...patch })
  ctx.dispatch(ctx.state.tr.setNodeMarkup(c.pos, c.node.type, { ...c.node.attrs, ...next }))
  return true
}

/** "Style as H2": the heading keeps its level (structure), only the look changes. */
export function setHeadingLook(ctx: Ctx, look: HeadingLevel | null): boolean {
  const { nodes } = ctx.state.schema
  const tr = ctx.state.tr
  for (const { pos, node } of textblocksInSelection(ctx.state)) {
    if (node.type !== nodes.heading) continue
    tr.setNodeMarkup(pos, node.type, { ...node.attrs, look: look === node.attrs.level ? null : look })
  }
  if (!tr.docChanged) return false
  ctx.dispatch(tr)
  return true
}

/** Headings of the selection, for the "more than one H1" warning. */
export function countH1(doc: PMNode): number {
  let n = 0
  doc.descendants((node) => {
    if (node.type.name === "heading" && node.attrs.level === 1) n++
    return true
  })
  return n
}

// ============================================================
// Paragraph settings
// ============================================================

/** Settings of the first selected paragraph / heading. */
export function blockSettingsAt(state: EditorState): BlockSettings {
  const first = textblocksInSelection(state).find(
    (b) => b.node.type.name === "paragraph" || b.node.type.name === "heading",
  )
  return normalizeBlockSettings((first?.node.attrs.block as Partial<BlockSettings> | null) ?? DEFAULT_BLOCK_SETTINGS)
}

export function patchBlockSettings(ctx: Ctx, patch: Partial<BlockSettings>): boolean {
  const tr = ctx.state.tr
  for (const { pos, node } of textblocksInSelection(ctx.state)) {
    if (node.type.name !== "paragraph" && node.type.name !== "heading") continue
    const merged = normalizeBlockSettings({
      ...DEFAULT_BLOCK_SETTINGS,
      ...((node.attrs.block as Partial<BlockSettings> | null) ?? {}),
      ...patch,
    })
    tr.setNodeMarkup(pos, node.type, {
      ...node.attrs,
      block: same(merged, DEFAULT_BLOCK_SETTINGS) ? null : merged,
    })
  }
  if (!tr.docChanged) return false
  ctx.dispatch(tr)
  return true
}

export function setAlign(ctx: Ctx, align: string | null): boolean {
  const tr = ctx.state.tr
  for (const { pos, node } of textblocksInSelection(ctx.state)) {
    if (!("textAlign" in (node.type.spec.attrs ?? {}))) continue
    tr.setNodeMarkup(pos, node.type, { ...node.attrs, textAlign: align })
  }
  if (!tr.docChanged) return false
  ctx.dispatch(tr)
  return true
}

/** Indent / outdent one step (0–8). */
export function stepIndent(ctx: Ctx, delta: 1 | -1): boolean {
  const cur = blockSettingsAt(ctx.state).indent
  return patchBlockSettings(ctx, { indent: Math.max(0, Math.min(8, cur + delta)) })
}

// ============================================================
// Inline marks
// ============================================================

type MarkUpdate = (attrs: Record<string, unknown>) => Record<string, unknown> | null

/**
 * Sets / merges / removes one mark over the selection (or the stored marks
 * when it is only a cursor). `update` gets the mark's current attributes
 * ({} when absent) and returns the new ones, or null to remove the mark.
 */
export function updateMark(ctx: Ctx, type: MarkType, update: MarkUpdate): boolean {
  const { state } = ctx
  if (state.selection.empty) {
    const marks = state.storedMarks ?? state.selection.$from.marks()
    const cur = marks.find((m) => m.type === type)
    const next = update((cur?.attrs as Record<string, unknown>) ?? {})
    let set: readonly Mark[] = marks.filter((m) => m.type !== type)
    if (next) set = type.create(next).addToSet(set)
    ctx.dispatch(state.tr.setStoredMarks([...set]))
    return true
  }
  const tr = state.tr
  for (const { $from, $to } of state.selection.ranges) {
    state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (!node.isInline) return true
      const from = Math.max(pos, $from.pos)
      const to = Math.min(pos + node.nodeSize, $to.pos)
      if (from >= to) return false
      const cur = node.marks.find((m) => m.type === type)
      const next = update((cur?.attrs as Record<string, unknown>) ?? {})
      tr.removeMark(from, to, type)
      if (next) tr.addMark(from, to, type.create(next))
      return false
    })
  }
  if (!tr.docChanged) return false
  ctx.dispatch(tr)
  return true
}

/** Marks of the first piece of text the selection covers (or the cursor's stored marks). */
export function marksOfSelection(state: EditorState): readonly Mark[] {
  const { selection } = state
  if (selection.empty) return state.storedMarks ?? selection.$from.marks()
  let found: readonly Mark[] | null = null
  state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if (found) return false
    if (node.isText) {
      found = node.marks
      return false
    }
    return true
  })
  return found ?? []
}

/** Attributes of a mark on the selected text (or in the stored marks). */
export function markAttrsAt(state: EditorState, name: string): Record<string, unknown> | null {
  const type = state.schema.marks[name]
  if (!type) return null
  const found = marksOfSelection(state).find((m) => m.type === type)
  return found ? (found.attrs as Record<string, unknown>) : null
}

const isEmptyInline = (s: InlineStyle) => Object.values(s).every((v) => v === null)

/** Size / weight / letter spacing / case / shadow / gradient / font on the textStyle mark. */
export function patchInlineStyle(ctx: Ctx, patch: Partial<InlineStyle>): boolean {
  const type = ctx.state.schema.marks.textStyle
  return updateMark(ctx, type, (attrs) => {
    const merged = normalizeInlineStyle({
      ...((attrs.inline as Partial<InlineStyle> | null) ?? {}),
      ...patch,
    })
    const inline = isEmptyInline(merged) ? null : merged
    return keepTextStyle({ ...attrs, inline })
  })
}

/** Text colour (the existing editor's `color` attribute); null removes it. */
export function setTextColor(ctx: Ctx, color: string | null): boolean {
  const type = ctx.state.schema.marks.textStyle
  return updateMark(ctx, type, (attrs) => keepTextStyle({ ...attrs, color }))
}

/** A textStyle mark with nothing set is dropped. */
function keepTextStyle(attrs: Record<string, unknown>): Record<string, unknown> | null {
  const any = Object.values(attrs).some((v) => v !== null && v !== undefined && v !== "")
  return any ? attrs : null
}

/** Underline with its own style / colour / thickness; `null` removes it. */
export function setUnderline(ctx: Ctx, patch: Partial<UnderlineAttrs> | null): boolean {
  const type = ctx.state.schema.marks.underline
  return updateMark(ctx, type, (attrs) => {
    if (patch === null) return null
    const merged = normalizeUnderline({
      ...((attrs.line as Partial<UnderlineAttrs> | null) ?? {}),
      ...patch,
    })
    const plain = merged.style === null && merged.color === null && merged.thickness === null
    return { ...attrs, line: plain ? null : merged }
  })
}

/** Marked text; with a colour it is the highlighter. `false` removes it. */
export function setHighlight(ctx: Ctx, color: string | null | false): boolean {
  const type = ctx.state.schema.marks.highlight
  return updateMark(ctx, type, () => (color === false ? null : { color }))
}

export function setTooltip(ctx: Ctx, text: string | null): boolean {
  const type = ctx.state.schema.marks.tooltip
  const value = text?.trim() ?? ""
  return updateMark(ctx, type, () => (value ? { text: value.slice(0, 300) } : null))
}

export function setAbbr(ctx: Ctx, title: string | null): boolean {
  const type = ctx.state.schema.marks.abbr
  const value = title?.trim() ?? ""
  return updateMark(ctx, type, () => (value ? { title: value.slice(0, 200) } : null))
}

/** Mixed text direction: mark a part LTR / RTL; null removes. */
export function setTextDir(ctx: Ctx, dir: "ltr" | "rtl" | null): boolean {
  return updateMark(ctx, ctx.state.schema.marks.textDir, () => (dir ? { dir } : null))
}

export function setCustomStyle(ctx: Ctx, id: string | null): boolean {
  return updateMark(ctx, ctx.state.schema.marks.customStyle, () => (id ? { id } : null))
}

/** Toggles a mark without attributes (bold, italic, sup, kbd …). */
export function toggleSimpleMark(ctx: Ctx, name: string): boolean {
  const type = ctx.state.schema.marks[name]
  if (!type) return false
  const { state } = ctx
  const { from, to, empty } = state.selection
  const active = empty
    ? !!(state.storedMarks ?? state.selection.$from.marks()).find((m) => m.type === type)
    : state.doc.rangeHasMark(from, to, type)
  return updateMark(ctx, type, () => (active ? null : {}))
}

/** Inline formats that "Clear formatting" removes. */
const CLEARABLE = [
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "textStyle",
  "highlight",
  "superscript",
  "subscript",
  "kbd",
  "tooltip",
  "abbr",
  "textDir",
  "customStyle",
]

export function clearFormatting(ctx: Ctx, keepLinks = true): boolean {
  const { state } = ctx
  const { from, to, empty } = state.selection
  if (empty) {
    const marks = (state.storedMarks ?? state.selection.$from.marks()).filter(
      (m) => !CLEARABLE.includes(m.type.name) || (keepLinks && m.type.name === "link"),
    )
    ctx.dispatch(state.tr.setStoredMarks(marks))
    return true
  }
  const tr = state.tr
  for (const name of CLEARABLE) {
    const type = state.schema.marks[name]
    if (type) tr.removeMark(from, to, type)
  }
  if (!keepLinks && state.schema.marks.link) tr.removeMark(from, to, state.schema.marks.link)
  if (!tr.docChanged) return false
  ctx.dispatch(tr)
  return true
}

/** The marks of the selection that the format painter copies. */
export function copyFormat(state: EditorState): Mark[] {
  return marksOfSelection(state).filter((m) => CLEARABLE.includes(m.type.name) || m.type.name === "link")
}

/** Replaces the selection's formats with `marks` (the painter's brush). */
export function pasteFormat(ctx: Ctx, marks: readonly Mark[]): boolean {
  const { state } = ctx
  const { from, to, empty } = state.selection
  if (empty) return false
  const tr = state.tr
  for (const name of CLEARABLE) {
    const type = state.schema.marks[name]
    if (type) tr.removeMark(from, to, type)
  }
  for (const m of marks) tr.addMark(from, to, m)
  ctx.dispatch(tr)
  return true
}

/** A non-breaking space keeps a number and its unit together. */
export function insertNbsp(ctx: Ctx): boolean {
  ctx.dispatch(ctx.state.tr.insertText(" "))
  return true
}

/** Plain text at the cursor (special characters, emoji). */
export function insertText(ctx: Ctx, text: string): boolean {
  ctx.dispatch(ctx.state.tr.insertText(text).scrollIntoView())
  return true
}

// ============================================================
// Lists
// ============================================================

const LIST_TYPES = ["bulletList", "orderedList"]

/** Lists around the selection, innermost first. */
export function listsAround(state: EditorState): { pos: number; node: PMNode; depth: number }[] {
  const { $from } = state.selection
  const out: { pos: number; node: PMNode; depth: number }[] = []
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (LIST_TYPES.includes(node.type.name)) out.push({ pos: $from.before(d), node, depth: d })
  }
  return out
}

/** How many lists deep the cursor is (1 = top-level list). */
export function listDepth(state: EditorState): number {
  return listsAround(state).length
}

export function listAttrsAt(state: EditorState): { ordered: boolean; attrs: ListAttrs; start: number; level: number } | null {
  const lists = listsAround(state)
  const inner = lists[0]
  if (!inner) return null
  const ordered = inner.node.type.name === "orderedList"
  return {
    ordered,
    attrs: normalizeListAttrs((inner.node.attrs.list as Partial<ListAttrs> | null) ?? {}, ordered),
    start: Number(inner.node.attrs.start ?? 1) || 1,
    level: lists.length,
  }
}

/** Styles the innermost list (the level the cursor is in — one style per level). */
export function patchListAttrs(ctx: Ctx, patch: Partial<ListAttrs>): boolean {
  const inner = listsAround(ctx.state)[0]
  if (!inner) return false
  const ordered = inner.node.type.name === "orderedList"
  const merged = normalizeListAttrs(
    { ...((inner.node.attrs.list as Partial<ListAttrs> | null) ?? {}), ...patch },
    ordered,
  )
  const blank = normalizeListAttrs({}, ordered)
  ctx.dispatch(
    ctx.state.tr.setNodeMarkup(inner.pos, inner.node.type, {
      ...inner.node.attrs,
      list: same(merged, blank) ? null : merged,
    }),
  )
  return true
}

export function setListStart(ctx: Ctx, start: number): boolean {
  const inner = listsAround(ctx.state)[0]
  if (!inner || inner.node.type.name !== "orderedList") return false
  const n = Math.max(1, Math.min(9999, Math.round(start) || 1))
  ctx.dispatch(ctx.state.tr.setNodeMarkup(inner.pos, inner.node.type, { ...inner.node.attrs, start: n }))
  return true
}

/** ✓ / ✗ / – on the list item the cursor is in (checklist display). */
export function setCheckMark(ctx: Ctx, mark: CheckMark | null): boolean {
  const { $from } = ctx.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === "listItem") {
      ctx.dispatch(ctx.state.tr.setNodeMarkup($from.before(d), node.type, { ...node.attrs, check: mark }))
      return true
    }
  }
  return false
}

/** Nesting deeper than MAX_LIST_DEPTH is refused (Tab in a level-5 item). */
export function canNestDeeper(state: EditorState): boolean {
  return listDepth(state) < MAX_LIST_DEPTH
}

/** Inserts a definition list (term + description) at the cursor. */
export function insertDefinitionList(ctx: Ctx): boolean {
  const { schema, selection } = ctx.state
  const { definitionList, definitionTerm, definitionDesc } = schema.nodes
  if (!definitionList) return false
  const list = definitionList.create(null, [definitionTerm.create(), definitionDesc.create()])
  const $from = selection.$from
  // Replace an empty paragraph, otherwise insert after the current block.
  const empty = $from.parent.type.name === "paragraph" && $from.parent.content.size === 0
  const pos = empty ? $from.before() : $from.after($from.depth > 0 ? 1 : 0)
  const tr = empty ? ctx.state.tr.replaceWith($from.before(), $from.after(), list) : ctx.state.tr.insert(pos, list)
  tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 2)))
  ctx.dispatch(tr.scrollIntoView())
  return true
}

/** A divider (horizontal rule) of the chosen design. */
export function insertDivider(ctx: Ctx, variant: string, icon?: string | null): boolean {
  const type = ctx.state.schema.nodes.horizontalRule
  if (!type) return false
  const divider = variant === "line" ? null : { variant, icon: variant === "icon" ? (icon ?? "star") : null }
  const node = type.create({ divider })
  const { $from } = ctx.state.selection
  const empty = $from.parent.type.name === "paragraph" && $from.parent.content.size === 0
  const tr = empty
    ? ctx.state.tr.replaceWith($from.before(), $from.after(), node)
    : ctx.state.tr.insert($from.after(), node)
  ctx.dispatch(tr.scrollIntoView())
  return true
}

// ============================================================
// Find and replace
// ============================================================

export type FindOptions = { matchCase: boolean; wholeWord: boolean }
export type FindMatch = { from: number; to: number }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** All matches of `query` in the document's text blocks, in document order. */
export function findMatches(doc: PMNode, query: string, opts: FindOptions): FindMatch[] {
  if (!query) return []
  const word = opts.wholeWord ? "(?<![\\p{L}\\p{N}_])" : ""
  const wordEnd = opts.wholeWord ? "(?![\\p{L}\\p{N}_])" : ""
  const re = new RegExp(`${word}${escapeRe(query)}${wordEnd}`, opts.matchCase ? "gu" : "giu")
  const out: FindMatch[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    // 1 char per child position (leaf atoms become U+FFFC) so offsets map 1:1.
    const text = node.textBetween(0, node.content.size, "￼", "￼")
    re.lastIndex = 0
    let m: RegExpExecArray | null = re.exec(text)
    while (m) {
      if (m[0].length === 0) {
        re.lastIndex++
      } else {
        out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length })
      }
      m = re.exec(text)
    }
    return false
  })
  return out
}

/** Replaces matches (all in one undo step); later ones first so positions stay valid. */
export function replaceMatches(ctx: Ctx, matches: readonly FindMatch[], replacement: string): boolean {
  if (!matches.length) return false
  const tr = ctx.state.tr
  for (const m of [...matches].sort((a, b) => b.from - a.from)) {
    if (replacement) tr.insertText(replacement, m.from, m.to)
    else tr.delete(m.from, m.to)
  }
  ctx.dispatch(tr)
  return true
}

// ============================================================
// Counts
// ============================================================

export type TextCounts = { words: number; characters: number; minutes: number }

/** Words (any script), characters and reading time (≈ 200 words / minute). */
export function countText(text: string, lang: string): TextCounts {
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean) return { words: 0, characters: 0, minutes: 0 }
  let words = 0
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(lang, { granularity: "word" })
    for (const s of seg.segment(clean)) if (s.isWordLike) words++
  } else {
    words = clean.split(/\s+/).length
  }
  return {
    words,
    characters: [...clean].length,
    minutes: Math.max(1, Math.round(words / 200)),
  }
}

// ============================================================
// Colour contrast (spec §4.2: warn when text is hard to read)
// ============================================================

const channel = (v: number) => {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** "#rgb" / "#rrggbb" / "rgb(a)" → [r, g, b], or null. */
export function parseRgb(color: string): [number, number, number] | null {
  const v = color.trim()
  let m = /^#([0-9a-f]{3,4})$/i.exec(v)
  if (m) {
    const [r, g, b] = [...m[1]].map((c) => Number.parseInt(c + c, 16))
    return [r, g, b]
  }
  m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(v)
  if (m) {
    const n = Number.parseInt(m[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(v)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])].map((n) => Math.min(255, n)) as [number, number, number]
  return null
}

/** WCAG contrast ratio of two colours (1–21), or null when one can't be read. */
export function contrastRatio(a: string, b: string): number | null {
  const ca = parseRgb(a)
  const cb = parseRgb(b)
  if (!ca || !cb) return null
  const lum = ([r, g, bl]: [number, number, number]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(bl)
  const [hi, lo] = [lum(ca), lum(cb)].sort((x, y) => y - x)
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
}

/** Normal-size text needs 4.5:1 (WCAG AA). */
export const MIN_CONTRAST = 4.5

// ============================================================
// Custom styles (§4.5) — "save formatted text as a named style"
// ============================================================

/** The look of the selection as the props of a custom style. */
export function stylePropsFromSelection(state: EditorState): StyleProps {
  const props: StyleProps = {}
  const ts = markAttrsAt(state, "textStyle")
  const inline = (ts?.inline as Partial<InlineStyle> | null) ?? null
  if (inline?.font) props.font = inline.font
  if (inline?.fw) props.weight = inline.fw
  if (inline?.fs) props.size = { d: inline.fs }
  if (inline?.ls !== null && inline?.ls !== undefined) props.ls = inline.ls
  if (inline?.case) props.case = inline.case
  if (typeof ts?.color === "string" && ts.color) props.color = ts.color
  if (markAttrsAt(state, "bold") && !props.weight) props.weight = 700
  if (markAttrsAt(state, "italic")) props.italic = true
  if (markAttrsAt(state, "underline")) props.deco = "underline"
  const hl = markAttrsAt(state, "highlight")
  if (hl && typeof hl.color === "string") props.bg = hl.color
  return props
}

/** A fresh, valid custom-style id ("s-k3j9x2"); the stored name carries the real label. */
export function newCustomStyleId(existing: readonly string[]): string {
  for (let i = 0; i < 20; i++) {
    const id = `s-${Math.random().toString(36).slice(2, 8)}`
    if (!existing.includes(id) && CUSTOM_STYLE_ID.test(id)) return id
  }
  return `s-${Date.now().toString(36)}`
}

/** How many places use each custom style (for "used N times"). */
export function countCustomStyleUses(doc: PMNode): Record<string, number> {
  const out: Record<string, number> = {}
  doc.descendants((node) => {
    if (!node.isText) return true
    for (const m of node.marks) {
      if (m.type.name === "customStyle" && typeof m.attrs.id === "string") out[m.attrs.id] = (out[m.attrs.id] ?? 0) + 1
    }
    return false
  })
  return out
}
