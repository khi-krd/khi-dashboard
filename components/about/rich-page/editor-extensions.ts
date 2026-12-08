import { Extension, getMarkRange, type AnyExtension, type Editor } from "@tiptap/core"
import Placeholder from "@tiptap/extension-placeholder"
import { TableView } from "@tiptap/extension-table"
import { Fragment, type Node as PMNode } from "@tiptap/pm/model"
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state"
import type { EditorView, NodeView, ViewMutationRecord } from "@tiptap/pm/view"

import { NS } from "@/components/about/about-strings"
import { confirmDelete } from "@/components/about/rich-page/delete"
import { applySectionPreset, presetOf, SECTION_PRESETS } from "@/lib/rich-page-section-presets"
import {
  currentDevice,
  freeActivePlugin,
  freeItemContext,
  FreeItemView,
  measureFreeFit,
  tidyFloatedCards,
  nudgeFreeItem,
} from "@/components/about/rich-page/free-items"
import { beginFloatDrag, floatCard, insertFloatingTextBoxAt } from "@/components/about/rich-page/float"
import { dropFiles, isMediaFile } from "@/components/about/rich-page/file-drop"
import { UploadPlaceholders } from "@/components/about/rich-page/upload-placeholders"
import { VideoLinkPaste } from "@/components/about/rich-page/video-links"
import { ColumnsView, SectionInserts, SpacerView } from "@/components/about/rich-page/layout-blocks"
import { cleanPastedHtml } from "@/components/about/rich-page/paste"
import { textToolExtensions } from "@/components/about/rich-page/text-extensions"
import {
  Card,
  cardGroupWrapperAttrs,
  cardIconAttrs,
  cardImageAttrs,
  BUTTON_ICON_PATHS,
  createRichPageExtensions,
  DEFAULT_SECTION_ATTRS,
  FREE_LAYOUTS,
  normalizeCardAttrs,
  normalizeCardGroupAttrs,
  normalizeFreeItemAttrs,
  normalizeImageAttrs,
  normalizeSectionAttrs,
  normalizeTableAttrs,
  normalizeButtonAttrs,
  BUTTON_GROUP_ALIGNS,
  BUTTON_ICONS,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  ButtonGroup,
  PageButton,
  PageSection,
  PageTable,
  tableWrapperAttrs,
  RANGES,
  SECTION_BGS,
  SECTION_HIDES,
  SECTION_KINDS,
  SECTION_PADS,
  DIVIDER_POSITIONS,
  SECTION_DIVIDERS,
  SECTION_MARGIN,
  SECTION_WIDTHS,
  sectionWrapperAttrs,
  ANIM_KINDS,
  Columns,
  DEFAULT_FREE_ITEM,
  freeBoxToString,
  FreeItem,
  Spacer,
  VideoEmbed,
  normalizeVideoEmbed,
  type AnimKind,
  type SectionAttrs,
  type SectionBg,
  type SectionDivider,
  type SectionHide,
  type SectionKind,
  type SectionPad,
  type SectionWidth,
} from "@/lib/rich-page/schema"
import { AudioBlock, BeforeAfter, ContactBlock, ContactFormBlock, PdfBlock, QrBlock, ReadMore, Snippet } from "@/lib/rich-page/extras"
import { onSnippetsChange, snippetText } from "@/components/about/rich-page/snippet-store"
import {
  audioDataAttrs,
  beforeAfterDataAttrs,
  contactDataAttrs,
  contactFormDataAttrs,
  expandExtras,
  normalizeAudio,
  normalizeBeforeAfter,
  normalizeContact,
  normalizeContactForm,
  normalizePdf,
  normalizeQr,
  pdfDataAttrs,
  qrDataAttrs,
} from "@/lib/rich-page/extras-render"
import { siteOrigin } from "@/lib/site-origin"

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
  /** Ask the designer for any stored image URL (media library / upload). */
  pickMedia: (cb: (url: string) => void) => void
  /** Upload any file (a section's background video …); resolves with its URL. */
  uploadFile: (file: File) => Promise<string>
  openLinkDialog: () => void
}

/**
 * The shared schema (lib/rich-page/schema.ts — identical to the website's)
 * plus editor-only behaviour. Nothing here changes the stored HTML: node views
 * render the same `rc-*` elements and only add non-editable controls.
 */
export function createRichPageEditorExtensions(hooks: RichPageEditorHooks): AnyExtension[] {
  const base = createRichPageExtensions().filter(
    (ext) =>
      ext.name !== "card" &&
      ext.name !== "videoEmbed" &&
      ext.name !== "pageSection" &&
      ext.name !== "table" &&
      ext.name !== "spacer" &&
      ext.name !== "columns" &&
      ext.name !== "buttonGroup" &&
      ext.name !== "pageButton" &&
      ext.name !== "freeItem" &&
      ext.name !== "readMore" &&
      ext.name !== "contactBlock" &&
      ext.name !== "qrBlock" &&
      ext.name !== "beforeAfter" &&
      ext.name !== "audioBlock" &&
      ext.name !== "pdfBlock" &&
      ext.name !== "contactForm" &&
      ext.name !== "snippet",
  )
  return [
    ...base,
    PageSection.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new SectionView(node, view, getPos as () => number | undefined, hooks)
      },
    }),
    Card.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new CardView(node, view, getPos as () => number | undefined, hooks)
      },
    }),
    ReadMore.extend({
      addNodeView() {
        return ({ node }) => new ReadMoreView(node)
      },
    }),
    ContactBlock.extend({
      addNodeView() {
        return ({ node, view }) => new DrawnExtraView(node, view, "contact")
      },
    }),
    QrBlock.extend({
      addNodeView() {
        return ({ node, view }) => new DrawnExtraView(node, view, "qr")
      },
    }),
    BeforeAfter.extend({
      addNodeView() {
        return ({ node, view }) => new DrawnExtraView(node, view, "ba")
      },
    }),
    AudioBlock.extend({
      addNodeView() {
        return ({ node, view }) => new DrawnExtraView(node, view, "audio")
      },
    }),
    PdfBlock.extend({
      addNodeView() {
        return ({ node, view }) => new DrawnExtraView(node, view, "pdf")
      },
    }),
    Snippet.extend({
      addNodeView() {
        return ({ node, view }) => new SnippetView(node, view)
      },
    }),
    ContactFormBlock.extend({
      addNodeView() {
        return ({ node, view }) => new DrawnExtraView(node, view, "cform")
      },
    }),
    VideoEmbed.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new VideoView(node, view, getPos as () => number | undefined)
      },
    }),
    Columns.extend({
      addNodeView() {
        return ({ node }) => new ColumnsView(node)
      },
    }),
    Spacer.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new SpacerView(node, view, getPos as () => number | undefined)
      },
    }),
    ButtonGroup.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new ButtonGroupView(node, view, getPos as () => number | undefined)
      },
    }),
    PageButton.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new PageButtonView(node, view, getPos as () => number | undefined)
      },
    }),
    PageTable.extend({
      addOptions() {
        return { ...this.parent?.(), resizable: true, View: RcTableView }
      },
    }),
    FreeItem.extend({
      addNodeView() {
        return ({ node, view, getPos }) =>
          new FreeItemView(node, view, getPos as () => number | undefined)
      },
    }),
    FreeLayoutKeys,
    SelectWithinKeys,
    FreeFit,
    SectionInserts,
    UploadPlaceholders,
    VideoLinkPaste,
    Placeholder.configure({
      includeChildren: true,
      showOnlyCurrent: false,
      placeholder: ({ editor, node, pos }) => {
        if (node.type.name === "cardTitle") return S.cards.titlePlaceholder
        if (node.type.name === "cardText") return S.cards.textPlaceholder
        const parent = editor.state.doc.resolve(pos).parent.type.name
        if (parent === "column") return S.layout.columnPlaceholder
        // A fresh text box says where to type (editor-only: the hint is a decoration, never saved).
        if (parent === "textBox" && node.type.name === "paragraph") return S.designer.placeholder
        return editor.isEmpty ? S.designer.placeholder : ""
      },
    }),
    RichPageBehaviour.configure({ hooks }),
    ConfirmBlockDelete,
    ...textToolExtensions(NS.richPage.crumbs.names),
  ]
}

// ============================================================
// Select all — inside the box you are working in
// ============================================================

/** The blocks that hold a text of their own: Ctrl/Cmd+A inside one selects that text first. */
const SELECT_WITHIN = new Set(["textBox", "card", "freeItem"])

/**
 * Ctrl/Cmd+A while the caret is in a text box, a card or a floating item selects that block's own
 * text, like a text frame in a design tool; pressed again when all of it is already selected, it
 * widens to the enclosing block, and finally to the whole page. Null = nothing narrower than the
 * page applies (the ordinary select-all runs).
 */
export function selectWithinTr(state: EditorState): Transaction | null {
  const { selection, doc } = state
  if (selection instanceof NodeSelection) return null
  const { $from, $to } = selection
  for (let d = $from.sharedDepth($to.pos); d > 0; d--) {
    if (!SELECT_WITHIN.has($from.node(d).type.name)) continue
    const next = TextSelection.between(doc.resolve($from.start(d)), doc.resolve($from.end(d)))
    if (next.eq(selection) || next.empty) continue
    return state.tr.setSelection(next)
  }
  return null
}

const SelectWithinKeys = Extension.create({
  name: "selectWithinKeys",
  // Before the editor's own select-all.
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      "Mod-a": ({ editor }) => {
        const tr = selectWithinTr(editor.state)
        if (!tr) return false
        editor.view.dispatch(tr.scrollIntoView())
        return true
      },
    }
  },
})

