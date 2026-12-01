"use client"

import { useEffect, useLayoutEffect, useReducer, type ReactNode } from "react"
import type { Editor } from "@tiptap/react"
import { BubbleMenu } from "@tiptap/react/menus"
import type { Node as PMNode } from "@tiptap/pm/model"
import { NodeSelection, PluginKey, Selection, type EditorState } from "@tiptap/pm/state"
import {
  ArrowPathIcon,
  ArrowsPointingOutIcon,
  ScissorsIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  DocumentDuplicateIcon,
  EyeSlashIcon,
  LockClosedIcon,
  PhotoIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import {
  confirmDelete,
  moveCard,
  selectedImage,
} from "@/components/about/rich-page/editor-extensions"
import {
  CARD_IMAGE_POSITIONS,
  CARD_RATIOS,
  CARD_VARIANTS,
  DEFAULT_CARD,
  FREE_LAYOUTS,
  IMAGE_ALIGNS,
  isSafeHref,
  normalizeCardAttrs,
  normalizeCardGroupAttrs,
  normalizeImageAttrs,
  RANGES,
  WRAP_LAYOUTS,
  type ImageLayout,
} from "@/lib/rich-page/schema"
import {
  columnsContext,
  deleteColumns,
  setColumnCount,
  setColumnsAttrs,
  unwrapColumns,
} from "@/components/about/rich-page/layout-blocks"
import {
  BUTTON_ICONS,
  BUTTON_VARIANTS,
  CARD_HOVERS,
  CARD_LAYOUTS,
  equalColumnWidths,
  freeBoxToString,
  normalizeFreeItemAttrs,
  TEXT_BOX_STYLES,
} from "@/lib/rich-page/schema"
import {
  alignFreeItem,
  freeItemBox,
  freeItemContext,
  freeItemHasOwnBox,
  resetFreeItemDevice,
  type FreeDevice,
} from "@/components/about/rich-page/free-items"
import { cn } from "@/lib/utils"

const S = NS.richPage

const bubbleOptions = {
  strategy: "fixed",
  placement: "top",
  offset: 10,
  flip: true,
  shift: { padding: 8 },
} as const
/**
 * Floating bars stay inside the canvas: near its top they flip below the
 * block instead of covering the designer's header (language, devices, save).
 */
function inCanvas(placement: "top" | "top-start") {
  const stage = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".rc-stage") : null
  if (!stage) return { ...bubbleOptions, placement }
  return {
    ...bubbleOptions,
    placement,
    flip: { boundary: stage, padding: 8 },
    shift: { boundary: stage, padding: 8 },
  }
}
const imageMenuKey = new PluginKey("richPageImage")
const cardMenuKey = new PluginKey("richPageCards")
const columnsMenuKey = new PluginKey("richPageColumns")

/**
 * The menu positions itself before React has rendered the bar's contents
 * (it would measure an empty box), so ask it to re-measure once they exist.
 */
function useRepositionMenu(editor: Editor, key: PluginKey, anchor: unknown) {
  useLayoutEffect(() => {
    if (anchor == null || editor.isDestroyed) return
    editor.view.dispatch(editor.state.tr.setMeta(key, "updatePosition"))
  }, [editor, key, anchor])
}

const appendToBody = () =>
  (typeof document !== "undefined" ? document.body : null) as HTMLElement

const barClass =
  "border-border bg-popover text-popover-foreground flex max-w-[min(94vw,46rem)] flex-col gap-1.5 rounded-lg border p-1.5 shadow-lg"
const rowClass = "flex flex-wrap items-center gap-0.5"
const inputClass =
  "border-input bg-background h-7 min-w-0 rounded-md border px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"

export function Btn({
  label,
  pressed,
  disabled,
  onClick,
  children,
  wide,
}: {
  label: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
  wide?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed ?? undefined}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "hover:bg-accent hover:text-accent-foreground flex h-7 shrink-0 items-center justify-center rounded-md text-xs transition-colors disabled:opacity-40",
        wide ? "px-2" : "w-7",
        pressed && "bg-accent text-accent-foreground ring-1 ring-ring/40",
      )}
    >
      {children}
    </button>
  )
}

const Sep = () => <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />

/**
 * BubbleMenu never re-renders its children on its own; subscribe to the
 * editor so the bar always shows the current image / card.
 */
export function useEditorTick(editor: Editor) {
  const [, tick] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    editor.on("transaction", tick)
    return () => {
      editor.off("transaction", tick)
    }
  }, [editor])
}

