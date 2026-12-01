import { Extension, type AnyExtension, type Editor } from "@tiptap/core"
import Placeholder from "@tiptap/extension-placeholder"
import { Fragment, type Node as PMNode } from "@tiptap/pm/model"
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state"
import type { EditorView, NodeView } from "@tiptap/pm/view"

import { NS } from "@/components/about/about-strings"
import { cleanPastedHtml } from "@/components/about/rich-page/paste"
import {
  Card,
  cardGroupWrapperAttrs,
  cardImageAttrs,
  createRichPageExtensions,
  FREE_LAYOUTS,
  normalizeCardAttrs,
  normalizeCardGroupAttrs,
  normalizeImageAttrs,
  RANGES,
  VideoEmbed,
} from "@/lib/rich-page/schema"

const S = NS.richPage

/**
 * Callbacks the React designer gives the editor: file uploads (images,
 * dropped/pasted or picked for a card) and the link dialog.
 */
export type RichPageEditorHooks = {
  /** Upload one image file; resolves with its URL and pixel size. */
  uploadImage: (file: File) => Promise<{ src: string; width?: number; height?: number }>
  /** Ask the designer to pick + upload an image for the card at `pos`. */
  pickCardImage: (pos: number) => void
  openLinkDialog: () => void
}

/**
 * The shared schema (lib/rich-page/schema.ts — identical to the website's)
 * plus editor-only behaviour. Nothing here changes the stored HTML: node views
 * render the same `rc-*` elements and only add non-editable controls.
 */
export function createRichPageEditorExtensions(hooks: RichPageEditorHooks): AnyExtension[] {
  const base = createRichPageExtensions().filter(
    (ext) => ext.name !== "card" && ext.name !== "videoEmbed",
  )
  return [
    ...base,
    Card.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new CardView(node, view, getPos as () => number | undefined, hooks)
      },
    }),
    VideoEmbed.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new VideoView(node, view, getPos as () => number | undefined)
      },
    }),
    Placeholder.configure({
      includeChildren: true,
      showOnlyCurrent: false,
      placeholder: ({ editor, node }) => {
        if (node.type.name === "cardTitle") return S.cards.titlePlaceholder
        if (node.type.name === "cardText") return S.cards.textPlaceholder
        return editor.isEmpty ? S.designer.placeholder : ""
      },
    }),
    RichPageBehaviour.configure({ hooks }),
  ]
}

// ============================================================
// Card node view — same <article class="rc-card"> + editor controls
// ============================================================