// ============================================================
// Free layout — arrow-key nudge, Ctrl/Cmd+D duplicate, auto-fit
// ============================================================

/**
 * Arrow keys move a floating item 1px (Shift = 10px) — when the item itself is selected (click its
 * move handle), or with Alt held while typing inside it. A plain arrow inside a text box moves the
 * caret through the text, as it should: it used to push the whole box around instead.
 */
const FreeLayoutKeys = Extension.create({
  name: "freeLayoutKeys",

  addKeyboardShortcuts() {
    const nudge = (dx: number, dy: number, needsAlt = false) =>
      ({ editor }: { editor: Editor }) => {
        const ctx = freeItemContext(editor.state)
        if (!ctx) return false
        if (!needsAlt && !(editor.state.selection instanceof NodeSelection)) return false
        const a = normalizeFreeItemAttrs(ctx.node.attrs)
        if (a.lock) return true
        const dev = currentDevice(editor.view.dom)
        nudgeFreeItem(editor.view, ctx.pos, ctx.node, dev, dx, dy)
        return true
      }
    return {
      ArrowLeft: nudge(-1, 0),
      ArrowRight: nudge(1, 0),
      ArrowUp: nudge(0, -1),
      ArrowDown: nudge(0, 1),
      "Shift-ArrowLeft": nudge(-10, 0),
      "Shift-ArrowRight": nudge(10, 0),
      "Shift-ArrowUp": nudge(0, -10),
      "Shift-ArrowDown": nudge(0, 10),
      "Alt-ArrowLeft": nudge(-1, 0, true),
      "Alt-ArrowRight": nudge(1, 0, true),
      "Alt-ArrowUp": nudge(0, -1, true),
      "Alt-ArrowDown": nudge(0, 1, true),
      "Alt-Shift-ArrowLeft": nudge(-10, 0, true),
      "Alt-Shift-ArrowRight": nudge(10, 0, true),
      "Alt-Shift-ArrowUp": nudge(0, -10, true),
      "Alt-Shift-ArrowDown": nudge(0, 10, true),
      "Mod-d": ({ editor }) => {
        const ctx = freeItemContext(editor.state)
        if (!ctx) return false
        const copy = ctx.node.copy(ctx.node.content)
        editor.view.dispatch(
          editor.view.state.tr.insert(ctx.pos + ctx.node.nodeSize, copy),
        )
        return true
      },
    }
  },
})

/**
 * After every doc change, re-measure free sections for the visible device
 * (rAF-debounced) so the stored aspect-ratio always fits the lowest item.
 */
const FreeFit = Extension.create({
  name: "freeFit",

  addProseMirrorPlugins() {
    let scheduled = false
    return [
      freeActivePlugin(),
      new Plugin({
        key: new PluginKey("richPageFreeFit"),
        view: (view) => ({
          update: () => {
            if (scheduled) return
            scheduled = true
            requestAnimationFrame(() => {
              scheduled = false
              if (view.isDestroyed || !view.dom.isConnected) return
              // A tidied card dispatches; that change brings this plugin back for the fit.
              if (!tidyFloatedCards(view)) measureFreeFit(view)
            })
          },
          destroy: () => {
            scheduled = false
          },
        }),
      }),
    ]
  },
})

// ============================================================
// Deleting blocks — confirmed first, one undo step, Undo in the toast
// ============================================================

export { confirmDelete }

const DELETE_MESSAGE: Record<string, () => string> = {
  pageSection: () => S.section.deleteConfirm,
  cardGroup: () => S.deletes.cards,
  videoEmbed: () => S.deletes.video,
  pageImage: () => S.deletes.image,
  columns: () => S.deletes.columns,
  spacer: () => S.deletes.spacer,
}

/** Backspace / Delete on a selected block asks first (runs before the core keymap). */
const ConfirmBlockDelete = Extension.create({
  name: "confirmBlockDelete",
  priority: 1000,

  addKeyboardShortcuts() {
    const run = ({ editor }: { editor: Editor }) => {
      const sel = editor.state.selection
      const message = sel instanceof NodeSelection ? DELETE_MESSAGE[sel.node.type.name] : undefined
      if (!message) return false
      // Handled either way: a declined confirm keeps the block.
      confirmDelete(editor.view, message(), () => editor.commands.deleteSelection())
      return true
    }
    return { Backspace: run, Delete: run }
  },
})

// ============================================================
// Card node view — same <article class="rc-card"> + editor controls
// ============================================================

/** The last press on a picture/text divider: two quick presses in one place = back to automatic. */
let lastSplitPress = { t: 0, x: 0, y: 0 }

class CardView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private media: HTMLElement
  /** The line between picture and text in a sized box: drag it to set the picture's height. */
  private split: HTMLElement
  private splitTag: HTMLElement
  private chrome: HTMLElement
  private linkBadge: HTMLElement
  private badge: HTMLElement
  private iconEl: HTMLElement
  private btnEl: HTMLElement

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
    this.badge = document.createElement("span")
    this.badge.className = "rc-card-badge"
    this.badge.contentEditable = "false"
    this.badge.setAttribute("aria-hidden", "true")
    this.iconEl = document.createElement("span")
    this.iconEl.className = "rc-card-icon-wrap"
    this.iconEl.contentEditable = "false"
    this.iconEl.setAttribute("aria-hidden", "true")
    this.btnEl = document.createElement("span")
    this.btnEl.className = "rc-card-btn-wrap"
    this.btnEl.contentEditable = "false"
    this.btnEl.setAttribute("aria-hidden", "true")

    this.split = document.createElement("div")
    this.split.className = "rc-card-split"
    this.split.contentEditable = "false"
    this.split.title = S.cards.splitHint
    this.split.setAttribute("role", "separator")
    this.split.setAttribute("aria-label", S.cards.picHeight)
    this.splitTag = document.createElement("span")
    this.splitTag.className = "rc-card-split-tag"
    this.splitTag.dir = "ltr"
    const grip = document.createElement("span")
    grip.className = "rc-card-split-grip"
    grip.setAttribute("aria-hidden", "true")
    this.split.append(grip, this.splitTag)
    this.split.addEventListener("pointerdown", (e) => this.startSplit(e))
    this.split.addEventListener("click", (e) => e.stopPropagation())
    this.split.addEventListener("dblclick", (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.setPic(0)
    })

    const handle = document.createElement("button")
    handle.type = "button"
    handle.className = "rc-card-handle"
    handle.title = S.cards.drag
    handle.setAttribute("aria-label", S.cards.drag)
    handle.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="3" r="1.4"/><circle cx="11" cy="3" r="1.4"/><circle cx="5" cy="8" r="1.4"/><circle cx="11" cy="8" r="1.4"/><circle cx="5" cy="13" r="1.4"/><circle cx="11" cy="13" r="1.4"/></svg>'
    handle.addEventListener("pointerdown", (e) => {
      // Alt = take the card out of its row and carry it anywhere on the page.
      if (e.altKey) this.startFloat(e)
      else this.startReorder(e)
    })
    const floatGrip = document.createElement("button")
    floatGrip.type = "button"
    floatGrip.className = "rc-card-handle rc-card-float"
    floatGrip.title = NS.richPage.float.grip
    floatGrip.setAttribute("aria-label", NS.richPage.float.grip)
    floatGrip.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5v13M1.5 8h13M8 1.5 6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
    floatGrip.addEventListener("pointerdown", (e) => this.startFloat(e))
    this.chrome.append(floatGrip, handle)

    this.dom.append(this.badge, this.media, this.iconEl, this.contentDOM, this.btnEl, this.chrome, this.linkBadge)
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
      this.media.append(img, this.split)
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

    this.badge.textContent = a.badge
    this.badge.hidden = !a.badge
    if (a.icon !== "none") {
      this.iconEl.replaceChildren()
      this.iconEl.className = "rc-card-icon-wrap"
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
      for (const [k, v] of Object.entries(cardIconAttrs(a.icon))) svg.setAttribute(k, v)
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
      path.setAttribute("d", BUTTON_ICON_PATHS[a.icon as Exclude<typeof a.icon, "none">])
      svg.appendChild(path)
      this.iconEl.appendChild(svg)
    } else {
      this.iconEl.replaceChildren()
      this.iconEl.className = "rc-card-icon-wrap"
      this.iconEl.hidden = true
    }
    if (a.icon !== "none") this.iconEl.hidden = false
    if (a.btnLabel && a.btnHref) {
      this.btnEl.hidden = false
      const btn = document.createElement("span")
      btn.className = `rc-btn rc-card-btn`
      btn.setAttribute("data-variant", a.btnVariant)
      btn.textContent = a.btnLabel
      this.btnEl.replaceChildren(btn)
    } else {
      this.btnEl.replaceChildren()
      this.btnEl.hidden = true
    }
  }

  /** The row this card belongs to: its position and node. */
  private group(): { pos: number; node: PMNode } | null {
    const pos = this.getPos()
    if (pos == null) return null
    const $pos = this.view.state.doc.resolve(pos)
    const groupPos = $pos.before($pos.depth)
    const node = this.view.state.doc.nodeAt(groupPos)
    return node && node.type.name === "cardGroup" ? { pos: groupPos, node } : null
  }

  /** The row's picture height: a share of the box (RANGES.pic), 0 = automatic. One undo step. */
  private setPic(pic: number) {
    const g = this.group()
    if (!g || (Number(g.node.attrs.pic) || 0) === pic) return
    this.view.dispatch(this.view.state.tr.setNodeMarkup(g.pos, undefined, { ...g.node.attrs, pic }))
  }

  /**
   * Drag the line between picture and text (a card in a box with its own height): the picture's
   * share of the box follows the pointer, previewed on the row every move and written once on
   * release. Double-click puts it back to automatic.
   */
  private startSplit(e: PointerEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const row = this.dom.parentElement
    if (!row || !row.classList.contains("rc-cards")) return
    // A double press (the card may have been re-rendered between the two, so the browser's own
    // dblclick is not relied on): automatic again, no drag.
    const now = performance.now()
    const twice = now - lastSplitPress.t < 450 && Math.hypot(e.clientX - lastSplitPress.x, e.clientY - lastSplitPress.y) < 8
    lastSplitPress = { t: twice ? 0 : now, x: e.clientX, y: e.clientY }
    if (twice) {
      this.setPic(0)
      return
    }
    const share = (clientY: number) => {
      const r = this.dom.getBoundingClientRect()
      if (r.height <= 0) return 0
      return Math.round(Math.min(RANGES.pic.max, Math.max(RANGES.pic.min, ((clientY - r.top) / r.height) * 100)))
    }
    // Previewed on this card alone (the row's own attributes belong to the document: writing them
    // here would be read back by the editor as a change). The row follows on release.
    const show = (p: number) => {
      this.dom.style.setProperty("--pic", `${p}%`)
      this.splitTag.textContent = `${p}%`
    }
    let last = share(e.clientY)
    let moved = false
    this.dom.classList.add("rc-card-splitting")
    // The fit and the bars step aside, as for a moving item.
    document.documentElement.classList.add("rc-item-dragging")
    show(last)
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientY - e.clientY) >= 2) moved = true
      const p = share(ev.clientY)
      if (p !== last) {
        last = p
        show(p)
      }
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointercancel", up)
      this.dom.classList.remove("rc-card-splitting")
      this.dom.style.removeProperty("--pic")
      document.documentElement.classList.remove("rc-item-dragging")
      // A press that did not move writes nothing.
      if (moved) this.setPic(last)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
    window.addEventListener("pointercancel", up, { once: true })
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
  /** Float this card out of its group and keep dragging it. */
  private startFloat(e: PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    const pos = this.getPos()
    if (pos == null) return
    beginFloatDrag(this.view, floatCard(this.view, pos), e)
  }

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
    // The floating bars would cover the row being rearranged: they step aside until the card is dropped.
    document.documentElement.classList.add("rc-item-dragging")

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
      document.documentElement.classList.remove("rc-item-dragging")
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
// Video node view — the player, a shield so a click selects it, and resize handles
// ============================================================