/** Word's "Wrap text" glyphs: lines of text + the picture (blue). */
function LayoutIcon({ layout }: { layout: ImageLayout }) {
  const line = "fill-current opacity-45"
  const pic = "fill-[#4f8bd6]"
  const lines = (xs: [number, number][]) =>
    xs.map(([x, w], i) => <rect key={i} x={x} y={3 + i * 6} width={w} height={2.5} className={line} />)
  return (
    <svg viewBox="0 0 32 28" className="size-5" aria-hidden>
      {layout === "inline" && (
        <>
          {lines([[2, 28], [2, 28]])}
          <rect x="2" y="15" width="8" height="2.5" className={line} />
          <rect x="11" y="12" width="9" height="8" className={pic} />
          <rect x="21" y="15" width="9" height="2.5" className={line} />
          <rect x="2" y="23" width="28" height="2.5" className={line} />
        </>
      )}
      {layout === "wrap-left" && (
        <>
          <rect x="2" y="3" width="12" height="14" className={pic} />
          {lines([[16, 14], [16, 14], [16, 14], [2, 28]])}
        </>
      )}
      {layout === "wrap-right" && (
        <>
          <rect x="18" y="3" width="12" height="14" className={pic} />
          {lines([[2, 14], [2, 14], [2, 14], [2, 28]])}
        </>
      )}
      {layout === "block" && (
        <>
          <rect x="2" y="2" width="28" height="2.5" className={line} />
          <rect x="9" y="7" width="14" height="12" className={pic} />
          <rect x="2" y="22" width="28" height="2.5" className={line} />
        </>
      )}
      {layout === "behind" && (
        <>
          <rect x="7" y="4" width="18" height="20" className={cn(pic, "opacity-50")} />
          {lines([[2, 28], [2, 28], [2, 28], [2, 28]])}
        </>
      )}
      {layout === "front" && (
        <>
          {lines([[2, 28], [2, 28], [2, 28], [2, 28]])}
          <rect x="7" y="4" width="18" height="20" className={pic} />
        </>
      )}
    </svg>
  )
}

const LAYOUT_LABEL: Record<ImageLayout, string> = {
  inline: S.image.inline,
  "wrap-left": S.image.wrapLeft,
  "wrap-right": S.image.wrapRight,
  block: S.image.block,
  behind: S.image.behind,
  front: S.image.front,
}

/**
 * Change an image's layout and keep it where it visually is: wrap / free
 * images anchor to the start of their paragraph; behind / in-front images get
 * x / y computed from where the picture currently sits.
 */
export function setImageLayout(editor: Editor, layout: ImageLayout) {
  const sel = selectedImage(editor.state)
  if (!sel) return
  const { view } = editor
  const a = normalizeImageAttrs(sel.node.attrs)
  const next: Record<string, unknown> = { ...sel.node.attrs, layout }
  const dom = view.nodeDOM(sel.pos) as HTMLElement | null
  const $pos = editor.state.doc.resolve(sel.pos)
  const blockStart = $pos.start()
  if (WRAP_LAYOUTS.includes(layout) && a.width > 60) next.width = 40
  if (layout === "block") next.align = a.align
  if (FREE_LAYOUTS.includes(layout)) {
    const block = view.nodeDOM(blockStart - 1) as HTMLElement | null
    const img = dom?.querySelector("img")
    if (block && img) {
      const b = block.getBoundingClientRect()
      const r = img.getBoundingClientRect()
      next.x = Math.round(((r.left - b.left) / b.width) * 1000) / 10
      next.y = Math.round(((r.top - b.top) / (b.height || 1)) * 1000) / 10
    }
    if (layout === "behind" && a.opacity > RANGES.opacityBehindMax) next.opacity = 30
    if (a.width > 60) next.width = 50
  }
  const toStart = layout !== "inline" && layout !== "block" && sel.pos !== blockStart
  const tr = editor.state.tr
  if (toStart) {
    tr.delete(sel.pos, sel.pos + sel.node.nodeSize)
    const at = tr.mapping.map(blockStart)
    tr.insert(at, sel.node.type.create(next))
    tr.setSelection(NodeSelection.create(tr.doc, at))
  } else {
    tr.setNodeMarkup(sel.pos, undefined, next)
    tr.setSelection(NodeSelection.create(tr.doc, sel.pos))
  }
  view.dispatch(tr)
}

function updateImage(editor: Editor, attrs: Record<string, unknown>) {
  const sel = selectedImage(editor.state)
  if (!sel) return
  const tr = editor.state.tr.setNodeMarkup(sel.pos, undefined, { ...sel.node.attrs, ...attrs })
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, sel.pos)))
}

export function ImageToolbar({
  editor,
  onReplace,
  onCrop,
}: {
  editor: Editor
  onReplace: () => void
  onCrop: (src: string) => void
}) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={imageMenuKey}
      appendTo={appendToBody}
      options={inCanvas("top")}
      className="z-[70]"
      shouldShow={({ editor: ed, state }) => ed.isEditable && !!selectedImage(state)}
    >
      <ImageToolbarBody editor={editor} onReplace={onReplace} onCrop={onCrop} />
    </BubbleMenu>
  )
}