class CardView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private media: HTMLElement
  private chrome: HTMLElement
  private linkBadge: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private hooks: RichPageEditorHooks,
  ) {
    this.dom = document.createElement("article")
    this.media = document.createElement("div")
    this.contentDOM = document.createElement("div")
    this.contentDOM.className = "rc-card-body"
    this.chrome = document.createElement("div")
    this.chrome.className = "rc-card-chrome"
    this.chrome.contentEditable = "false"
    this.linkBadge = document.createElement("span")
    this.linkBadge.className = "rc-card-link-badge"
    this.linkBadge.contentEditable = "false"
    this.linkBadge.setAttribute("aria-hidden", "true")

    const handle = document.createElement("button")
    handle.type = "button"
    handle.className = "rc-card-handle"
    handle.title = S.cards.drag
    handle.setAttribute("aria-label", S.cards.drag)
    handle.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="3" r="1.4"/><circle cx="11" cy="3" r="1.4"/><circle cx="5" cy="8" r="1.4"/><circle cx="11" cy="8" r="1.4"/><circle cx="5" cy="13" r="1.4"/><circle cx="11" cy="13" r="1.4"/></svg>'
    handle.addEventListener("pointerdown", (e) => this.startReorder(e))
    this.chrome.appendChild(handle)

    this.dom.append(this.media, this.contentDOM, this.chrome, this.linkBadge)
    this.render()
  }

  private render() {
    const a = normalizeCardAttrs(this.node.attrs)
    this.dom.className = "rc-card"
    if (a.decorative) this.dom.setAttribute("data-decorative", "true")
    else this.dom.removeAttribute("data-decorative")

    this.media.replaceChildren()
    this.media.contentEditable = "false"
    if (a.src) {
      this.media.className = "rc-card-media"
      const img = document.createElement("img")
      for (const [k, v] of Object.entries(cardImageAttrs(a))) img.setAttribute(k, v)
      img.draggable = false
      this.media.appendChild(img)
      this.media.onclick = () => this.selectCard()
    } else {
      // Editor-only empty state — absent from the preview and the website.
      this.media.className = "rc-card-media rc-card-media-empty"
      const add = document.createElement("button")
      add.type = "button"
      add.textContent = `+ ${S.cards.addImage}`
      add.addEventListener("click", (e) => {
        e.preventDefault()
        const pos = this.getPos()
        if (pos != null) this.hooks.pickCardImage(pos)
      })
      this.media.appendChild(add)
      this.media.onclick = null
    }
    this.linkBadge.textContent = a.href ? `🔗 ${a.href}` : ""
    this.linkBadge.hidden = !a.href
  }

  private selectCard() {
    const pos = this.getPos()
    if (pos == null) return
    // Caret into the title so the card toolbar opens for this card.
    const tr = this.view.state.tr.setSelection(
      Selection.near(this.view.state.doc.resolve(pos + 2)),
    )
    this.view.dispatch(tr)
    this.view.focus()
  }

  /** Pointer drag on the handle — reorders cards inside the group (mouse + touch). */
  private startReorder(e: PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    const group = this.dom.parentElement
    if (!group) return
    const cards = Array.from(group.children).filter((c) =>
      c.classList.contains("rc-card"),
    ) as HTMLElement[]
    const from = cards.indexOf(this.dom)
    let to = from
    let marked: HTMLElement | null = null
    this.dom.classList.add("rc-card-dragging")

    const clear = () => {
      marked?.classList.remove("rc-drop-before", "rc-drop-after")
      marked = null
    }
    const move = (ev: PointerEvent) => {
      let best = from
      let bestDist = Infinity
      cards.forEach((card, i) => {
        const r = card.getBoundingClientRect()
        const d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2))
        if (d < bestDist) {
          bestDist = d
          best = i
        }
      })
      clear()
      to = best
      if (best !== from) {
        marked = cards[best]
        marked.classList.add(best < from ? "rc-drop-before" : "rc-drop-after")
      }
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointercancel", up)
      clear()
      this.dom.classList.remove("rc-card-dragging")
      const pos = this.getPos()
      if (pos == null || to === from) return
      const $pos = this.view.state.doc.resolve(pos)
      moveCard(this.view, $pos.before($pos.depth), from, to)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
    window.addEventListener("pointercancel", up, { once: true })
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  stopEvent(event: Event) {
    const target = event.target as HTMLElement | null
    return !!target && !this.contentDOM.contains(target)
  }

  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: Node }) {
    if (mutation.type === "selection") return false
    return !this.contentDOM.contains(mutation.target)
  }
}

/** Move the card at index `from` to `to` inside the group at `groupPos`. */
export function moveCard(view: EditorView, groupPos: number, from: number, to: number) {
  const group = view.state.doc.nodeAt(groupPos)
  if (!group || group.type.name !== "cardGroup") return
  const cards: PMNode[] = []
  group.forEach((c) => cards.push(c))
  if (to < 0 || to >= cards.length || from === to) return
  const [moved] = cards.splice(from, 1)
  cards.splice(to, 0, moved)
  const tr = view.state.tr.replaceWith(
    groupPos + 1,
    groupPos + group.nodeSize - 1,
    Fragment.from(cards),
  )
  // Keep the caret in the moved card's title.
  let at = groupPos + 1
  for (let i = 0; i < to; i++) at += cards[i].nodeSize
  view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(at + 2))))
}

// ============================================================
// Video node view — the player plus a shield so a click selects it
// ============================================================

class VideoView implements NodeView {
  dom: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("div")
    this.render()
  }

  private render() {
    const spec = VideoEmbed.config.renderHTML!.call(
      // renderHTML only reads `node`.
      {} as never,
      { node: this.node, HTMLAttributes: {} },
    ) as [string, Record<string, string>, [string, Record<string, string>]]
    const [, wrapperAttrs, [, iframeAttrs]] = spec
    for (const a of Array.from(this.dom.attributes)) this.dom.removeAttribute(a.name)
    for (const [k, v] of Object.entries(wrapperAttrs)) this.dom.setAttribute(k, v)
    const iframe = document.createElement("iframe")
    for (const [k, v] of Object.entries(iframeAttrs)) iframe.setAttribute(k, v)
    const shield = document.createElement("div")
    shield.className = "rc-video-shield"
    shield.addEventListener("mousedown", (e) => {
      e.preventDefault()
      const pos = this.getPos()
      if (pos == null) return
      this.view.dispatch(
        this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)),
      )
      this.view.focus()
    })
    this.dom.replaceChildren(iframe, shield)
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    const changed = node.attrs.id !== this.node.attrs.id || node.attrs.provider !== this.node.attrs.provider || node.attrs.title !== this.node.attrs.title
    this.node = node
    if (changed) this.render()
    return true
  }

  selectNode() {
    this.dom.classList.add("ProseMirror-selectednode")
  }

  deselectNode() {
    this.dom.classList.remove("ProseMirror-selectednode")
  }

  stopEvent() {
    return true
  }

  ignoreMutation() {
    return true
  }
}