/** Widths the handles snap to (Alt = free). */
const VIDEO_SNAP = [25, 33.3, 50, 66.7, 75, 100]

class VideoView implements NodeView {
  dom: HTMLElement
  private player: HTMLElement | null = null
  private playerKey = ""
  private readonly shield: HTMLElement
  private readonly chrome: HTMLElement
  private readonly sizeTag: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("div")
    this.shield = document.createElement("div")
    this.shield.className = "rc-video-shield"
    this.shield.addEventListener("mousedown", (e) => {
      e.preventDefault()
      this.select()
    })
    // Editor-only chrome: four corner handles + the live size while dragging (never serialized —
    // the stored HTML comes from the schema's renderHTML, not from this DOM).
    this.chrome = document.createElement("div")
    this.chrome.className = "rc-video-chrome"
    this.chrome.contentEditable = "false"
    for (const corner of ["nw", "ne", "sw", "se"]) {
      const h = document.createElement("span")
      h.className = `rc-vid-handle rc-vid-handle-${corner}`
      h.dataset.corner = corner
      h.title = NS.richPage.video.sizeHint
      h.addEventListener("pointerdown", (e) => this.startResize(e))
      this.chrome.append(h)
    }
    this.sizeTag = document.createElement("span")
    this.sizeTag.className = "rc-vid-size"
    this.chrome.append(this.sizeTag)
    this.render()
  }

  private select() {
    const pos = this.getPos()
    if (pos == null) return
    this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)))
    this.view.focus()
  }

  private render() {
    const spec = VideoEmbed.config.renderHTML!.call(
      // renderHTML only reads `node`.
      {} as never,
      { node: this.node, HTMLAttributes: {} },
    ) as [string, Record<string, string>, [string, Record<string, string>]]
    const [, wrapperAttrs, [kidTag, kidAttrs]] = spec
    const selected = this.dom.classList.contains("ProseMirror-selectednode")
    for (const a of Array.from(this.dom.attributes)) this.dom.removeAttribute(a.name)
    for (const [k, v] of Object.entries(wrapperAttrs)) this.dom.setAttribute(k, v)
    if (selected) this.dom.classList.add("ProseMirror-selectednode")
    // The player is rebuilt only when what it shows changes: re-creating an iframe reloads the
    // video, and a width change must not do that.
    const key = kidTag + JSON.stringify(kidAttrs)
    if (key !== this.playerKey) {
      const next = document.createElement(kidTag)
      for (const [k, v] of Object.entries(kidAttrs)) next.setAttribute(k, v)
      if (this.player) this.player.replaceWith(next)
      else this.dom.append(next)
      this.player = next
      this.playerKey = key
    }
    if (!this.shield.isConnected) this.dom.append(this.shield, this.chrome)
  }

  /** Drag a corner: the width (% of the line) follows the pointer, snapping to the usual sizes; one change on release. */
  private startResize(e: PointerEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const corner = (e.currentTarget as HTMLElement).dataset.corner ?? "se"
    const east = corner.includes("e")
    const a = normalizeVideoEmbed(this.node.attrs)
    const startW = this.dom.getBoundingClientRect().width
    // The line's width, in the same (zoomed) pixels as the pointer: the player's own width is a.width % of it.
    const base = startW / (Math.max(RANGES.width.min, a.width) / 100) || 1
    const x0 = e.clientX
    let width = a.width
    let moved = false
    let done = false
    if (!(this.view.state.selection instanceof NodeSelection) || this.view.state.selection.from !== this.getPos()) this.select()
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      if (!moved && Math.abs(dx) < 2) return
      moved = true
      const px = Math.max(40, Math.min(base, startW + (east ? dx : -dx)))
      let pct = (px / base) * 100
      if (!ev.altKey) {
        const near = VIDEO_SNAP.find((q) => Math.abs(q - pct) < 1.5)
        if (near) pct = near
      }
      width = Math.round(Math.max(RANGES.width.min, Math.min(100, pct)) * 10) / 10
      this.dom.style.setProperty("--w", `${width}%`)
      // data-width turns on the centring margins the stored attribute will bring.
      if (width < 100) this.dom.setAttribute("data-width", String(width))
      else this.dom.removeAttribute("data-width")
      this.dom.classList.add("rc-video-resizing")
      this.sizeTag.textContent = `${Math.round(width)}%`
    }
    const up = () => {
      if (done) return
      done = true
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      this.dom.classList.remove("rc-video-resizing")
      const pos = this.getPos()
      if (moved && pos != null && width !== a.width) {
        const tr = this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, width })
        this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
      } else {
        this.render()
      }
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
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

export type SelectedVideo = { pos: number; node: PMNode }