function ImageToolbarBody({
  editor,
  onReplace,
  onCrop,
}: {
  editor: Editor
  onReplace: () => void
  onCrop: (src: string) => void
}) {
  useEditorTick(editor)
  const sel = selectedImage(editor.state)
  useRepositionMenu(editor, imageMenuKey, sel ? `${sel.pos}:${sel.node.attrs.layout}` : null)
  if (!sel) return null
  const a = normalizeImageAttrs(sel.node.attrs)
  const free = FREE_LAYOUTS.includes(a.layout)
  const wrap = WRAP_LAYOUTS.includes(a.layout)
  const maxOpacity = a.layout === "behind" ? RANGES.opacityBehindMax : 100
  const altMissing = !a.decorative && !a.alt.trim()

  return (
    <div className={barClass} dir="rtl" data-rc-toolbar="image">
      <div className={rowClass} role="toolbar" aria-label={S.image.layout}>
        {(["inline", "wrap-left", "wrap-right", "block", "behind", "front"] as const).map((layout) => (
          <Btn
            key={layout}
            label={LAYOUT_LABEL[layout]}
            pressed={a.layout === layout}
            onClick={() => setImageLayout(editor, layout)}
          >
            <LayoutIcon layout={layout} />
          </Btn>
        ))}
        {a.layout === "block" ? (
          <>
            <Sep />
            {IMAGE_ALIGNS.map((align) => (
              <Btn
                key={align}
                wide
                label={{ left: S.image.alignLeft, center: S.image.alignCenter, right: S.image.alignRight }[align]}
                pressed={a.align === align}
                onClick={() => updateImage(editor, { align })}
              >
                {{ left: S.image.alignLeft, center: S.image.alignCenter, right: S.image.alignRight }[align]}
              </Btn>
            ))}
          </>
        ) : null}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{S.image.size}</span>
        {[25, 50, 75, 100].map((w) => (
          <Btn key={w} wide label={`${w}%`} pressed={a.width === w} onClick={() => updateImage(editor, { width: w })}>
            {w}%
          </Btn>
        ))}
        <Sep />
        <Btn label={S.image.replace} onClick={onReplace}>
          <ArrowPathIcon className="size-4" />
        </Btn>
        <Btn label={S.crop.title} onClick={() => a.src && onCrop(a.src)}>
          <ScissorsIcon className="size-4" />
        </Btn>
        <Btn
          label={S.image.remove}
          onClick={() =>
            confirmDelete(editor.view, S.deletes.image, () => editor.chain().focus().deleteSelection().run())
          }
        >
          <TrashIcon className="size-4" />
        </Btn>
      </div>

      <div className={rowClass}>
        <label className="flex items-center gap-1.5 px-1 text-[11px]">
          <span className="text-muted-foreground">{S.image.opacity}</span>
          <input
            type="range"
            min={RANGES.opacity.min}
            max={maxOpacity}
            step={5}
            value={Math.min(a.opacity, maxOpacity)}
            onChange={(e) => updateImage(editor, { opacity: Number(e.target.value) })}
            className="w-24 accent-current"
            aria-label={S.image.opacity}
          />
          <span className="w-8 tabular-nums">{Math.min(a.opacity, maxOpacity)}%</span>
        </label>
        <Btn wide label={S.image.rounded} pressed={a.rounded} onClick={() => updateImage(editor, { rounded: !a.rounded })}>
          {S.image.rounded}
        </Btn>
        {wrap || free ? (
          <label className="flex items-center gap-1 px-1 text-[11px]">
            <span className="text-muted-foreground">{S.image.mobile}</span>
            <select
              className={cn(inputClass, "pe-6")}
              value={a.mobile}
              onChange={(e) => updateImage(editor, { mobile: e.target.value })}
            >
              <option value="auto">{wrap ? S.image.mobileFullWidth : S.image.mobileNormal}</option>
              <option value="keep">{S.image.mobileKeep}</option>
            </select>
          </label>
        ) : null}
      </div>

      <div className={cn(rowClass, "gap-1.5")}>
        <input
          className={cn(inputClass, "w-56", altMissing && "border-destructive ring-1 ring-destructive/40")}
          placeholder={S.image.altPlaceholder}
          aria-label={S.image.alt}
          aria-invalid={altMissing || undefined}
          value={a.decorative ? "" : a.alt}
          disabled={a.decorative}
          onChange={(e) => updateImage(editor, { alt: e.target.value })}
        />
        <label className="flex items-center gap-1 text-[11px]">
          <input
            type="checkbox"
            checked={a.decorative}
            onChange={(e) => updateImage(editor, { decorative: e.target.checked })}
          />
          {S.image.decorative}
        </label>
        <input
          className={cn(inputClass, "w-44")}
          placeholder={S.image.captionPlaceholder}
          aria-label={S.image.caption}
          value={a.caption}
          onChange={(e) => updateImage(editor, { caption: e.target.value })}
        />
      </div>

      <div className={cn(rowClass, "gap-2")}>
        <label className="flex items-center gap-1.5 text-[11px]">
          <span className="text-muted-foreground">{S.media.focal}</span>
          {/* Click in the pad to set the focal point (% from top-start). */}
          <button
            type="button"
            className="border-input relative size-9 rounded border"
            aria-label={S.media.focal}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const fx = Math.round(((e.clientX - r.left) / r.width) * 100)
              const fy = Math.round(((e.clientY - r.top) / r.height) * 100)
              updateImage(editor, {
                fx: Math.min(100, Math.max(0, fx)),
                fy: Math.min(100, Math.max(0, fy)),
              })
            }}
          >
            <span
              className="bg-primary absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: `${a.fx}%`, top: `${a.fy}%` }}
            />
          </button>
        </label>
        <label className="flex items-center gap-1 px-1 text-[11px]">
          <span className="text-muted-foreground">{S.media.rotate}</span>
          <input
            type="range"
            min={-15}
            max={15}
            step={1}
            value={a.rotate}
            onChange={(e) => updateImage(editor, { rotate: Number(e.target.value) })}
            className="w-16 accent-current"
            aria-label={S.media.rotate}
          />
          <span className="w-7 tabular-nums">{a.rotate}°</span>
        </label>
        <Btn wide label={S.media.border} pressed={a.border} onClick={() => updateImage(editor, { border: !a.border })}>
          {S.media.border}
        </Btn>
        <Btn wide label={S.media.shadow} pressed={a.shadow} onClick={() => updateImage(editor, { shadow: !a.shadow })}>
          {S.media.shadow}
        </Btn>
        <Btn wide label={S.media.lightbox} pressed={a.lightbox} onClick={() => updateImage(editor, { lightbox: !a.lightbox })}>
          {S.media.lightbox}
        </Btn>
      </div>
      {altMissing ? (
        <p className="text-destructive px-1 text-[11px]">{S.image.altRequired}</p>
      ) : null}
    </div>
  )
}