// ============================================================
// Image helpers — shared by the keyboard, the overlay and the toolbar
// ============================================================

export type SelectedImage = { pos: number; node: PMNode }

export function selectedImage(state: EditorState): SelectedImage | null {
  const sel = state.selection
  return sel instanceof NodeSelection && sel.node.type.name === "pageImage"
    ? { pos: sel.from, node: sel.node }
    : null
}

/** Can an inline image live at this position (paragraph / heading text)? */
export function acceptsImage(state: EditorState, pos: number): boolean {
  const $pos = state.doc.resolve(pos)
  const parent = $pos.parent
  const type = state.schema.nodes.pageImage
  return (
    parent.isTextblock &&
    (parent.type.name === "paragraph" || parent.type.name === "heading") &&
    parent.canReplaceWith($pos.index(), $pos.index(), type)
  )
}

/**
 * Move the image at `from` to `to` (a position in the ORIGINAL document) in one
 * undoable transaction, optionally changing attributes on the way.
 */
export function moveImage(
  view: EditorView,
  from: number,
  to: number,
  attrs?: Record<string, unknown>,
): boolean {
  const { state } = view
  const node = state.doc.nodeAt(from)
  if (!node || node.type.name !== "pageImage") return false
  if (!acceptsImage(state, to)) return false
  const next = attrs ? node.type.create({ ...node.attrs, ...attrs }) : node
  const tr: Transaction = state.tr
  if (to === from || to === from + node.nodeSize) {
    if (!attrs) return true
    tr.setNodeMarkup(from, undefined, next.attrs)
    tr.setSelection(NodeSelection.create(tr.doc, from))
  } else {
    tr.delete(from, from + node.nodeSize)
    const at = tr.mapping.map(to)
    tr.insert(at, next)
    tr.setSelection(NodeSelection.create(tr.doc, at))
  }
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Start position of the paragraph/heading before/after the one holding `pos`. */
export function neighbourBlockStart(
  state: EditorState,
  pos: number,
  direction: -1 | 1,
): number | null {
  const $pos = state.doc.resolve(pos)
  const current = $pos.before($pos.depth)
  let found: number | null = null
  state.doc.descendants((node, nodePos) => {
    if (found != null && direction === 1) return false
    if (!node.isTextblock || !["paragraph", "heading"].includes(node.type.name)) return true
    if (direction === -1 && nodePos < current) found = nodePos + 1
    if (direction === 1 && nodePos > current && found == null) found = nodePos + 1
    return false
  })
  return found
}

// ============================================================
// Behaviour: paste/drop uploads, paste cleanup, keyboard image moves
// ============================================================

const behaviourKey = new PluginKey("richPageBehaviour")

const RichPageBehaviour = Extension.create<{ hooks: RichPageEditorHooks | null }>({
  name: "richPageBehaviour",

  addOptions() {
    return { hooks: null }
  },

  addKeyboardShortcuts() {
    const nudge = (dx: number, dy: number, big: boolean) => ({ editor }: { editor: Editor }) =>
      nudgeImage(editor, dx, dy, big)
    const step = (direction: -1 | 1, vertical: boolean, big: boolean) => ({ editor }: { editor: Editor }) =>
      stepFlowImage(editor, direction, vertical, big)
    return {
      "Mod-k": () => {
        this.options.hooks?.openLinkDialog()
        return true
      },
      ArrowLeft: nudge(-1, 0, false),
      ArrowRight: nudge(1, 0, false),
      ArrowUp: nudge(0, -1, false),
      ArrowDown: nudge(0, 1, false),
      "Shift-ArrowLeft": nudge(-1, 0, true),
      "Shift-ArrowRight": nudge(1, 0, true),
      "Shift-ArrowUp": nudge(0, -1, true),
      "Shift-ArrowDown": nudge(0, 1, true),
      "Alt-ArrowUp": step(-1, true, false),
      "Alt-ArrowDown": step(1, true, false),
      "Alt-ArrowLeft": step(-1, false, false),
      "Alt-ArrowRight": step(1, false, false),
      "Alt-Shift-ArrowUp": step(-1, true, true),
      "Alt-Shift-ArrowDown": step(1, true, true),
      "Alt-Shift-ArrowLeft": step(-1, false, true),
      "Alt-Shift-ArrowRight": step(1, false, true),
    }
  },

  addProseMirrorPlugins() {
    const hooks = this.options.hooks
    const insertFiles = (view: EditorView, files: File[], at: number | null) => {
      const images = files.filter((f) => f.type.startsWith("image/"))
      if (!images.length || !hooks) return false
      void (async () => {
        for (const file of images) {
          const res = await hooks.uploadImage(file)
          const attrs = normalizeImageAttrs({
            src: res.src,
            naturalWidth: res.width,
            naturalHeight: res.height,
          })
          const node = view.state.schema.nodes.pageImage.create(attrs)
          const pos = at != null && acceptsImage(view.state, at) ? at : view.state.selection.from
          const tr = view.state.tr.insert(pos, node)
          view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView())
        }
      })().catch(() => {
        /* the designer's uploadImage shows the error toast */
      })
      return true
    }
    return [
      new Plugin({
        key: behaviourKey,
        props: {
          transformPastedHTML: (html) => cleanPastedHtml(html),
          handlePaste: (view, event) => {
            const files = Array.from(event.clipboardData?.files ?? [])
            if (!files.length) return false
            const handled = insertFiles(view, files, null)
            if (handled) event.preventDefault()
            return handled
          },
          handleDrop: (view, event, _slice, moved) => {
            if (moved) return false
            const files = Array.from(event.dataTransfer?.files ?? [])
            if (!files.length) return false
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null
            const handled = insertFiles(view, files, at)
            if (handled) event.preventDefault()
            return handled
          },
        },
      }),
    ]
  },
})