/** The video player selected whole (its tools, the keyboard). */
export function selectedVideo(state: EditorState): SelectedVideo | null {
  const sel = state.selection
  return sel instanceof NodeSelection && sel.node.type.name === "videoEmbed"
    ? { pos: sel.from, node: sel.node }
    : null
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

/** The little card that floats under a clicked link (open / edit / copy / remove). */
function linkCard(): HTMLElement {
  const L = S.linkCard
  const card = document.createElement("div")
  card.className = "rc-linkcard"
  card.contentEditable = "false"
  const href = document.createElement("span")
  href.dataset.role = "href"
  href.className = "rc-linkcard-href"
  card.appendChild(href)
  for (const role of ["open", "edit", "copy", "remove"] as const) {
    const b = document.createElement("button")
    b.type = "button"
    b.className = "rc-linkcard-btn"
    b.dataset.role = role
    b.textContent = L[role]
    card.appendChild(b)
  }
  return card
}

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
    return [
      new Plugin({
        key: behaviourKey,
        props: {
          transformPastedHTML: (html) => cleanPastedHtml(html),
          handleClick: (view, pos, event) => {
            const target = event.target as HTMLElement
            const anchor = target.closest?.("a")
            if (!anchor || !view.dom.contains(anchor)) return false
            // Buttons have their own selection/settings — leave them alone.
            if (anchor.classList.contains("rc-btn") || anchor.closest(".rc-btn-settings"))
              return false
            const card = linkCard()
            // Position under the link, inside the editor's scroll frame.
            const host = view.dom.parentElement
            if (!host) return false
            // The card is absolutely positioned inside the editor wrapper.
            if (getComputedStyle(host).position === "static") host.style.position = "relative"
            const r = anchor.getBoundingClientRect()
            const hr = host.getBoundingClientRect()
            card.style.top = `${r.bottom - hr.top + host.scrollTop + 6}px`
            const start = document.dir === "rtl" || getComputedStyle(host).direction === "rtl"
            card.style[start ? "right" : "left"] =
              `${(start ? hr.right - r.right : r.left - hr.left)}px`
            const href = anchor.getAttribute("href") ?? ""
            card.querySelector<HTMLElement>("[data-role=href]")!.textContent = href
            card.querySelector<HTMLButtonElement>("[data-role=open]")!.onclick = () =>
              window.open(href, "_blank", "noopener")
            card.querySelector<HTMLButtonElement>("[data-role=edit]")!.onclick = () =>
              hooks?.openLinkDialog()
            card.querySelector<HTMLButtonElement>("[data-role=copy]")!.onclick = () =>
              void navigator.clipboard?.writeText(href).catch(() => {})
            card.querySelector<HTMLButtonElement>("[data-role=remove]")!.onclick = () => {
              const range = getMarkRange(
                view.state.doc.resolve(pos),
                view.state.schema.marks.link,
              )
              if (range) {
                view.dispatch(
                  view.state.tr.removeMark(range.from, range.to, view.state.schema.marks.link),
                )
              }
              card.remove()
            }
            host.appendChild(card)
            const off = (e: Event) => {
              if (!card.contains(e.target as globalThis.Node)) {
                card.remove()
                document.removeEventListener("pointerdown", off, true)
              }
            }
            setTimeout(() => document.addEventListener("pointerdown", off, true), 0)
            event.preventDefault()
            return true
          },
          // Double-click empty space in a free section: a text box appears right there.
          handleDoubleClick: (view, _pos, event) => {
            const target = event.target as HTMLElement | null
            if (!target?.classList.contains("rc-sec-body") || target.parentElement?.getAttribute("data-kind") !== "free") return false
            event.preventDefault()
            return insertFloatingTextBoxAt(view, { left: event.clientX, top: event.clientY })
          },
          handlePaste: (view, event) => {
            const files = Array.from(event.clipboardData?.files ?? []).filter(isMediaFile)
            if (!files.length) return false
            dropFiles(view, files, null)
            event.preventDefault()
            return true
          },
          // Pictures and videos from the desktop: any number, uploaded together, placed under the pointer.
          handleDrop: (view, event, _slice, moved) => {
            if (moved) return false
            const files = Array.from(event.dataTransfer?.files ?? [])
            if (!files.length) return false
            dropFiles(view, files, { clientX: event.clientX, clientY: event.clientY, alt: event.altKey })
            event.preventDefault()
            return true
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

// ============================================================
// Table node view — caption field + move handle + mirrored attrs
// ============================================================

const TABLE_MOVE_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.5v13M1.5 8h13"/><path d="M8 1.5 5.75 3.75M8 1.5l2.25 2.25M8 14.5l-2.25-2.25M8 14.5l2.25 2.25M1.5 8l2.25-2.25M1.5 8l-2.25 2.25M14.5 8l-2.25-2.25M14.5 8l-2.25 2.25"/></svg>`

class RcTableView extends TableView {
  private readonly captionEl: HTMLElement
  private readonly input: HTMLInputElement
  private readonly handle: HTMLElement

  constructor(node: PMNode, cellMinWidth: number, private readonly view: EditorView) {
    super(node, cellMinWidth)
    this.dom.classList.add("rc-table")

    this.handle = document.createElement("span")
    this.handle.className = "rc-table-handle"
    this.handle.setAttribute("data-drag-handle", "")
    this.handle.contentEditable = "false"
    this.handle.title = S.tables.drag
    this.handle.setAttribute("aria-label", S.tables.drag)
    this.handle.innerHTML = TABLE_MOVE_ICON
    this.dom.appendChild(this.handle)

    this.captionEl = document.createElement("figcaption")
    this.captionEl.className = "rc-table-caption-edit"
    this.input = document.createElement("input")
    this.input.type = "text"
    this.input.className = "rc-caption-input"
    this.input.placeholder = S.tables.captionPlaceholder
    this.input.value = (node.attrs.caption as string) ?? ""
    this.input.addEventListener("input", () => {
      const pos = this.findPos()
      if (pos === null) return
      this.view.dispatch(
        this.view.state.tr.setNodeMarkup(pos, undefined, {
          ...this.node.attrs,
          caption: this.input.value,
        }),
      )
    })
    this.captionEl.appendChild(this.input)
    this.dom.appendChild(this.captionEl)

    this.applyAttrs(node)
  }

  update(node: PMNode): boolean {
    if (!super.update(node)) return false
    this.applyAttrs(node)
    const caption = (node.attrs.caption as string) ?? ""
    if (document.activeElement !== this.input && this.input.value !== caption) {
      this.input.value = caption
    }
    return true
  }

  stopEvent(event: Event): boolean {
    const t = event.target as globalThis.Node
    return this.captionEl.contains(t) || this.handle.contains(t)
  }

  ignoreMutation(mutation: { type: string; target: Node }): boolean {
    if (mutation.type === "selection") return false
    const t = mutation.target as globalThis.Node
    if (this.captionEl.contains(t) || this.handle.contains(t)) return true
    return !this.contentDOM?.contains(t)
  }

  private applyAttrs(node: PMNode) {
    const a = normalizeTableAttrs(node.attrs)
    for (const [k, v] of Object.entries(tableWrapperAttrs(a))) {
      if (k !== "class") this.dom.setAttribute(k, v)
    }
    this.table.setAttribute("data-style", a.tableStyle)
  }

  /** The node view receives no `getPos`; locate the live node by identity. */
  private findPos(): number | null {
    let found: number | null = null
    this.view.state.doc.descendants((n, pos) => {
      if (found !== null) return false
      if (n === this.node) {
        found = pos
        return false
      }
      return true
    })
    return found
  }
}

// ============================================================
// Buttons — group chrome + per-button settings popover
// ============================================================

const BTN_S = () => S.buttons

function field(label: string, input: HTMLElement): HTMLElement {
  const wrap = document.createElement("label")
  wrap.className = "rc-sec-field"
  const span = document.createElement("span")
  span.textContent = label
  wrap.append(span, input)
  return wrap
}

class ButtonGroupView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private chrome: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("div")
    this.dom.className = "rc-btns"
    this.chrome = document.createElement("div")
    this.chrome.className = "rc-btns-chrome"
    this.chrome.contentEditable = "false"

    const add = document.createElement("button")
    add.type = "button"
    add.className = "rc-sec-btn"
    add.title = BTN_S().add
    add.setAttribute("aria-label", BTN_S().add)
    add.innerHTML = ICONS.plus
    add.addEventListener("click", (e) => {
      e.preventDefault()
      const pos = this.getPos()
      if (pos == null) return
      const btn = this.view.state.schema.nodes.pageButton.create()
      const tr = this.view.state.tr.insert(pos + 1 + this.node.content.size, btn)
      this.view.dispatch(tr)
    })
    const align = document.createElement("select")
    align.title = BTN_S().align
    align.setAttribute("aria-label", BTN_S().align)
    for (const v of BUTTON_GROUP_ALIGNS) {
      const o = document.createElement("option")
      o.value = v
      o.textContent = (
        {
          start: S.toolbar.alignLeft,
          center: S.toolbar.alignCenter,
          end: S.toolbar.alignRight,
        } as Record<string, string>
      )[v]
      align.appendChild(o)
    }
    align.value = (this.node.attrs.align as string) ?? "start"
    align.addEventListener("change", () => this.patch({ align: align.value }))
    const del = document.createElement("button")
    del.type = "button"
    del.className = "rc-sec-btn"
    del.title = BTN_S().removeGroup
    del.setAttribute("aria-label", BTN_S().removeGroup)
    del.innerHTML = ICONS.trash
    del.addEventListener("click", (e) => {
      e.preventDefault()
      const pos = this.getPos()
      if (pos == null) return
      const size = this.node.nodeSize
      confirmDelete(this.view, BTN_S().removeGroup, () => {
        this.view.dispatch(this.view.state.tr.delete(pos, pos + size))
      })
    })
    this.chrome.append(add, align, del)
    this.contentDOM = document.createElement("div")
    this.contentDOM.className = "rc-btns-body"
    this.dom.append(this.chrome, this.contentDOM)
    this.render()
  }

  private patch(p: Record<string, unknown>) {
    const pos = this.getPos()
    if (pos == null) return
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...p }),
    )
  }

  private render() {
    this.dom.setAttribute("data-align", (this.node.attrs.align as string) ?? "start")
  }

  update(node: PMNode): boolean {
    if (node.type.name !== "buttonGroup") return false
    this.node = node
    this.render()
    return true
  }

  stopEvent(event: Event): boolean {
    return this.chrome.contains(event.target as globalThis.Node)
  }

  ignoreMutation(m: { type: string; target: Node }): boolean {
    if (m.type === "selection") return false
    const t = m.target as globalThis.Node
    if (this.chrome.contains(t)) return true
    return !this.contentDOM.contains(t)
  }
}

class PageButtonView implements NodeView {
  dom: HTMLElement
  private settings: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("a")
    // Never navigate — a click is for selecting the button, not following it.
    this.dom.addEventListener("click", (e) => e.preventDefault())
    this.settings = document.createElement("span")
    this.settings.className = "rc-btn-settings"
    this.settings.contentEditable = "false"
    this.settings.hidden = true
    this.buildSettings()
    this.dom.appendChild(this.settings)
    this.render()
  }

  private patch(p: Record<string, unknown>) {
    const pos = this.getPos()
    if (pos == null) return
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...p }),
    )
  }

  private sel(list: readonly string[], get: () => string, set: (v: string) => void): HTMLSelectElement {
    const sel = document.createElement("select")
    for (const o of list) {
      const opt = document.createElement("option")
      opt.value = o
      opt.textContent = o
      sel.appendChild(opt)
    }
    sel.value = get()
    sel.addEventListener("change", () => set(sel.value))
    return sel
  }

  private buildSettings() {
    const a = () => normalizeButtonAttrs(this.node.attrs)
    const L = BTN_S()
    const label = document.createElement("input")
    label.type = "text"
    label.placeholder = L.labelPlaceholder
    label.value = a().label
    label.addEventListener("input", () => this.patch({ label: label.value }))
    const href = document.createElement("input")
    href.type = "text"
    href.dir = "ltr"
    href.placeholder = L.linkPlaceholder
    href.value = a().href
    href.addEventListener("change", () => this.patch({ href: href.value }))
    const variant = this.sel(
      [...BUTTON_VARIANTS],
      () => a().variant,
      (v) => this.patch({ variant: v }),
    )
    for (const o of variant.options) {
      o.textContent = { primary: L.primary, secondary: L.secondary, outline: L.outline, text: L.text }[o.value as never] ?? o.value
    }
    const size = this.sel([...BUTTON_SIZES], () => a().size, (v) => this.patch({ size: v }))
    for (const o of size.options) {
      o.textContent = { sm: L.sizeS, md: L.sizeM, lg: L.sizeL }[o.value as never] ?? o.value
    }
    const icon = this.sel(
      ["", ...BUTTON_ICONS],
      () => a().icon ?? "",
      (v) => this.patch({ icon: v || null }),
    )
    for (const o of icon.options) o.textContent = o.value === "" ? L.noIcon : o.value
    const newTab = document.createElement("label")
    newTab.className = "rc-sec-field"
    const cb = document.createElement("input")
    cb.type = "checkbox"
    cb.checked = a().target === "_blank"
    cb.addEventListener("change", () => this.patch({ target: cb.checked ? "_blank" : null }))
    newTab.append(cb, ` ${L.newTab}`)
    const del = document.createElement("button")
    del.type = "button"
    del.className = "rc-sec-btn"
    del.title = L.remove
    del.innerHTML = ICONS.trash
    del.addEventListener("click", (e) => {
      e.preventDefault()
      const pos = this.getPos()
      if (pos == null) return
      const tr = this.view.state.tr.delete(pos, pos + this.node.nodeSize)
      this.view.dispatch(tr)
    })
    this.settings.append(
      field(L.label, label),
      field(L.link, href),
      field(L.style, variant),
      field(L.size, size),
      field(L.icon, icon),
      newTab,
      del,
    )
  }

  private render() {
    const a = normalizeButtonAttrs(this.node.attrs)
    const keep = this.settings
    this.dom.replaceChildren()
    this.dom.className = "rc-btn"
    this.dom.setAttribute("data-variant", a.variant)
    this.dom.setAttribute("data-size", a.size)
    if (a.icon) this.dom.setAttribute("data-icon", a.icon)
    else this.dom.removeAttribute("data-icon")
    this.dom.setAttribute("href", a.href || "#")
    if (a.target === "_blank") {
      this.dom.setAttribute("target", "_blank")
      this.dom.setAttribute("rel", "noopener noreferrer")
    } else {
      this.dom.removeAttribute("target")
      this.dom.removeAttribute("rel")
    }
    if (a.icon) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
      svg.setAttribute("viewBox", "0 0 24 24")
      svg.setAttribute("fill", "none")
      svg.setAttribute("stroke", "currentColor")
      svg.setAttribute("stroke-width", "2")
      svg.setAttribute("aria-hidden", "true")
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path")
      p.setAttribute(
        "d",
        (
          {
            arrow: "M5 12h14m0 0-6-6m6 6-6 6",
            download: "M12 4v10m0 0 4-4m-4 4-4-4M5 19h14",
            external: "M14 4h6v6m0-6-9 9M19 13v6H5V6h7",
            phone: "M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
            mail: "M4 6h16v12H4zM4 7l8 6 8-6",
          } as Record<string, string>
        )[a.icon],
      )
      svg.appendChild(p)
      this.dom.appendChild(svg)
    }
    this.dom.appendChild(document.createTextNode(a.label || S.buttons.labelPlaceholder))
    this.dom.appendChild(keep)
  }

  update(node: PMNode): boolean {
    if (node.type.name !== "pageButton") return false
    this.node = node
    this.render()
    return true
  }

  selectNode() {
    this.settings.hidden = false
    this.dom.classList.add("rc-btn-active")
  }

  deselectNode() {
    this.settings.hidden = true
    this.dom.classList.remove("rc-btn-active")
  }

  stopEvent(event: Event): boolean {
    return this.settings.contains(event.target as globalThis.Node)
  }

  ignoreMutation(m: { type: string; target: Node }): boolean {
    // The whole <a> is editor-rendered chrome around an atom node — nothing in
    // it is document content ProseMirror should read back.
    return m.type !== "selection"
  }
}