// ============================================================
// Cards
// ============================================================

type CardContext = {
  groupPos: number
  group: PMNode
  cardPos: number | null
  card: PMNode | null
  index: number
}

export function cardContext(state: EditorState): CardContext | null {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === "cardGroup") {
      const groupPos = $from.before(d)
      const cardDepth = d + 1 <= $from.depth ? d + 1 : null
      const card = cardDepth ? $from.node(cardDepth) : null
      return {
        groupPos,
        group: node,
        cardPos: cardDepth ? $from.before(cardDepth) : null,
        card: card?.type.name === "card" ? card : null,
        index: cardDepth ? $from.index(d) : -1,
      }
    }
  }
  if (state.selection instanceof NodeSelection && state.selection.node.type.name === "cardGroup") {
    return { groupPos: state.selection.from, group: state.selection.node, cardPos: null, card: null, index: -1 }
  }
  return null
}

export function CardToolbar({
  editor,
  onPickImage,
}: {
  editor: Editor
  onPickImage: (cardPos: number) => void
}) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={cardMenuKey}
      appendTo={appendToBody}
      options={inCanvas("top-start")}
      className="z-[70]"
      getReferencedVirtualElement={() => {
        // Anchor to the card being edited (a whole group can be taller than
        // the screen, which would push the bar out of view).
        const ctx = cardContext(editor.state)
        const pos = ctx ? (ctx.cardPos ?? ctx.groupPos) : null
        const dom = pos != null ? (editor.view.nodeDOM(pos) as HTMLElement | null) : null
        if (!dom) return null
        return { getBoundingClientRect: () => dom.getBoundingClientRect(), getClientRects: () => dom.getClientRects() }
      }}
      shouldShow={({ editor: ed, state }) =>
        ed.isEditable && !selectedImage(state) && !!cardContext(state)
      }
    >
      <CardToolbarBody editor={editor} onPickImage={onPickImage} />
    </BubbleMenu>
  )
}