/** Arrow keys on a behind / in-front image: move it 4px (Shift: 24px). */
function nudgeImage(editor: Editor, dx: number, dy: number, big: boolean): boolean {
  const sel = selectedImage(editor.state)
  if (!sel || !FREE_LAYOUTS.includes(sel.node.attrs.layout)) return false
  const dom = editor.view.nodeDOM(sel.pos) as HTMLElement | null
  const anchor = dom?.offsetParent as HTMLElement | null
  const px = big ? 24 : 4
  const w = anchor?.clientWidth || 600
  const h = anchor?.clientHeight || 100
  const a = normalizeImageAttrs(sel.node.attrs)
  const round = (n: number) => Math.round(n * 10) / 10
  const x = Math.min(RANGES.x.max, Math.max(RANGES.x.min, round(a.x + (dx * px * 100) / w)))
  const y = Math.min(RANGES.y.max, Math.max(RANGES.y.min, round(a.y + (dy * px * 100) / h)))
  editor
    .chain()
    .command(({ tr }) => {
      tr.setNodeMarkup(sel.pos, undefined, { ...sel.node.attrs, x, y })
      tr.setSelection(NodeSelection.create(tr.doc, sel.pos))
      return true
    })
    .run()
  return true
}

/**
 * Alt + arrows on an in-flow image: ←/→ moves it one character (Shift: one
 * word), ↑/↓ to the start of the previous / next paragraph (Shift: three).
 */
function stepFlowImage(editor: Editor, direction: -1 | 1, vertical: boolean, big: boolean): boolean {
  const sel = selectedImage(editor.state)
  if (!sel || FREE_LAYOUTS.includes(sel.node.attrs.layout)) return false
  const { state, view } = editor
  if (vertical) {
    let target: number | null = sel.pos
    for (let i = 0; i < (big ? 3 : 1) && target != null; i++) {
      const next: number | null = neighbourBlockStart(state, target, direction)
      if (next == null) break
      target = next
    }
    if (target == null || target === sel.pos) return true
    moveImage(view, sel.pos, target)
    return true
  }
  // Horizontal: by character, or by word with Shift — inside the same block.
  const $pos = state.doc.resolve(sel.pos)
  const start = $pos.start()
  const end = $pos.end()
  const text = $pos.parent.textBetween(0, $pos.parent.content.size, " ", " ")
  let offset = sel.pos - start
  if (direction === 1) offset += sel.node.nodeSize
  if (big) {
    const re = direction === 1 ? /\s+\S/g : /\S\s+/g
    const positions = [...text.matchAll(re)].map((m) => m.index! + (direction === 1 ? m[0].length - 1 : 1))
    const next = direction === 1 ? positions.find((p) => p > offset) : positions.reverse().find((p) => p < offset)
    offset = next ?? (direction === 1 ? end - start : 0)
  } else {
    offset += direction
  }
  const target = Math.min(end, Math.max(start, start + offset))
  moveImage(view, sel.pos, target)
  return true
}

export function cardGroupAttrsOf(node: PMNode) {
  return normalizeCardGroupAttrs(node.attrs)
}

export { cardGroupWrapperAttrs }