// ============================================================
// Read more — always open while editing (a closed <details> hides the body)
// ============================================================

class ReadMoreView implements NodeView {
  dom: HTMLDetailsElement
  contentDOM: HTMLElement

  constructor(node: PMNode) {
    this.dom = document.createElement("details")
    this.dom.className = "rc-more"
    this.dom.open = true
    this.contentDOM = this.dom
    // Clicking the summary would close it and hide what is being edited.
    this.dom.addEventListener("toggle", () => {
      if (!this.dom.open) this.dom.open = true
    })
    this.sync(node)
  }

  private sync(node: PMNode) {
    if (node.attrs.open === true) this.dom.setAttribute("data-open", "true")
    else this.dom.removeAttribute("data-open")
  }

  update(node: PMNode) {
    if (node.type.name !== "readMore") return false
    this.sync(node)
    return true
  }

  ignoreMutation(m: ViewMutationRecord) {
    return m.type === "attributes"
  }
}

// ============================================================
// Snippet — shows the page's current text for this language; redraws when it changes
// ============================================================

class SnippetView implements NodeView {
  dom: HTMLElement
  private off: () => void

  constructor(
    private node: PMNode,
    private view: EditorView,
  ) {
    this.dom = document.createElement("span")
    this.dom.contentEditable = "false"
    this.draw()
    this.off = onSnippetsChange(() => this.draw())
  }

  private draw() {
    const lang = this.view.dom.getAttribute("lang") === "ku" ? "ku" : "ckb"
    const id = String(this.node.attrs.id ?? "")
    const text = snippetText(lang, id)
    this.dom.className = "rc-snip"
    this.dom.setAttribute("data-id", id)
    this.dom.textContent = text || `‹${id}›`
    this.dom.toggleAttribute("data-rc-missing", !text)
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.draw()
    return true
  }

  destroy() {
    this.off()
  }

  ignoreMutation() {
    return true
  }
}

// ============================================================
// Contact block / QR code — drawn from their data, exactly as the page draws them
// ============================================================

type DrawnKind = "contact" | "qr" | "ba" | "audio" | "pdf" | "cform"

/** The stored placeholder attributes of a node, validated — and the hint an empty one shows. */
function drawnAttrs(kind: DrawnKind, attrs: Record<string, unknown>): { data: Record<string, string>; hint: string } {
  const B = NS.richPage.blocks
  switch (kind) {
    case "contact":
      return { data: contactDataAttrs(normalizeContact(attrs)), hint: B.contact.empty }
    case "qr":
      return { data: qrDataAttrs(normalizeQr(attrs)), hint: B.qr.empty }
    case "ba":
      return { data: beforeAfterDataAttrs(normalizeBeforeAfter(attrs)), hint: B.beforeAfter.empty }
    case "audio":
      return { data: audioDataAttrs(normalizeAudio(attrs)), hint: B.media.emptyAudio }
    case "pdf":
      return { data: pdfDataAttrs(normalizePdf(attrs)), hint: B.media.emptyPdf }
    case "cform":
      return { data: contactFormDataAttrs(normalizeContactForm(attrs)), hint: B.cform.empty }
  }
}

class DrawnExtraView implements NodeView {
  dom: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private kind: DrawnKind,
  ) {
    this.dom = document.createElement("div")
    this.draw()
  }

  private draw() {
    const lang = this.view.dom.getAttribute("lang") === "ku" ? "ku" : "ckb"
    const { data: attrs, hint } = drawnAttrs(this.kind, this.node.attrs as Record<string, unknown>)
    // Draw on a throw-away element (never move the live one out of the editor),
    // then copy the result across.
    const probe = document.createElement("div")
    for (const [k, v] of Object.entries(attrs)) probe.setAttribute(k, v)
    const holder = document.createElement("div")
    holder.append(probe)
    expandExtras(holder, { lang, pageUrl: `${siteOrigin()}/${lang}/about` })

    const selected = this.dom.classList.contains("ProseMirror-selectednode")
    for (const name of this.dom.getAttributeNames()) this.dom.removeAttribute(name)
    // Attributes after drawing (the drawing may add a style custom property).
    for (const name of probe.getAttributeNames()) this.dom.setAttribute(name, probe.getAttribute(name) ?? "")
    // Editor only: the hint an empty block shows (never serialized).
    this.dom.setAttribute("data-rc-empty", hint)
    this.dom.contentEditable = "false"
    if (selected) this.dom.classList.add("ProseMirror-selectednode")
    this.dom.innerHTML = probe.innerHTML
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.draw()
    return true
  }

  ignoreMutation() {
    return true
  }
}

// ============================================================
// Section node view — the same <section class="rc-sec"> + a chrome bar
// ============================================================

const SEC_S = NS.richPage.section
const ANIM_S = NS.richPage.anim