function CardToolbarBody({ editor, onPickImage }: { editor: Editor; onPickImage: (cardPos: number) => void }) {
  useEditorTick(editor)
  const ctx = cardContext(editor.state)
  useRepositionMenu(editor, cardMenuKey, ctx ? `${ctx.groupPos}:${ctx.cardPos}` : null)
  if (!ctx) return null
  const g = normalizeCardGroupAttrs(ctx.group.attrs)
  const card = ctx.card ? normalizeCardAttrs(ctx.card.attrs) : null
  const { view } = editor

  const setGroup = (attrs: Record<string, unknown>) =>
    view.dispatch(view.state.tr.setNodeMarkup(ctx.groupPos, undefined, { ...ctx.group.attrs, ...attrs }))
  const setCard = (attrs: Record<string, unknown>) => {
    if (ctx.cardPos == null || !ctx.card) return
    view.dispatch(view.state.tr.setNodeMarkup(ctx.cardPos, undefined, { ...ctx.card.attrs, ...attrs }))
  }
  const schema = view.state.schema
  const emptyCard = () =>
    schema.nodes.card.create({ ...DEFAULT_CARD }, [schema.nodes.cardTitle.create(), schema.nodes.cardText.create()])

  const insertAfter = (node: PMNode) => {
    const at =
      ctx.cardPos != null && ctx.card
        ? ctx.cardPos + ctx.card.nodeSize
        : ctx.groupPos + ctx.group.nodeSize - 1
    const tr = view.state.tr.insert(at, node)
    view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(at + 2))))
    view.focus()
  }
  const removeCard = () => {
    if (ctx.cardPos == null || !ctx.card) return
    const last = ctx.group.childCount <= 1
    confirmDelete(view, last ? S.deletes.cards : S.deletes.card, () => {
      if (last) {
        view.dispatch(view.state.tr.delete(ctx.groupPos, ctx.groupPos + ctx.group.nodeSize))
      } else if (ctx.cardPos != null && ctx.card) {
        view.dispatch(view.state.tr.delete(ctx.cardPos, ctx.cardPos + ctx.card.nodeSize))
      }
      view.focus()
    })
  }
  const removeGroup = () =>
    confirmDelete(view, S.deletes.cards, () =>
      view.dispatch(view.state.tr.delete(ctx.groupPos, ctx.groupPos + ctx.group.nodeSize)),
    )
  const href = card?.href ?? ""
  const hrefInvalid = !!ctx.card && !!(ctx.card.attrs.href as string | null) && !isSafeHref(ctx.card.attrs.href)
  const altMissing = !!card?.src && !card.decorative && !card.alt.trim()

  return (
    <div className={barClass} dir="rtl" data-rc-toolbar="cards">
      <div className={rowClass}>
        <span className="text-muted-foreground px-1 text-[11px]">{S.cards.columns}</span>
        {[1, 2, 3, 4].map((n) => (
          <Btn key={n} label={`${S.cards.columns} ${n}`} pressed={g.columns === n} onClick={() => setGroup({ columns: n })}>
            {n}
          </Btn>
        ))}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{S.cards.imagePos}</span>
        {CARD_IMAGE_POSITIONS.map((p) => (
          <Btn key={p} wide label={S.cards[p]} pressed={g.image === p} onClick={() => setGroup({ image: p })}>
            {S.cards[p]}
          </Btn>
        ))}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{S.cards.style}</span>
        {CARD_VARIANTS.map((v) => (
          <Btn key={v} wide label={S.cards[v]} pressed={g.variant === v} onClick={() => setGroup({ variant: v })}>
            {S.cards[v]}
          </Btn>
        ))}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{S.cards.ratio}</span>
        {CARD_RATIOS.map((r) => (
          <Btn key={r} wide label={r === "original" ? S.cards.original : r} pressed={g.ratio === r} onClick={() => setGroup({ ratio: r })}>
            {r === "original" ? S.cards.original : r}
          </Btn>
        ))}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{S.cards.layout}</span>
        {CARD_LAYOUTS.map((l) => (
          <Btn key={l} wide label={S.cards[l]} pressed={g.layout === l} onClick={() => setGroup({ layout: l })}>
            {S.cards[l]}
          </Btn>
        ))}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{S.cards.hover}</span>
        {CARD_HOVERS.map((h) => (
          <Btn
            key={h}
            wide
            label={S.cards[h === "none" ? "hoverNone" : h === "border" ? "hoverBorder" : h]}
            pressed={g.hover === h}
            onClick={() => setGroup({ hover: h })}
          >
            {S.cards[h === "none" ? "hoverNone" : h === "border" ? "hoverBorder" : h]}
          </Btn>
        ))}
      </div>

      <div className={rowClass}>
        <Btn wide label={S.cards.add} onClick={() => insertAfter(emptyCard())}>
          <PlusIcon className="size-4" />
          <span className="ms-1">{S.cards.add}</span>
        </Btn>
        {ctx.card ? (
          <>
            <Btn label={S.cards.duplicate} onClick={() => insertAfter(ctx.card!.copy(ctx.card!.content))}>
              <DocumentDuplicateIcon className="size-4" />
            </Btn>
            {/* RTL dashboard: "back" points right. */}
            <Btn
              label={S.cards.moveBack}
              disabled={ctx.index <= 0}
              onClick={() => moveCard(view, ctx.groupPos, ctx.index, ctx.index - 1)}
            >
              <ChevronRightIcon className="size-4" />
            </Btn>
            <Btn
              label={S.cards.moveForward}
              disabled={ctx.index >= ctx.group.childCount - 1}
              onClick={() => moveCard(view, ctx.groupPos, ctx.index, ctx.index + 1)}
            >
              <ChevronLeftIcon className="size-4" />
            </Btn>
            <Btn label={card?.src ? S.image.replace : S.cards.addImage} onClick={() => ctx.cardPos != null && onPickImage(ctx.cardPos)}>
              <PhotoIcon className="size-4" />
            </Btn>
            {card?.src ? (
              <Btn wide label={S.cards.removeImage} onClick={() => setCard({ src: null, alt: "", naturalWidth: null, naturalHeight: null })}>
                {S.cards.removeImage}
              </Btn>
            ) : null}
            <Btn label={S.cards.remove} onClick={removeCard}>
              <TrashIcon className="size-4" />
            </Btn>
          </>
        ) : null}
        <Sep />
        <Btn
          wide
          label={S.cards.removeGroup}
          onClick={removeGroup}
        >
          {S.cards.removeGroup}
        </Btn>
      </div>

      {ctx.card && card ? (
        <div className={cn(rowClass, "gap-1.5")}>
          <span className="text-muted-foreground px-1 text-[11px]">{S.cards.icon}</span>
          <select
            className={inputClass}
            aria-label={S.cards.icon}
            value={card.icon}
            onChange={(e) => setCard({ icon: e.target.value })}
          >
            <option value="none">{S.cards.noIcon}</option>
            {BUTTON_ICONS.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
          <input
            className={cn(inputClass, "w-24")}
            placeholder={S.cards.badgePlaceholder}
            aria-label={S.cards.badge}
            value={card.badge}
            onChange={(e) => setCard({ badge: e.target.value })}
          />
          <input
            className={cn(inputClass, "w-28")}
            placeholder={S.cards.btnLabelPlaceholder}
            aria-label={S.cards.btn}
            value={card.btnLabel}
            onChange={(e) => setCard({ btnLabel: e.target.value })}
          />
          <input
            className={cn(inputClass, "w-36")}
            dir="ltr"
            placeholder={S.cards.btnHrefPlaceholder}
            aria-label={S.cards.btnHrefPlaceholder}
            value={card.btnHref ?? ""}
            onChange={(e) => setCard({ btnHref: e.target.value.trim() || null })}
          />
          <select
            className={inputClass}
            aria-label={S.buttons.style}
            value={card.btnVariant}
            onChange={(e) => setCard({ btnVariant: e.target.value })}
          >
            {BUTTON_VARIANTS.map((v) => (
              <option key={v} value={v}>
                {S.buttons[v]}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {ctx.card && card ? (
        <div className={cn(rowClass, "gap-1.5")}>
          <input
            className={cn(inputClass, "w-52", hrefInvalid && "border-destructive")}
            dir="ltr"
            placeholder={S.cards.linkPlaceholder}
            aria-label={S.cards.link}
            title={S.cards.linkHint}
            value={(ctx.card.attrs.href as string | null) ?? href}
            onChange={(e) => setCard({ href: e.target.value.trim() || null })}
          />
          <label className="flex items-center gap-1 text-[11px]">
            <input type="checkbox" checked={card.newTab} onChange={(e) => setCard({ newTab: e.target.checked })} />
            {S.cards.newTab}
          </label>
          {card.src ? (
            <>
              <input
                className={cn(inputClass, "w-48", altMissing && "border-destructive ring-1 ring-destructive/40")}
                placeholder={S.image.altPlaceholder}
                aria-label={S.image.alt}
                aria-invalid={altMissing || undefined}
                value={card.decorative ? "" : card.alt}
                disabled={card.decorative}
                onChange={(e) => setCard({ alt: e.target.value })}
              />
              <label className="flex items-center gap-1 text-[11px]">
                <input type="checkbox" checked={card.decorative} onChange={(e) => setCard({ decorative: e.target.checked })} />
                {S.image.decorative}
              </label>
            </>
          ) : null}
        </div>
      ) : null}
      {hrefInvalid ? <p className="text-destructive px-1 text-[11px]">{S.link.invalid}</p> : null}
      {altMissing ? <p className="text-destructive px-1 text-[11px]">{S.image.altRequired}</p> : null}
    </div>
  )
}

// ============================================================
// Columns toolbar — count, widths, order on phones, unwrap / delete
// ============================================================

const TWO_COLUMN_PRESETS = [
  [50, 50],
  [33.3, 66.7],
  [66.7, 33.3],
  [25, 75],
  [75, 25],
]

/** The widths drawn as bars, in the document's own direction. */
function RatioIcon({ widths, dir }: { widths: number[]; dir: string }) {
  return (
    <span className="inline-flex h-3 w-9 gap-[2px]" dir={dir} aria-hidden>
      {widths.map((w, i) => (
        <span key={i} className="rounded-[1px] bg-current opacity-60" style={{ flexGrow: w }} />
      ))}
    </span>
  )
}

export function ColumnsToolbar({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={columnsMenuKey}
      appendTo={appendToBody}
      options={inCanvas("top-start")}
      className="z-[70]"
      getReferencedVirtualElement={() => {
        const ctx = columnsContext(editor.state)
        const dom = ctx ? (editor.view.nodeDOM(ctx.pos) as HTMLElement | null) : null
        if (!dom) return null
        return { getBoundingClientRect: () => dom.getBoundingClientRect(), getClientRects: () => dom.getClientRects() }
      }}
      shouldShow={({ editor: ed, state }) =>
        ed.isEditable && !selectedImage(state) && !cardContext(state) && !!columnsContext(state)
      }
    >
      <ColumnsToolbarBody editor={editor} />
    </BubbleMenu>
  )
}

function ColumnsToolbarBody({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const ctx = columnsContext(editor.state)
  useRepositionMenu(editor, columnsMenuKey, ctx ? ctx.pos : null)
  if (!ctx) return null
  const { view } = editor
  const count = ctx.node.childCount
  const { widths, stack } = ctx.attrs
  const dir = view.dom.getAttribute("dir") ?? "rtl"
  const presets = count === 2 ? TWO_COLUMN_PRESETS : [equalColumnWidths(count)]
  const same = (a: number[], b: number[]) =>
    a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.15)
  const countLabel = { 2: S.layout.cols2, 3: S.layout.cols3, 4: S.layout.cols4 } as Record<number, string>

  return (
    <div className={barClass} dir="rtl">
      <div className={rowClass}>
        {[2, 3, 4].map((n) => (
          <Btn key={n} wide label={countLabel[n]} pressed={count === n} onClick={() => setColumnCount(view, ctx, n)}>
            {countLabel[n]}
          </Btn>
        ))}
        <Sep />
        {presets.map((p) => (
          <Btn
            key={p.join("-")}
            wide
            label={`${S.layout.widths}: ${p.map((w) => `${Math.round(w)}%`).join(" / ")}`}
            pressed={same(widths, p)}
            onClick={() => setColumnsAttrs(view, ctx, { widths: p })}
          >
            <RatioIcon widths={p} dir={dir} />
          </Btn>
        ))}
      </div>
      <div className={rowClass}>
        <span className="text-muted-foreground px-1 text-[11px]">{S.layout.mobileOrder}</span>
        <Btn wide label={S.layout.mobileNormal} pressed={stack === "normal"} onClick={() => setColumnsAttrs(view, ctx, { stack: "normal" })}>
          {S.layout.mobileNormal}
        </Btn>
        <Btn wide label={S.layout.mobileReverse} pressed={stack === "reverse"} onClick={() => setColumnsAttrs(view, ctx, { stack: "reverse" })}>
          {S.layout.mobileReverse}
        </Btn>
        <Sep />
        <Btn wide label={S.layout.unwrap} onClick={() => unwrapColumns(view, ctx)}>
          {S.layout.unwrap}
        </Btn>
        <Btn label={S.layout.remove} onClick={() => deleteColumns(view, ctx)}>
          <TrashIcon className="size-4" />
        </Btn>
      </div>
    </div>
  )
}

// ============================================================
// Text box — style presets + optional title
// ============================================================

const tboxMenuKey = new PluginKey("richPageTextBox")

function textBoxContext(state: EditorState): { pos: number; node: PMNode } | null {
  const { $from } = state.selection
  for (let d = $from.depth; d >= 0; d--) {
    const n = $from.node(d)
    if (n.type.name === "textBox") return { pos: $from.before(d), node: n }
  }
  const sel = state.selection
  if (sel instanceof NodeSelection && sel.node.type.name === "textBox") {
    return { pos: sel.from, node: sel.node }
  }
  return null
}

export function TextBoxToolbar({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={tboxMenuKey}
      appendTo={appendToBody}
      options={inCanvas("top-start")}
      className="z-[70]"
      getReferencedVirtualElement={() => {
        const ctx = textBoxContext(editor.state)
        const dom = ctx ? (editor.view.nodeDOM(ctx.pos) as HTMLElement | null) : null
        if (!dom) return null
        return { getBoundingClientRect: () => dom.getBoundingClientRect(), getClientRects: () => dom.getClientRects() }
      }}
      shouldShow={({ editor: ed, state }) =>
        ed.isEditable && !selectedImage(state) && !!textBoxContext(state)
      }
    >
      <TextBoxToolbarBody editor={editor} />
    </BubbleMenu>
  )
}

function TextBoxToolbarBody({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const ctx = textBoxContext(editor.state)
  useRepositionMenu(editor, tboxMenuKey, ctx?.pos)
  if (!ctx) return null
  const tbox = String(ctx.node.attrs.tbox ?? "note")
  const title = String(ctx.node.attrs.title ?? "")
  const set = (attrs: Record<string, unknown>) =>
    editor.view.dispatch(
      editor.view.state.tr.setNodeMarkup(ctx.pos, undefined, { ...ctx.node.attrs, ...attrs }),
    )
  return (
    <div className={barClass} dir="rtl" data-rc-toolbar="textbox">
      <div className={rowClass}>
        {TEXT_BOX_STYLES.map((t) => (
          <Btn key={t} wide label={S.tbox[t]} pressed={tbox === t} onClick={() => set({ tbox: t })}>
            {S.tbox[t]}
          </Btn>
        ))}
        <Sep />
        <input
          className={cn(inputClass, "w-40")}
          placeholder={S.tbox.titlePlaceholder}
          aria-label={S.tbox.title}
          value={title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </div>
    </div>
  )
}

// ============================================================
// Free item — lock, layer, hide, name, delete
// ============================================================

const freeMenuKey = new PluginKey("richPageFreeItem")

export function FreeItemToolbar({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={freeMenuKey}
      appendTo={appendToBody}
      options={inCanvas("top-start")}
      className="z-[70]"
      getReferencedVirtualElement={() => {
        const ctx = freeItemContext(editor.state)
        const dom = ctx ? (editor.view.nodeDOM(ctx.pos) as HTMLElement | null) : null
        if (!dom) return null
        return { getBoundingClientRect: () => dom.getBoundingClientRect(), getClientRects: () => dom.getClientRects() }
      }}
      shouldShow={({ editor: ed, state }) =>
        ed.isEditable && !selectedImage(state) && !!freeItemContext(state)
      }
    >
      <FreeItemToolbarBody editor={editor} />
    </BubbleMenu>
  )
}

function FreeItemToolbarBody({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const ctx = freeItemContext(editor.state)
  useRepositionMenu(editor, freeMenuKey, ctx?.pos)
  if (!ctx) return null
  const a = normalizeFreeItemAttrs(ctx.node.attrs)
  const dev: FreeDevice =
    (editor.view.dom.closest("[data-device]") as HTMLElement | null)?.dataset.device === "tablet"
      ? "t"
      : (editor.view.dom.closest("[data-device]") as HTMLElement | null)?.dataset.device === "mobile"
        ? "m"
        : "d"
  const box = freeItemBox(a, dev)
  const hidden = new Set(a.hidden.split(/\s+/).filter(Boolean))
  const set = (attrs: Record<string, unknown>) =>
    editor.view.dispatch(
      editor.view.state.tr.setNodeMarkup(ctx.pos, undefined, { ...ctx.node.attrs, ...attrs }),
    )
  const setBox = (b: Partial<typeof box>) => set({ [dev]: freeBoxToString({ ...box, ...b }) })
  const align = (mode: "start" | "center" | "end" | "top" | "middle" | "bottom") =>
    alignFreeItem(editor.view, ctx.pos, ctx.node, dev, mode)
  const toggleHide = (d: string) => {
    const next = new Set(hidden)
    if (next.has(d)) next.delete(d)
    else next.add(d)
    set({ hidden: [...next].join(" ") })
  }
  const remove = () =>
    confirmDelete(editor.view, S.deletes.freeItem, () => {
      editor.view.dispatch(editor.state.tr.delete(ctx.pos, ctx.pos + ctx.node.nodeSize))
      editor.view.focus()
    })
  return (
    <div className={barClass} dir="rtl" data-rc-toolbar="free-item">
      <div className={rowClass}>
        <Btn label={S.free.layerUp} onClick={() => setBox({ z: Math.min(50, box.z + 1) })}>
          <ChevronUpIcon className="size-4" />
        </Btn>
        <Btn label={S.free.layerDown} onClick={() => setBox({ z: Math.max(0, box.z - 1) })}>
          <ChevronDownIcon className="size-4" />
        </Btn>
        <Btn label={S.free.bringFront} onClick={() => setBox({ z: 50 })}>
          <ArrowUpIcon className="size-4" />
        </Btn>
        <Btn label={S.free.sendBack} onClick={() => setBox({ z: 0 })}>
          <ArrowDownIcon className="size-4" />
        </Btn>
        <Sep />
        {/* Align: horizontal trio then vertical trio (RTL-safe labels). */}
        <Btn label={S.free.alignStart} onClick={() => align("start")}>
          <ChevronLeftIcon className="size-4 rtl:-scale-x-100" />
        </Btn>
        <Btn label={S.free.alignCenter} onClick={() => align("center")}>
          <ArrowsPointingOutIcon className="size-4" />
        </Btn>
        <Btn label={S.free.alignEnd} onClick={() => align("end")}>
          <ChevronRightIcon className="size-4 rtl:-scale-x-100" />
        </Btn>
        <Btn label={S.free.alignTop} onClick={() => align("top")}>
          <ArrowUpIcon className="size-4" />
        </Btn>
        <Btn label={S.free.alignMiddle} onClick={() => align("middle")}>
          <ChevronUpIcon className="size-4 rotate-90" />
        </Btn>
        <Btn label={S.free.alignBottom} onClick={() => align("bottom")}>
          <ArrowDownIcon className="size-4" />
        </Btn>
        {dev !== "d" && freeItemHasOwnBox(a, dev) && (
          <Btn
            label={S.free.resetDevice}
            onClick={() => resetFreeItemDevice(editor.view, ctx.pos, ctx.node, dev)}
          >
            <ArrowPathIcon className="size-4" />
          </Btn>
        )}
        <Sep />
        <Btn label={a.lock ? S.free.unlock : S.free.lock} pressed={a.lock} onClick={() => set({ lock: !a.lock })}>
          <LockClosedIcon className="size-4" />
        </Btn>
        {(["desktop", "tablet", "mobile"] as const).map((d) => (
          <Btn
            key={d}
            label={`${S.free.hide} ${S.designer[d]}`}
            pressed={hidden.has(d)}
            onClick={() => toggleHide(d)}
          >
            <EyeSlashIcon className="size-4" />
          </Btn>
        ))}
        <Sep />
        <input
          className={cn(inputClass, "w-28")}
          placeholder={S.free.namePlaceholder}
          aria-label={S.free.name}
          value={a.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <Sep />
        <Btn label={S.free.remove} onClick={remove}>
          <TrashIcon className="size-4" />
        </Btn>
      </div>
    </div>
  )
}