const WIDTH_LABEL: Record<SectionWidth, string> = {
  reading: SEC_S.widthReading,
  wide: SEC_S.widthWide,
  full: SEC_S.widthFull,
  custom: SEC_S.widthCustom,
}
const DIVIDER_LABEL: Record<SectionDivider, string> = {
  none: SEC_S.dividerNone,
  wave: SEC_S.dividerWave,
  curve: SEC_S.dividerCurve,
  slant: SEC_S.dividerSlant,
  triangle: SEC_S.dividerTriangle,
}
const BG_LABEL: Record<SectionBg, string> = {
  none: SEC_S.bgNone,
  site: SEC_S.bgSite,
  color: SEC_S.bgColorOpt,
  gradient: SEC_S.bgGradient,
  image: SEC_S.bgImageOpt,
}
const KIND_LABEL: Record<SectionKind, string> = {
  text: SEC_S.kindText,
  free: SEC_S.kindFree,
}
const PAD_LABEL: Record<SectionPad, string> = {
  s: SEC_S.padS,
  m: SEC_S.padM,
  l: SEC_S.padL,
  xl: SEC_S.padXL,
}
const HIDE_LABEL: Record<SectionHide, string> = {
  desktop: NS.richPage.designer.desktop,
  tablet: NS.richPage.designer.tablet,
  mobile: NS.richPage.designer.mobile,
}
const ANIM_LABEL: Record<AnimKind, string> = {
  none: S.anim.none,
  fade: S.anim.fade,
  up: S.anim.up,
  down: S.anim.down,
  start: S.anim.start,
  end: S.anim.end,
  zoom: S.anim.zoom,
}

/** Doc children are sections only — collect them with their positions. */
function topSections(view: EditorView): { node: PMNode; pos: number }[] {
  const out: { node: PMNode; pos: number }[] = []
  view.state.doc.forEach((node, offset) => {
    out.push({ node, pos: offset })
  })
  return out
}

/** Rebuild the document with `children` in their new order. */
function replaceTopSections(view: EditorView, children: PMNode[], caretInto = -1) {
  const tr = view.state.tr.replaceWith(
    0,
    view.state.doc.content.size,
    Fragment.from(children),
  )
  if (caretInto >= 0 && caretInto < children.length) {
    let at = 0
    for (let i = 0; i < caretInto; i++) at += children[i].nodeSize
    const sel = Selection.near(tr.doc.resolve(at + 1))
    tr.setSelection(sel).scrollIntoView()
  }
  view.dispatch(tr)
}

function svgIcon(paths: string): string {
  return `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
}
const ICONS = {
  up: svgIcon('<path d="M10 15V5M5.5 9.5 10 5l4.5 4.5"/>'),
  down: svgIcon('<path d="M10 5v10M5.5 10.5 10 15l4.5-4.5"/>'),
  dup: svgIcon('<rect x="7" y="7" width="9" height="9" rx="1.5"/><path d="M4 13V4.5A1.5 1.5 0 0 1 5.5 3H13"/>'),
  gear: svgIcon('<circle cx="10" cy="10" r="2.6"/><path d="M10 2.8v2M10 15.2v2M17.2 10h-2M4.8 10h-2M15.1 4.9l-1.4 1.4M6.3 13.7l-1.4 1.4M15.1 15.1l-1.4-1.4M6.3 6.3 4.9 4.9"/>'),
  plus: svgIcon('<path d="M10 4v12M4 10h12"/>'),
  trash: svgIcon('<path d="M4 6h12M8 6V4.5A1.5 1.5 0 0 1 9.5 3h1A1.5 1.5 0 0 1 12 4.5V6M6.5 6l.7 10a1.5 1.5 0 0 0 1.5 1.4h2.6a1.5 1.5 0 0 0 1.5-1.4l.7-10"/>'),
  eyeOff: svgIcon('<path d="M4 4l12 12M8.2 5.2A8.6 8.6 0 0 1 10 5c4.5 0 7.5 5 7.5 5a13.4 13.4 0 0 1-2.3 3M5.9 6.4A13.2 13.2 0 0 0 2.5 10S6 15 10 15a8.3 8.3 0 0 0 2.5-.4"/>'),
  eye: svgIcon('<path d="M2.5 10S5.5 5 10 5s7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5Z"/><circle cx="10" cy="10" r="2.2"/>'),
  grip: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="7" cy="5" r="1.4"/><circle cx="13" cy="5" r="1.4"/><circle cx="7" cy="10" r="1.4"/><circle cx="13" cy="10" r="1.4"/><circle cx="7" cy="15" r="1.4"/><circle cx="13" cy="15" r="1.4"/></svg>',
}

/** A copy of the section at `pos`, right after it (one undo step). */
export function duplicateSection(view: EditorView, pos: number) {
  const tops = topSections(view)
  const index = tops.findIndex((t) => t.pos === pos)
  if (index < 0) return
  const sections = tops.map((t) => t.node)
  sections.splice(index + 1, 0, sections[index].copy(sections[index].content))
  replaceTopSections(view, sections, index + 1)
}

/** Deletes the section at `pos` after confirming; the page always keeps at least one section. */
export function deleteSection(view: EditorView, pos: number) {
  confirmDelete(view, SEC_S.deleteConfirm, () => {
    const tops = topSections(view)
    const index = tops.findIndex((t) => t.pos === pos)
    if (index < 0) return
    const sections = tops.map((t) => t.node)
    sections.splice(index, 1)
    if (!sections.length) {
      sections.push(
        view.state.schema.nodes.pageSection.create({ ...DEFAULT_SECTION_ATTRS }, view.state.schema.nodes.paragraph.create()),
      )
    }
    replaceTopSections(view, sections, Math.min(index, sections.length - 1))
  })
}

/** Opens the settings panel of the section at `pos` (its own gear button). */
export function openSectionSettings(view: EditorView, pos: number) {
  const dom = view.nodeDOM(pos)
  if (!(dom instanceof HTMLElement)) return
  dom.querySelector<HTMLButtonElement>(':scope > .rc-sec-chrome .rc-sec-btn[data-act="settings"]')?.click()
}

class SectionView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private chrome: HTMLElement
  private settings!: HTMLElement
  private label!: HTMLElement
  private hideButton!: HTMLButtonElement
  private addItemButton!: HTMLButtonElement
  /** Always visible: "Section 3 · Text" at the section's top-start corner (never stored). */
  private tag!: HTMLElement

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private hooks: RichPageEditorHooks,
  ) {
    this.dom = document.createElement("section")
    this.dom.className = "rc-sec"
    this.chrome = document.createElement("div")
    this.chrome.className = "rc-sec-chrome"
    this.chrome.contentEditable = "false"
    this.buildChrome()
    this.contentDOM = document.createElement("div")
    this.contentDOM.className = "rc-sec-body"
    this.dom.append(this.chrome, this.contentDOM)
    this.render()
  }

  // ── Chrome bar ──────────────────────────────────────────────────────────

  private chromeButton(icon: string, label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button")
    b.type = "button"
    b.className = "rc-sec-btn"
    b.title = label
    b.setAttribute("aria-label", label)
    b.innerHTML = icon
    b.addEventListener("click", (e) => {
      e.preventDefault()
      onClick()
    })
    return b
  }

  private buildChrome() {
    this.label = document.createElement("span")
    this.label.className = "rc-sec-label"
    const bar = document.createElement("div")
    bar.className = "rc-sec-bar"
    const grip = this.chromeButton(ICONS.grip, SEC_S.drag, () => {})
    grip.classList.add("rc-sec-grip")
    grip.addEventListener("pointerdown", (e) => this.startDrag(e))
    this.hideButton = this.chromeButton(ICONS.eyeOff, SEC_S.hideAll, () => this.toggleHideAll())
    this.addItemButton = this.chromeButton(ICONS.plus, SEC_S.addItem, () => this.addFreeItem())
    const settings = this.chromeButton(ICONS.gear, SEC_S.settings, () => this.toggleSettings())
    settings.setAttribute("data-act", "settings")
    bar.append(
      this.addItemButton,
      grip,
      this.label,
      this.chromeButton(ICONS.up, SEC_S.moveUp, () => this.move(-1)),
      this.chromeButton(ICONS.down, SEC_S.moveDown, () => this.move(1)),
      this.chromeButton(ICONS.dup, SEC_S.duplicate, () => this.duplicate()),
      this.chromeButton(ICONS.plus, SEC_S.addBelow, () => this.addBelow()),
      this.hideButton,
      settings,
      this.chromeButton(ICONS.trash, SEC_S.deleteSec, () => this.remove()),
    )
    this.settings = document.createElement("div")
    this.settings.className = "rc-sec-settings"
    this.settings.hidden = true
    this.buildSettings()
    this.tag = document.createElement("span")
    this.tag.className = "rc-sec-tag"
    this.tag.setAttribute("data-word", SEC_S.label)
    this.chrome.append(this.tag, bar, this.settings)
  }

  /** "+ item" on a free section: a fresh box appended to the section body. */
  private addFreeItem() {
    const pos = this.getPos()
    if (pos == null) return
    const schema = this.view.state.schema
    const count = this.node.childCount
    const box = { x: 4 + (count * 8) % 60, y: 4 + (count * 12) % 60, w: 40, r: 0, z: count + 1, h: 0 }
    const item = schema.nodes.freeItem.create(
      { ...DEFAULT_FREE_ITEM, d: freeBoxToString(box) },
      [schema.nodes.paragraph.create()],
    )
    const end = pos + this.node.nodeSize - 1 // inside .rc-sec-body
    this.view.dispatch(this.view.state.tr.insert(end, item))
    this.view.focus()
  }

  // ── Settings form (writes node attrs directly) ──────────────────────────

  private select<T extends string>(
    label: string,
    options: readonly T[],
    labels: Record<T, string>,
    get: () => T,
    set: (v: T) => void,
  ): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const span = document.createElement("span")
    span.textContent = label
    const sel = document.createElement("select")
    for (const o of options) {
      const opt = document.createElement("option")
      opt.value = o
      opt.textContent = labels[o]
      sel.appendChild(opt)
    }
    sel.value = get()
    sel.addEventListener("change", () => set(sel.value as T))
    wrap.append(span, sel)
    return wrap
  }

  private colorField(
    label: string,
    get: () => string,
    set: (v: string) => void,
  ): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field rc-sec-color"
    const span = document.createElement("span")
    span.textContent = label
    const input = document.createElement("input")
    input.type = "color"
    const toHex = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : "#000000")
    input.value = toHex(get())
    input.addEventListener("input", () => set(input.value))
    wrap.append(span, input)
    return wrap
  }

  private textField(
    label: string,
    get: () => string,
    set: (v: string) => void,
    attrs: Record<string, string> = {},
  ): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const span = document.createElement("span")
    span.textContent = label
    const input = document.createElement("input")
    input.type = "text"
    for (const [k, v] of Object.entries(attrs)) input.setAttribute(k, v)
    input.value = get()
    input.addEventListener("change", () => set(input.value))
    wrap.append(span, input)
    return wrap
  }

  private numberField(
    label: string,
    get: () => number,
    set: (v: number) => void,
  ): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const span = document.createElement("span")
    span.textContent = label
    const input = document.createElement("input")
    input.type = "number"
    input.min = "0"
    input.max = "100"
    input.value = String(get() || "")
    input.addEventListener("change", () => set(Number(input.value) || 0))
    wrap.append(span, input)
    return wrap
  }

  /** A slider with its value (px heights etc.). */
  private rangeField(
    label: string,
    get: () => number,
    set: (v: number) => void,
    min: number,
    max: number,
    step: number,
  ): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const span = document.createElement("span")
    span.textContent = label
    const range = document.createElement("input")
    range.type = "range"
    range.min = String(min)
    range.max = String(max)
    range.step = String(step)
    range.value = String(get())
    range.addEventListener("change", () => set(Number(range.value)))
    wrap.append(span, range)
    return wrap
  }

  /** Background video: a URL field (https or an upload path) plus an upload button. */
  private videoField(get: () => string, set: (v: string | null) => void): HTMLElement {
    const wrap = document.createElement("div")
    wrap.className = "rc-sec-field rc-sec-video"
    const label = document.createElement("span")
    label.textContent = SEC_S.bgVideo
    const row = document.createElement("div")
    row.className = "rc-sec-video-row"
    const input = document.createElement("input")
    input.type = "text"
    input.dir = "ltr"
    input.placeholder = "https://… .mp4 / .webm"
    input.value = get()
    input.addEventListener("change", () => set(input.value.trim() || null))
    const file = document.createElement("input")
    file.type = "file"
    file.accept = "video/mp4,video/webm"
    file.hidden = true
    file.addEventListener("change", () => {
      const f = file.files?.[0]
      file.value = ""
      if (!f) return
      void this.hooks.uploadFile(f).then(
        (url) => set(url),
        () => {
          // The designer already showed the error toast.
        },
      )
    })
    const upload = document.createElement("button")
    upload.type = "button"
    upload.textContent = SEC_S.bgVideoUpload
    upload.addEventListener("click", (e) => {
      e.preventDefault()
      file.click()
    })
    row.append(input, upload, file)
    const hint = document.createElement("small")
    hint.textContent = SEC_S.bgVideoHint
    wrap.append(label, row, hint)
    return wrap
  }

  private checkField(label: string, get: () => boolean, set: (v: boolean) => void): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const cb = document.createElement("input")
    cb.type = "checkbox"
    cb.checked = get()
    cb.addEventListener("change", () => set(cb.checked))
    wrap.append(cb, ` ${label}`)
    return wrap
  }

  /** Page margin in % of the page width (Word-style; the ruler edits the same values). */
  private marginField(label: string, get: () => number, set: (v: number) => void): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const span = document.createElement("span")
    span.textContent = label
    const input = document.createElement("input")
    input.type = "number"
    input.min = String(SECTION_MARGIN.min)
    input.max = String(SECTION_MARGIN.max)
    input.step = "0.5"
    input.value = String(get())
    input.addEventListener("change", () => set(Number(input.value)))
    wrap.append(span, input)
    return wrap
  }

  /** Fractional seconds field (animation duration / delay). */
  private secondsField(
    label: string,
    get: () => number,
    set: (v: number) => void,
    min: number,
    max: number,
  ): HTMLElement {
    const wrap = document.createElement("label")
    wrap.className = "rc-sec-field"
    const span = document.createElement("span")
    span.textContent = label
    const input = document.createElement("input")
    input.type = "number"
    input.min = String(min)
    input.max = String(max)
    input.step = "0.1"
    input.value = String(get())
    input.addEventListener("change", () => {
      const v = Number(input.value)
      set(Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : get())
    })
    wrap.append(span, input)
    return wrap
  }

  private buildSettings() {
    const S = this.settings
    S.replaceChildren()
    const a = () => normalizeSectionAttrs(this.node.attrs)
    const patch = (p: Partial<SectionAttrs>) => {
      const pos = this.getPos()
      if (pos == null) return
      const next = normalizeSectionAttrs({ ...a(), ...p })
      this.view.dispatch(
        this.view.state.tr.setNodeMarkup(pos, undefined, next as unknown as Record<string, unknown>),
      )
    }

    // One-click styles first: background + spacing + edge together.
    const presets = document.createElement("div")
    presets.className = "rc-sec-presets"
    presets.setAttribute("role", "radiogroup")
    presets.setAttribute("aria-label", SEC_S.style)
    const current = presetOf(a())
    for (const preset of SECTION_PRESETS) {
      const b = document.createElement("button")
      b.type = "button"
      b.className = "rc-sec-preset"
      b.setAttribute("role", "radio")
      b.setAttribute("aria-checked", String(current === preset.id))
      b.title = SEC_S.presets[preset.id]
      const swatch = document.createElement("i")
      swatch.style.background = preset.swatch
      b.append(swatch, SEC_S.presets[preset.id])
      b.addEventListener("click", (e) => {
        e.preventDefault()
        patch(applySectionPreset(a(), preset.id))
      })
      presets.append(b)
    }
    const presetsTitle = document.createElement("div")
    presetsTitle.className = "rc-sec-presets-title"
    presetsTitle.textContent = SEC_S.style
    S.append(presetsTitle, presets)

    const grid = document.createElement("div")
    grid.className = "rc-sec-settings-grid"
    grid.append(
      this.select(SEC_S.width, SECTION_WIDTHS, WIDTH_LABEL, () => a().width, (v) => patch({ width: v })),
      ...(a().width === "custom"
        ? [
            this.marginField(SEC_S.marginStart, () => a().marginStart, (v) => patch({ marginStart: v })),
            this.marginField(SEC_S.marginEnd, () => a().marginEnd, (v) => patch({ marginEnd: v })),
          ]
        : []),
      this.select(SEC_S.padTop, SECTION_PADS, PAD_LABEL, () => a().padTop, (v) => patch({ padTop: v })),
      this.select(SEC_S.padBot, SECTION_PADS, PAD_LABEL, () => a().padBot, (v) => patch({ padBot: v })),
      this.select(SEC_S.bg, SECTION_BGS, BG_LABEL, () => a().bg, (v) => patch({ bg: v })),
      this.select(SEC_S.kind, SECTION_KINDS, KIND_LABEL, () => a().kind, (v) => patch({ kind: v })),
    )

    const bg = a().bg
    if (bg === "color" || bg === "gradient" || bg === "image") {
      grid.append(
        this.colorField(SEC_S.bgColor, () => a().bgColor || a().bgOverlay, (v) =>
          patch(bg === "image" ? { bgOverlay: v } : { bgColor: v }),
        ),
      )
    }
    if (bg === "gradient") {
      grid.append(this.colorField(SEC_S.bgColor2, () => a().bgColor2, (v) => patch({ bgColor2: v })))
    }
    if (bg === "image") {
      const pick = document.createElement("button")
      pick.type = "button"
      pick.className = "rc-sec-field rc-sec-pick"
      pick.textContent = `${SEC_S.pickBgImage}${a().bgImage ? " ✓" : ""}`
      pick.addEventListener("click", (e) => {
        e.preventDefault()
        this.hooks.pickMedia((url) => patch({ bgImage: url }))
      })
      grid.append(pick)
      grid.append(this.videoField(() => a().bgVideo ?? "", (v) => patch({ bgVideo: v })))
      grid.append(this.checkField(SEC_S.bgParallax, () => a().bgParallax, (v) => patch({ bgParallax: v })))
      const opacity = document.createElement("label")
      opacity.className = "rc-sec-field"
      const os = document.createElement("span")
      os.textContent = SEC_S.bgOpacity
      const range = document.createElement("input")
      range.type = "range"
      range.min = "0"
      range.max = "90"
      range.value = String(a().bgOpacity)
      range.addEventListener("change", () => patch({ bgOpacity: Number(range.value) }))
      opacity.append(os, range)
      grid.append(opacity)
    }

    // Shape divider on the bottom / top edge (§16.4).
    grid.append(this.select(SEC_S.divider, SECTION_DIVIDERS, DIVIDER_LABEL, () => a().divider, (v) => patch({ divider: v })))
    if (a().divider !== "none") {
      grid.append(
        this.select(
          SEC_S.dividerPos,
          DIVIDER_POSITIONS,
          { bottom: SEC_S.dividerBottom, top: SEC_S.dividerTop },
          () => a().dividerPos,
          (v) => patch({ dividerPos: v }),
        ),
        this.colorField(SEC_S.dividerColor, () => a().dividerColor, (v) => patch({ dividerColor: v })),
        this.rangeField(SEC_S.dividerHeight, () => a().dividerH, (v) => patch({ dividerH: v }), 24, 200, 4),
        this.checkField(SEC_S.dividerFlip, () => a().dividerFlip, (v) => patch({ dividerFlip: v })),
      )
    }

    grid.append(
      this.numberField(SEC_S.minH, () => a().minH, (v) => patch({ minH: v })),
      this.textField(SEC_S.anchor, () => a().anchor, (v) => patch({ anchor: v }), {
        dir: "ltr",
        placeholder: "name",
      }),
      this.textField(NS.richPage.note.title, () => a().note, (v) => patch({ note: v }), {
        maxlength: "500",
      }),
    )

    const hideRow = document.createElement("div")
    hideRow.className = "rc-sec-hide"
    const hspan = document.createElement("span")
    hspan.textContent = `${SEC_S.hide}:`
    hideRow.append(hspan)
    for (const dev of ["desktop", "tablet", "mobile"] as SectionHide[]) {
      const lab = document.createElement("label")
      const cb = document.createElement("input")
      cb.type = "checkbox"
      cb.checked = a().hide.includes(dev)
      cb.addEventListener("change", () => {
        const cur = new Set(a().hide)
        if (cb.checked) cur.add(dev)
        else cur.delete(dev)
        patch({ hide: [...cur] })
      })
      lab.append(cb, ` ${HIDE_LABEL[dev]}`)
      hideRow.append(lab)
    }
    grid.append(hideRow)

    // Entrance animation (spec §12) — off by default; the preview plays it.
    grid.append(
      this.select(ANIM_S.label, ANIM_KINDS, ANIM_LABEL, () => a().anim, (v) =>
        patch({ anim: v }),
      ),
    )
    if (a().anim !== "none") {
      grid.append(
        this.secondsField(ANIM_S.dur, () => a().animDur, (v) => patch({ animDur: v }), 0.2, 2),
        this.secondsField(ANIM_S.delay, () => a().animDelay, (v) => patch({ animDelay: v }), 0, 3),
      )
    }

    S.append(grid)
  }

  private toggleSettings() {
    this.settings.hidden = !this.settings.hidden
    if (!this.settings.hidden) this.buildSettings()
  }

  // ── Actions ─────────────────────────────────────────────────────────────

  private myIndex(): { index: number; sections: PMNode[] } {
    const pos = this.getPos()
    const tops = topSections(this.view)
    const index = tops.findIndex((t) => t.pos === pos)
    return { index, sections: tops.map((t) => t.node) }
  }

  private move(dir: -1 | 1) {
    const { index, sections } = this.myIndex()
    const to = index + dir
    if (index < 0 || to < 0 || to >= sections.length) return
    const [moved] = sections.splice(index, 1)
    sections.splice(to, 0, moved)
    replaceTopSections(this.view, sections, to)
  }

  /** Hidden on every device ⇄ shown everywhere. */
  private toggleHideAll() {
    const pos = this.getPos()
    if (pos == null) return
    const a = normalizeSectionAttrs(this.node.attrs)
    const all = SECTION_HIDES.every((d) => a.hide.includes(d))
    const next = normalizeSectionAttrs({ ...a, hide: all ? "" : SECTION_HIDES.join(" ") })
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, next as unknown as Record<string, unknown>),
    )
  }

  /**
   * Drag the grip to reorder: a line shows where the section will land;
   * released, the sections are rebuilt in the new order (one undo step).
   * Escape cancels. Near the top / bottom edge the canvas scrolls.
   */
  private startDrag(e: PointerEvent) {
    e.preventDefault()
    const from = this.myIndex().index
    if (from < 0) return
    const scroller = this.view.dom.closest(".rc-stage") as HTMLElement | null
    const line = document.createElement("div")
    line.className = "rc-sec-drop-line"
    document.body.append(line)
    this.dom.classList.add("rc-sec-dragging")
    let target = from
    let lastY = e.clientY

    const place = (clientY: number) => {
      const doms = topSections(this.view)
        .map((t) => this.view.nodeDOM(t.pos))
        .filter((d): d is HTMLElement => d instanceof HTMLElement)
      if (!doms.length) return
      target = doms.length
      for (let i = 0; i < doms.length; i++) {
        const r = doms[i].getBoundingClientRect()
        if (clientY < r.top + r.height / 2) {
          target = i
          break
        }
      }
      const ref = doms[Math.min(target, doms.length - 1)].getBoundingClientRect()
      const docRect = this.view.dom.getBoundingClientRect()
      const y = target < doms.length ? ref.top : ref.bottom
      line.style.left = `${docRect.left}px`
      line.style.width = `${docRect.width}px`
      line.style.top = `${y - 2}px`
      line.hidden = target === from || target === from + 1
    }
    const autoScroll = window.setInterval(() => {
      if (!scroller) return
      const r = scroller.getBoundingClientRect()
      const edge = 48
      const dy = lastY < r.top + edge ? -14 : lastY > r.bottom - edge ? 14 : 0
      if (dy) {
        scroller.scrollBy(0, dy)
        place(lastY)
      }
    }, 30)
    const move = (ev: PointerEvent) => {
      lastY = ev.clientY
      place(ev.clientY)
    }
    const finish = (commit: boolean) => {
      window.clearInterval(autoScroll)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      line.remove()
      this.dom.classList.remove("rc-sec-dragging")
      if (!commit || target === from || target === from + 1) return
      const { sections } = this.myIndex()
      const [moved] = sections.splice(from, 1)
      const to = target > from ? target - 1 : target
      sections.splice(to, 0, moved)
      replaceTopSections(this.view, sections, to)
    }
    const up = () => finish(true)
    const cancel = () => finish(false)
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return
      ev.preventDefault()
      ev.stopPropagation()
      finish(false)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    place(e.clientY)
  }

  private duplicate() {
    const pos = this.getPos()
    if (pos != null) duplicateSection(this.view, pos)
  }

  private addBelow() {
    const pos = this.getPos()
    if (pos == null) return
    const at = pos + this.node.nodeSize
    const type = this.view.state.schema.nodes.pageSection
    const node = type.create(
      { ...DEFAULT_SECTION_ATTRS },
      this.view.state.schema.nodes.paragraph.create(),
    )
    const tr = this.view.state.tr.insert(at, node)
    tr.setSelection(Selection.near(tr.doc.resolve(at + 2))).scrollIntoView()
    this.view.dispatch(tr)
  }

  private remove() {
    const pos = this.getPos()
    if (pos != null) deleteSection(this.view, pos)
  }

  // ── Render ──────────────────────────────────────────────────────────────

  private render() {
    const a = normalizeSectionAttrs(this.node.attrs)
    // Clear every stored attr first — the wrapper omits unset values, so a
    // stale data-bg-* from an earlier setting must be removed explicitly.
    for (const k of [
      "data-kind",
      "data-width",
      "data-ms",
      "data-me",
      "data-divider",
      "data-divider-pos",
      "data-divider-h",
      "data-divider-flip",
      "data-divider-color",
      "data-pad-top",
      "data-pad-bot",
      "data-bg",
      "data-bg-color",
      "data-bg-color2",
      "data-bg-image",
      "data-bg-overlay",
      "data-bg-opacity",
      "data-min-h",
      "data-free-ar",
      "data-free-art",
      "data-free-arm",
      "data-hide",
      "data-note",
      "data-rc-hidden-note",
      "style",
      "id",
    ]) {
      this.dom.removeAttribute(k)
    }
    for (const [k, v] of Object.entries(sectionWrapperAttrs(a))) {
      if (k !== "class") this.dom.setAttribute(k, v)
    }
    this.label.textContent = a.anchor ? `${SEC_S.label} · #${a.anchor}` : SEC_S.label
    this.tag.textContent = ` · ${a.kind === "free" ? SEC_S.kindFree : SEC_S.kindText}${a.anchor ? ` · #${a.anchor}` : ""}`
    this.label.title = a.hide.length
      ? `${SEC_S.hiddenBadge}: ${a.hide.map((h) => HIDE_LABEL[h]).join(", ")}`
      : ""
    this.dom.classList.toggle("rc-sec-hidden-mark", a.hide.length > 0)
    this.addItemButton.hidden = a.kind !== "free"
    if (a.kind === "free") this.label.textContent += ` · ${SEC_S.kindFree}`
    // Editor only (never serialized): the badge text for "hidden on this device".
    this.dom.setAttribute("data-rc-hidden-note", SEC_S.hiddenHere)
    const all = SECTION_HIDES.every((d) => a.hide.includes(d))
    this.hideButton.innerHTML = all ? ICONS.eye : ICONS.eyeOff
    this.hideButton.title = all ? SEC_S.showAll : SEC_S.hideAll
    this.hideButton.setAttribute("aria-label", this.hideButton.title)
    this.hideButton.setAttribute("aria-pressed", String(all))
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    const settingsChanged =
      JSON.stringify(normalizeSectionAttrs(node.attrs)) !==
      JSON.stringify(normalizeSectionAttrs(this.node.attrs))
    this.node = node
    this.render()
    if (settingsChanged && !this.settings.hidden) this.buildSettings()
    return true
  }

  stopEvent(event: Event) {
    const target = event.target as HTMLElement | null
    return !!target && this.chrome.contains(target)
  }

  ignoreMutation(mutation: MutationRecord | { type: "selection"; target: Node }) {
    if (mutation.type === "selection") return false
    return !this.contentDOM.contains(mutation.target as globalThis.Node)
  }
}
