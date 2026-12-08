"use client"

import { useEffect, useReducer, useRef, useState, type ReactNode } from "react"
import type { Editor } from "@tiptap/react"
import type { Node as PMNode } from "@tiptap/pm/model"
import { NodeSelection, Selection, type EditorState } from "@tiptap/pm/state"
import {
  ArrowPathIcon,
  ArrowsPointingOutIcon,
  MapPinIcon,
  ArrowUturnLeftIcon,
  ScissorsIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  DocumentDuplicateIcon,
  EllipsisHorizontalIcon,
  EyeIcon,
  EyeSlashIcon,
  LockClosedIcon,
  PhotoIcon,
  LinkIcon,
  PencilSquareIcon,
  ArrowTopRightOnSquareIcon,
  XMarkIcon,
  PlusIcon,
  Squares2X2Icon,
  TrashIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import {
  confirmDelete,
  moveCard,
  selectedImage,
  selectedVideo,
} from "@/components/about/rich-page/editor-extensions"
import { showPlayerAsLink } from "@/components/about/rich-page/video-links"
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
  normalizeVideoEmbed,
  RANGES,
  videoPageUrl,
  WRAP_LAYOUTS,
  type ImageLayout,
  hotspotsOf,
} from "@/lib/rich-page/schema"
import {
  columnsContext,
  deleteColumns,
  setColumnCount,
  setColumnsAttrs,
  unwrapColumns,
} from "@/components/about/rich-page/layout-blocks"
import {
  ANIM_KINDS,
  BUTTON_ICONS,
  BUTTON_VARIANTS,
  CARD_HOVERS,
  CARD_LAYOUTS,
  equalColumnWidths,
  freeBoxToString,
  GALLERY_COLS,
  ICON_SIZES,
  IMAGE_FILTERS,
  IMAGE_HOVERS,
  IMAGE_MASKS,
  normalizeAboutGallery,
  normalizeAboutIcon,
  normalizeAboutLogos,
  normalizeAboutMap,
  normalizeAboutShape,
  normalizeAboutStats,
  normalizeAboutToc,
  normalizeFreeItemAttrs,
  normalizeGalleryItem,
  normalizeLogoItem,
  normalizeSocialItem,
  SHAPE_KINDS,
  SOCIAL_NETS,
  STAT_COLS,
  STAT_DIGITS,
  TEXT_BOX_STYLES,
  type AnimKind,
  type ImageHover,
} from "@/lib/rich-page/schema"
import {
  BENTO_COLS,
  BENTO_LOOKS,
  FLIP_COLS,
  MARQUEE_SPEEDS,
  normalizeBarValue,
  normalizeBento,
  normalizeBentoCell,
  normalizeFlips,
  normalizeMarquee,
  normalizeTabs,
  TAB_LOOKS,
} from "@/lib/rich-page/extras"
import { DAYS, normalizeHours, normalizeQr, QR_KINDS, QR_SIZES } from "@/lib/rich-page/extras-render"
import { ICON_NAMES } from "@/lib/rich-page/icons"
import {
  alignFreeItem,
  freeItemBox,
  freeItemContext,
  freeItemHasOwnBox,
  itemHost,
  resetFreeItemDevice,
  type FreeDevice,
} from "@/components/about/rich-page/free-items"
import { floatBlock, floatCard, floatImage, unfloat } from "@/components/about/rich-page/float"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage
const X = NS.richPage.blocks.extras

const ANIM_LABEL: Record<AnimKind, string> = {
  none: S.anim.none,
  fade: S.anim.fade,
  up: S.anim.up,
  down: S.anim.down,
  start: S.anim.start,
  end: S.anim.end,
  zoom: S.anim.zoom,
}
const IMAGE_HOVER_LABEL: Record<ImageHover, string> = {
  none: S.image.hoverNone,
  zoom: S.image.hoverZoom,
  lift: S.image.hoverLift,
}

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
export function inCanvas(placement: "top" | "top-start") {
  const stage = typeof document !== "undefined" ? document.querySelector<HTMLElement>(".rc-stage") : null
  if (!stage) return { ...bubbleOptions, placement }
  return {
    ...bubbleOptions,
    placement,
    flip: { boundary: stage, padding: 8 },
    shift: { boundary: stage, padding: 8 },
  }
}
export const appendToBody = () =>
  (typeof document !== "undefined" ? document.body : null) as HTMLElement
/**
 * The designer's own root: a floating bar that lives here sits in the designer's stacking layer,
 * under its side panels and dialogs (which come later in the DOM and higher in z), and under every
 * menu that opens from the body.
 */
export const appendToDesigner = () =>
  (typeof document !== "undefined" ? (document.querySelector<HTMLElement>("[data-rc-designer]") ?? document.body) : null) as HTMLElement

/** The tools of a block live in the docked tools row under the main toolbar (never over the page). */
const barClass = "text-foreground relative flex max-w-full flex-col gap-1.5 py-1"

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

export function ImageToolbarBody({
  editor,
  onReplace,
  onCrop,
  onHotspots,
}: {
  editor: Editor
  onReplace: () => void
  onCrop: (src: string) => void
  onHotspots: (pos: number) => void
}) {
  useEditorTick(editor)
  const sel = selectedImage(editor.state)
  if (!sel) return null
  const a = normalizeImageAttrs(sel.node.attrs)
  const free = FREE_LAYOUTS.includes(a.layout)
  const wrap = WRAP_LAYOUTS.includes(a.layout)
  const maxOpacity = a.layout === "behind" ? RANGES.opacityBehindMax : 100
  const altMissing = !a.decorative && !a.alt.trim()

  return (
    <div className={barClass} dir={UI_DIR} data-rc-toolbar="image">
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
        {!free ? (
          <Btn label={S.float.float} onClick={() => floatImage(editor.view, sel.pos)}>
            <ArrowsPointingOutIcon className="size-4" />
          </Btn>
        ) : null}
        <Btn
          label={`${S.hotspots.open}${a.hs ? ` (${S.hotspots.count(hotspotsOf(a).length)})` : ""}`}
          pressed={!!a.hs}
          onClick={() => onHotspots(sel.pos)}
        >
          <MapPinIcon className="size-4" />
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
        <label className="flex items-center gap-1 px-1 text-[11px]">
          <span className="text-muted-foreground">{S.image.hover}</span>
          <select
            className={cn(inputClass, "pe-6")}
            value={a.hover}
            onChange={(e) => updateImage(editor, { hover: e.target.value })}
          >
            {IMAGE_HOVERS.map((h) => (
              <option key={h} value={h}>
                {IMAGE_HOVER_LABEL[h]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={cn(rowClass, "gap-x-2")} role="group" aria-label={S.image.filters}>
        <label className="flex items-center gap-1 px-1 text-[11px]">
          <span className="text-muted-foreground">{S.image.mask}</span>
          <select
            className={cn(inputClass, "pe-6")}
            value={a.mask}
            onChange={(e) => updateImage(editor, { mask: e.target.value })}
          >
            {IMAGE_MASKS.map((m) => (
              <option key={m} value={m}>
                {{ none: S.image.maskNone, circle: S.image.maskCircle, rounded: S.image.maskRounded, arch: S.image.maskArch, blob: S.image.maskBlob }[m]}
              </option>
            ))}
          </select>
        </label>
        {(
          [
            ["fb", S.image.brightness],
            ["fc", S.image.contrast],
            ["fs", S.image.saturation],
            ["fg", S.image.grayscale],
            ["fbl", S.image.blur],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-1 text-[11px]">
            <span className="text-muted-foreground">{label}</span>
            <input
              type="range"
              min={IMAGE_FILTERS[key].min}
              max={IMAGE_FILTERS[key].max}
              step={key === "fbl" ? 1 : 5}
              value={a[key]}
              onChange={(e) => updateImage(editor, { [key]: Number(e.target.value) })}
              className="w-16 accent-current"
              aria-label={label}
            />
          </label>
        ))}
        <Btn
          wide
          label={S.image.resetFilters}
          disabled={!(a.fb !== 100 || a.fc !== 100 || a.fs !== 100 || a.fg !== 0 || a.fbl !== 0)}
          onClick={() => updateImage(editor, { fb: 100, fc: 100, fs: 100, fg: 0, fbl: 0 })}
        >
          {S.image.resetFilters}
        </Btn>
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

type CardPanel = "group" | "card" | "link" | null
/** Which section of the card bar is open is remembered from one card to the next. */
let lastCardPanel: CardPanel = null

export function CardToolbarBody({ editor, onPickImage }: { editor: Editor; onPickImage: (cardPos: number) => void }) {
  useEditorTick(editor)
  const ctx = cardContext(editor.state)
  const [panel, setPanelState] = useState<CardPanel>(lastCardPanel)
  const setPanel = (p: CardPanel) => {
    lastCardPanel = p
    setPanelState(p)
  }
  const toggle = (p: Exclude<CardPanel, null>) => setPanel(panel === p ? null : p)
  // The bar grows and shrinks with its open section: measure again.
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
  const hoverLabel = (h: (typeof CARD_HOVERS)[number]) => S.cards[h === "none" ? "hoverNone" : h === "border" ? "hoverBorder" : h]

  return (
    <div className={barClass} dir={UI_DIR} data-rc-toolbar="cards">
      {/* One short row: what you do with the card, and the sections that open below only when wanted. */}
      <div className={rowClass}>
        <Btn wide label={S.cards.add} onClick={() => insertAfter(emptyCard())}>
          <span className="flex items-center gap-1">
            <PlusIcon className="size-4" />
            {S.cards.add}
          </span>
        </Btn>
        {ctx.card ? (
          <>
            <Btn label={S.cards.duplicate} onClick={() => insertAfter(ctx.card!.copy(ctx.card!.content))}>
              <DocumentDuplicateIcon className="size-4" />
            </Btn>
            {/* RTL dashboard: "back" points right (the arrows turn around in the English, left-to-right interface). */}
            <Btn
              label={S.cards.moveBack}
              disabled={ctx.index <= 0}
              onClick={() => moveCard(view, ctx.groupPos, ctx.index, ctx.index - 1)}
            >
              <ChevronRightIcon className="size-4 ltr:rotate-180" />
            </Btn>
            <Btn
              label={S.cards.moveForward}
              disabled={ctx.index >= ctx.group.childCount - 1}
              onClick={() => moveCard(view, ctx.groupPos, ctx.index, ctx.index + 1)}
            >
              <ChevronLeftIcon className="size-4 ltr:rotate-180" />
            </Btn>
            <Btn label={card?.src ? S.image.replace : S.cards.addImage} onClick={() => ctx.cardPos != null && onPickImage(ctx.cardPos)}>
              <PhotoIcon className="size-4" />
            </Btn>
            <Btn label={S.float.float} onClick={() => ctx.cardPos != null && floatCard(view, ctx.cardPos)}>
              <ArrowsPointingOutIcon className="size-4" />
            </Btn>
            <Btn label={S.cards.remove} onClick={removeCard}>
              <TrashIcon className="size-4" />
            </Btn>
          </>
        ) : null}
        <Sep />
        <SectionBtn icon={Squares2X2Icon} label={S.cards.groupSection} open={panel === "group"} onClick={() => toggle("group")} />
        {ctx.card ? (
          <>
            <SectionBtn icon={PencilSquareIcon} label={S.cards.cardSection} open={panel === "card"} onClick={() => toggle("card")} />
            <span className="relative">
              <SectionBtn icon={LinkIcon} label={S.cards.linkSection} open={panel === "link"} onClick={() => toggle("link")} />
              {hrefInvalid || altMissing ? (
                <span className="bg-destructive absolute -end-0.5 -top-0.5 size-2 rounded-full" aria-hidden />
              ) : null}
            </span>
          </>
        ) : null}
      </div>

      {panel === "group" ? (
        <div className={cn(rowClass, "gap-1 border-t pt-1.5")}>
          {/* One card floating on its own has no row to split: its size is the box (the item's handles). */}
          {ctx.group.childCount === 1 && freeItemContext(editor.state) ? null : (
            <Group caption={S.cards.columns}>
              {[1, 2, 3, 4].map((n) => (
                <Btn key={n} label={`${S.cards.columns} ${n}`} pressed={g.columns === n} onClick={() => setGroup({ columns: n })}>
                  {n}
                </Btn>
              ))}
            </Group>
          )}
          <Group caption={S.cards.imagePos}>
            {CARD_IMAGE_POSITIONS.map((p) => (
              <Btn key={p} wide label={S.cards[p]} pressed={g.image === p} onClick={() => setGroup({ image: p })}>
                {S.cards[p]}
              </Btn>
            ))}
          </Group>
          <Group caption={S.cards.style}>
            {CARD_VARIANTS.map((v) => (
              <Btn key={v} wide label={S.cards[v]} pressed={g.variant === v} onClick={() => setGroup({ variant: v })}>
                {S.cards[v]}
              </Btn>
            ))}
          </Group>
          <Group caption={S.cards.ratio}>
            {CARD_RATIOS.map((r) => (
              // A ratio chosen again = automatic picture height (a dragged height would override it).
              <Btn key={r} wide label={r === "original" ? S.cards.original : r} pressed={g.ratio === r} onClick={() => setGroup({ ratio: r, pic: 0 })}>
                {r === "original" ? S.cards.original : r}
              </Btn>
            ))}
          </Group>
          {/* In a box with its own height the picture's share of the box can be set by hand (or dragged on the card). */}
          {freeItemContext(editor.state) ? (
            <Group caption={S.cards.picHeight}>
              <Btn wide label={S.cards.picAuto} pressed={g.pic === 0} onClick={() => setGroup({ pic: 0 })}>
                {S.cards.picAuto}
              </Btn>
              <input
                type="range"
                dir="ltr"
                className="mx-1 w-24 accent-[#2563eb]"
                min={RANGES.pic.min}
                max={RANGES.pic.max}
                step={1}
                value={g.pic || 60}
                title={S.cards.picHint}
                aria-label={S.cards.picHeight}
                onChange={(e) => setGroup({ pic: Number(e.target.value) })}
              />
              <span className="text-muted-foreground w-9 text-[11px] tabular-nums" dir="ltr">
                {g.pic ? `${g.pic}%` : "—"}
              </span>
            </Group>
          ) : null}
          <Group caption={S.cards.layout}>
            {CARD_LAYOUTS.map((l) => (
              <Btn key={l} wide label={S.cards[l]} pressed={g.layout === l} onClick={() => setGroup({ layout: l })}>
                {S.cards[l]}
              </Btn>
            ))}
          </Group>
          <Group caption={S.cards.hover}>
            {CARD_HOVERS.map((h) => (
              <Btn key={h} wide label={hoverLabel(h)} pressed={g.hover === h} onClick={() => setGroup({ hover: h })}>
                {hoverLabel(h)}
              </Btn>
            ))}
          </Group>
          <Btn wide label={S.cards.removeGroup} onClick={removeGroup}>
            {S.cards.removeGroup}
          </Btn>
        </div>
      ) : null}

      {panel === "card" && ctx.card && card ? (
        <div className={cn(rowClass, "gap-1.5 border-t pt-1.5")}>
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

      {panel === "link" && ctx.card && card ? (
        <div className={cn(rowClass, "gap-1.5 border-t pt-1.5")}>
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
              <Btn wide label={S.cards.removeImage} onClick={() => setCard({ src: null, alt: "", naturalWidth: null, naturalHeight: null })}>
                {S.cards.removeImage}
              </Btn>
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

export function ColumnsToolbarBody({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const ctx = columnsContext(editor.state)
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
    <div className={barClass} dir={UI_DIR} data-rc-toolbar="columns">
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
        <span className="text-muted-foreground px-1 text-[11px]">{S.layout.sticky}</span>
        <select
          className={cn(inputClass, "h-7")}
          value={String(ctx.attrs.sticky ?? 0)}
          onChange={(e) => setColumnsAttrs(view, ctx, { sticky: Number(e.target.value) })}
        >
          <option value="0">{S.layout.stickyNone}</option>
          {widths.map((_, i) => (
            <option key={i} value={String(i + 1)}>
              {i + 1}
            </option>
          ))}
        </select>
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

const TBOX_ORDER: readonly string[] = ["plain", "outline", "note", "info", "success", "warning", "tip"]

export function textBoxContext(state: EditorState): { pos: number; node: PMNode } | null {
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

export function TextBoxToolbarBody({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const ctx = textBoxContext(editor.state)
  if (!ctx) return null
  const tbox = String(ctx.node.attrs.tbox ?? "note")
  const title = String(ctx.node.attrs.title ?? "")
  const set = (attrs: Record<string, unknown>) =>
    editor.view.dispatch(
      editor.view.state.tr.setNodeMarkup(ctx.pos, undefined, { ...ctx.node.attrs, ...attrs }),
    )
  return (
    <div className={barClass} dir={UI_DIR} data-rc-toolbar="textbox">
      {/* One row: the look of the box (the page's own text design first), and its optional title. */}
      <div className={rowClass}>
        <label className="flex items-center gap-1 text-[11px]">
          <span className="text-muted-foreground">{S.float.styleLabel}</span>
          <select
            className={cn(inputClass, "w-56")}
            aria-label={S.float.styleLabel}
            value={tbox}
            onChange={(e) => set({ tbox: e.target.value })}
          >
            {[...TEXT_BOX_STYLES].sort((a, b) => TBOX_ORDER.indexOf(a) - TBOX_ORDER.indexOf(b)).map((t) => (
              <option key={t} value={t}>
                {S.tbox[t]}
              </option>
            ))}
          </select>
        </label>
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


type FreePanel = "size" | "arrange" | "show" | "more" | null
/** Which section of the floating item's bar is open is remembered from one item to the next. */
let lastFreePanel: FreePanel = null

/** A small captioned group of controls inside an opened section of a bar. */
function Group({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-md border px-1 py-0.5">
      <span className="text-muted-foreground px-1 text-[10px] font-medium">{caption}</span>
      {children}
    </div>
  )
}

/** A section button of a bar: icon, short text, and pressed while its section is open. */
function SectionBtn({ icon: Icon, label, open, onClick }: { icon: typeof PlusIcon; label: string; open: boolean; onClick: () => void }) {
  return (
    <Btn wide label={label} pressed={open} onClick={onClick}>
      <span className="flex items-center gap-1">
        <Icon className="size-4" />
        <span>{label}</span>
        <ChevronDownIcon className={cn("size-3 transition-transform", open && "rotate-180")} />
      </span>
    </Btn>
  )
}

/** A number box that commits on Enter / when it loses focus (one undo step) and steps with the arrow keys. */
function NumField({
  label,
  value,
  min,
  max,
  placeholder,
  suffix,
  onCommit,
}: {
  label: string
  value: number | null
  min: number
  max: number
  placeholder?: string
  suffix?: string
  /** `null` = the box was emptied. */
  onCommit: (n: number | null) => void
}) {
  const shown = value == null ? "" : String(Math.round(value * 100) / 100)
  const [text, setText] = useState(shown)
  const commit = () => {
    if (text.trim() === "") return text === shown ? undefined : onCommit(null)
    const n = Number(text)
    if (!Number.isFinite(n)) return setText(shown)
    if (String(n) !== shown) onCommit(Math.min(max, Math.max(min, n)))
  }
  return (
    <label className="flex items-center gap-1 text-[11px]">
      <span className="text-muted-foreground">{label}</span>
      <input
        type="number"
        dir="ltr"
        className={cn(inputClass, "w-[4.5rem]")}
        min={min}
        max={max}
        step="any"
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commit()
          }
        }}
      />
      {suffix ? <span className="text-muted-foreground">{suffix}</span> : null}
    </label>
  )
}

export function FreeItemToolbarBody({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const ctx = freeItemContext(editor.state)
  const [panel, setPanelState] = useState<FreePanel>(lastFreePanel)
  const setPanel = (p: FreePanel) => {
    lastFreePanel = p
    setPanelState(p)
  }
  const toggle = (p: Exclude<FreePanel, null>) => setPanel(panel === p ? null : p)
  // The bar grows and shrinks with its open section: measure again.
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
  // The box is stored in % of its host; the fields speak pixels (of the page, whatever the canvas zoom).
  const stage = editor.view.nodeDOM(ctx.pos) as HTMLElement | null
  const host = stage ? itemHost(stage) : null
  const hostW = host?.offsetWidth || 0
  const hostH = host?.offsetHeight || 0
  const toPx = (pct: number, of: number) => (of ? Math.round((pct / 100) * of) : pct)
  const toPct = (px: number, of: number) => (of ? (px / of) * 100 : px)
  const unit = hostW ? "px" : "%"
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
    <div className={barClass} dir={UI_DIR} data-rc-toolbar="free-item">
      {/* One short row; each section opens below it only when it is wanted. */}
      <div className={rowClass}>
        <SectionBtn icon={ArrowsPointingOutIcon} label={S.float.size} open={panel === "size"} onClick={() => toggle("size")} />
        <SectionBtn icon={Squares2X2Icon} label={S.float.arrange} open={panel === "arrange"} onClick={() => toggle("arrange")} />
        <SectionBtn
          icon={hidden.size ? EyeSlashIcon : EyeIcon}
          label={S.float.showOn}
          open={panel === "show"}
          onClick={() => toggle("show")}
        />
        <SectionBtn icon={EllipsisHorizontalIcon} label={S.float.more} open={panel === "more"} onClick={() => toggle("more")} />
        <Sep />
        <Btn label={a.lock ? S.free.unlock : S.free.lock} pressed={a.lock} onClick={() => set({ lock: !a.lock })}>
          <LockClosedIcon className="size-4" />
        </Btn>
        <Btn label={S.float.unfloat} onClick={() => unfloat(editor.view, ctx.pos)}>
          <ArrowUturnLeftIcon className="size-4" />
        </Btn>
        <Btn label={S.free.remove} onClick={remove}>
          <TrashIcon className="size-4" />
        </Btn>
      </div>

      {panel === "size" ? (
        <div className={cn(rowClass, "gap-x-3 gap-y-1 border-t pt-1.5")}>
          <NumField
            key={`w${box.w}`}
            label={S.float.width}
            suffix={unit}
            min={toPx(5, hostW)}
            max={toPx(100, hostW)}
            value={toPx(box.w, hostW)}
            onCommit={(n) => n != null && setBox({ w: toPct(n, hostW) })}
          />
          <NumField
            key={`h${box.h}`}
            label={S.float.height}
            suffix={hostH ? "px" : "%"}
            min={toPx(3, hostH)}
            max={toPx(400, hostH)}
            placeholder={S.float.auto}
            value={box.h > 0 ? toPx(box.h, hostH) : null}
            onCommit={(n) => setBox({ h: n == null ? 0 : toPct(n, hostH) })}
          />
          {box.h > 0 ? (
            <Btn wide label={S.float.autoHeight} onClick={() => setBox({ h: 0 })}>
              {S.float.autoHeight}
            </Btn>
          ) : null}
          <NumField
            key={`x${box.x}`}
            label={S.float.posX}
            suffix={unit}
            min={toPx(-50, hostW)}
            max={toPx(150, hostW)}
            value={toPx(box.x, hostW)}
            onCommit={(n) => n != null && setBox({ x: toPct(n, hostW) })}
          />
          <NumField
            key={`y${box.y}`}
            label={S.float.posY}
            suffix={hostH ? "px" : "%"}
            min={toPx(-50, hostH)}
            max={toPx(400, hostH)}
            value={toPx(box.y, hostH)}
            onCommit={(n) => n != null && setBox({ y: toPct(n, hostH) })}
          />
          <NumField key={`r${box.r}`} label={S.float.rotation} suffix="°" min={-180} max={180} value={box.r} onCommit={(n) => n != null && setBox({ r: n })} />
        </div>
      ) : null}

      {panel === "arrange" ? (
        <div className={cn(rowClass, "gap-1 border-t pt-1.5")}>
          <Group caption={S.float.layer}>
            <Btn label={S.free.bringFront} onClick={() => setBox({ z: 50 })}>
              <ArrowUpIcon className="size-4" />
            </Btn>
            <Btn label={S.free.layerUp} onClick={() => setBox({ z: Math.min(50, box.z + 1) })}>
              <ChevronUpIcon className="size-4" />
            </Btn>
            <Btn label={S.free.layerDown} onClick={() => setBox({ z: Math.max(0, box.z - 1) })}>
              <ChevronDownIcon className="size-4" />
            </Btn>
            <Btn label={S.free.sendBack} onClick={() => setBox({ z: 0 })}>
              <ArrowDownIcon className="size-4" />
            </Btn>
          </Group>
          <Group caption={S.float.align}>
            {/* Horizontal trio then vertical trio (RTL-safe). */}
            <Btn label={S.free.alignStart} onClick={() => align("start")}>
              <ChevronLeftIcon className="size-4 rtl:-scale-x-100" />
            </Btn>
            <Btn label={S.free.alignCenter} onClick={() => align("center")}>
              <ArrowsPointingOutIcon className="size-4" />
            </Btn>
            <Btn label={S.free.alignEnd} onClick={() => align("end")}>
              <ChevronRightIcon className="size-4 rtl:-scale-x-100" />
            </Btn>
            <Sep />
            <Btn label={S.free.alignTop} onClick={() => align("top")}>
              <ArrowUpIcon className="size-4" />
            </Btn>
            <Btn label={S.free.alignMiddle} onClick={() => align("middle")}>
              <ChevronUpIcon className="size-4 rotate-90" />
            </Btn>
            <Btn label={S.free.alignBottom} onClick={() => align("bottom")}>
              <ArrowDownIcon className="size-4" />
            </Btn>
          </Group>
          {dev !== "d" && freeItemHasOwnBox(a, dev) && (
            <Btn wide label={S.free.resetDevice} onClick={() => resetFreeItemDevice(editor.view, ctx.pos, ctx.node, dev)}>
              <span className="flex items-center gap-1">
                <ArrowPathIcon className="size-4" />
                {S.free.resetDevice}
              </span>
            </Btn>
          )}
        </div>
      ) : null}

      {panel === "show" ? (
        <div className={cn(rowClass, "gap-1 border-t pt-1.5")}>
          <Group caption={S.float.hiddenOn}>
            {(["desktop", "tablet", "mobile"] as const).map((d) => (
              <Btn key={d} wide label={`${S.free.hide} ${S.designer[d]}`} pressed={hidden.has(d)} onClick={() => toggleHide(d)}>
                <span className="flex items-center gap-1">
                  {hidden.has(d) ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
                  {S.designer[d]}
                </span>
              </Btn>
            ))}
          </Group>
        </div>
      ) : null}

      {panel === "more" ? (
        <div className={cn(rowClass, "gap-x-2 gap-y-1 border-t pt-1.5")}>
          <input
            className={cn(inputClass, "w-32")}
            placeholder={S.free.namePlaceholder}
            aria-label={S.free.name}
            value={a.name}
            onChange={(e) => set({ name: e.target.value })}
          />
          <Sep />
          {/* Entrance animation (spec §12) — plays in preview / on the site. */}
          <select className={cn(inputClass, "w-32")} aria-label={S.anim.label} title={S.anim.label} value={a.anim} onChange={(e) => set({ anim: e.target.value })}>
            {ANIM_KINDS.map((k) => (
              <option key={k} value={k}>
                {ANIM_LABEL[k]}
              </option>
            ))}
          </select>
          {a.anim !== "none" ? (
            <>
              <input
                type="number"
                className={cn(inputClass, "w-16")}
                min="0.2"
                max="2"
                step="0.1"
                aria-label={S.anim.dur}
                title={S.anim.dur}
                value={a.animDur}
                onChange={(e) => set({ animDur: Number(e.target.value) || 0.6 })}
              />
              <input
                type="number"
                className={cn(inputClass, "w-16")}
                min="0"
                max="3"
                step="0.1"
                aria-label={S.anim.delay}
                title={S.anim.delay}
                value={a.animDelay}
                onChange={(e) => set({ animDelay: Number(e.target.value) || 0 })}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

// ============================================================
// About blocks — attr editors for the §11 block nodes
// ============================================================


const ABOUT_TOOLBAR_NODES = new Set([
  "aboutMap",
  "aboutIcon",
  "aboutShape",
  "aboutToc",
  "aboutStats",
  "aboutLogos",
  "aboutFaq",
  "aboutGallery",
  "logoItem",
  "galleryItem",
  "socialItem",
  // Extra blocks (§16.3–16.5)
  "readMore",
  "stepsBlock",
  "stepItem",
  "barItem",
  "flipGrid",
  "marquee",
  "bentoGrid",
  "bentoCell",
  "tabsBlock",
  "contactBlock",
  "qrBlock",
  "beforeAfter",
  "audioBlock",
  "pdfBlock",
  "footnote",
  "contactForm",
])

export function aboutBlockContext(state: EditorState): { pos: number; node: PMNode } | null {
  const sel = state.selection
  if (sel instanceof NodeSelection && ABOUT_TOOLBAR_NODES.has(sel.node.type.name)) {
    return { pos: sel.from, node: sel.node }
  }
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d)
    if (ABOUT_TOOLBAR_NODES.has(n.type.name)) return { pos: $from.before(d), node: n }
  }
  return null
}

export function AboutBlockToolbarBody({
  editor,
  onPickMedia,
  onUploadFile,
}: {
  editor: Editor
  onPickMedia?: (cb: (url: string) => void) => void
  onUploadFile?: (file: File) => Promise<string>
}) {
  useEditorTick(editor)
  const ctx = aboutBlockContext(editor.state)
  if (!ctx) return null
  const { pos, node } = ctx
  const name = node.type.name
  const set = (attrs: Record<string, unknown>) =>
    editor.view.dispatch(
      editor.view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }),
    )
  const remove = () =>
    confirmDelete(editor.view, S.blocks.remove, () => {
      editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize))
      editor.view.focus()
    })

  let body: ReactNode = null
  switch (name) {
    case "aboutMap": {
      const a = normalizeAboutMap(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.mapUrl}>
            <AboutTxt value={a.src ?? ""} onChange={(v) => set({ src: v })} placeholder="https://www.google.com/maps/embed?…" />
          </AboutField>
          <AboutField label={S.blocks.mapTitle}>
            <AboutTxt value={a.title} onChange={(v) => set({ title: v })} />
          </AboutField>
        </>
      )
      break
    }
    case "aboutIcon": {
      const a = normalizeAboutIcon(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.iconName}>
            <AboutSel
              value={a.icon}
              onChange={(v) => set({ icon: v })}
              options={ICON_NAMES.map((i) => [i, i] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.size}>
            <AboutSel
              value={a.size}
              onChange={(v) => set({ size: v })}
              options={ICON_SIZES.map((s) => [s, s] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.color}>
            <input
              type="color"
              className="h-7 w-8 cursor-pointer rounded border"
              value={/^#[0-9a-f]{6}$/i.test(a.color) ? a.color : "#000000"}
              onChange={(e) => set({ color: e.target.value })}
            />
            <AboutTxt value={a.color} onChange={(v) => set({ color: v })} placeholder="#rrggbb" className="w-20" />
          </AboutField>
          <AboutField label={S.blocks.link}>
            <AboutTxt value={a.href ?? ""} onChange={(v) => set({ href: v || null })} placeholder={S.blocks.linkPlaceholder} />
          </AboutField>
        </>
      )
      break
    }
    case "aboutShape": {
      const a = normalizeAboutShape(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.shape}>
            <AboutSel
              value={a.shape}
              onChange={(v) => set({ shape: v })}
              options={SHAPE_KINDS.map((s) => [s, s] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.colorOn}>
            <input
              type="color"
              className="h-7 w-8 cursor-pointer rounded border"
              value={/^#[0-9a-f]{6}$/i.test(a.color) ? a.color : "#000000"}
              onChange={(e) => set({ color: e.target.value })}
            />
            <AboutTxt value={a.color} onChange={(v) => set({ color: v })} placeholder="#rrggbb" className="w-20" />
          </AboutField>
          <AboutField label={S.blocks.border}>
            <AboutTxt value={a.border} onChange={(v) => set({ border: v })} placeholder="#rrggbb" className="w-20" />
          </AboutField>
          <AboutField label={S.blocks.opacity}>
            <AboutTxt value={String(a.opacity)} onChange={(v) => set({ opacity: Number(v) || 0 })} className="w-14" />
          </AboutField>
        </>
      )
      break
    }
    case "aboutToc": {
      const a = normalizeAboutToc(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.from}>
            <AboutSel
              value={String(a.from)}
              onChange={(v) => set({ from: Number(v) })}
              options={[1, 2, 3, 4, 5, 6].map((n) => [String(n), `H${n}`] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.to}>
            <AboutSel
              value={String(a.to)}
              onChange={(v) => set({ to: Number(v) })}
              options={[1, 2, 3, 4, 5, 6].map((n) => [String(n), `H${n}`] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.title}>
            <AboutTxt value={a.title} onChange={(v) => set({ title: v })} />
          </AboutField>
          <AboutCheck checked={a.sticky} onChange={(v) => set({ sticky: v })} label={S.blocks.tocSticky} />
          <span className="w-full text-[10px] text-muted-foreground">{S.blocks.tocNote}</span>
        </>
      )
      break
    }
    case "aboutStats": {
      const a = normalizeAboutStats(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.cols}>
            <AboutSel
              value={String(a.cols)}
              onChange={(v) => set({ cols: Number(v) })}
              options={[
                ["0", S.blocks.auto],
                ...STAT_COLS.map((c) => [String(c), String(c)] as const),
              ]}
            />
          </AboutField>
          <AboutField label={S.blocks.digits}>
            <AboutSel
              value={a.digits}
              onChange={(v) => set({ digits: v })}
              options={STAT_DIGITS.map(
                (d) =>
                  [
                    d,
                    d === "auto"
                      ? S.blocks.digitsAuto
                      : d === "latin"
                        ? S.blocks.digitsLatin
                        : S.blocks.digitsArabic,
                  ] as const,
              )}
            />
          </AboutField>
        </>
      )
      break
    }
    case "aboutLogos": {
      const a = normalizeAboutLogos(node.attrs)
      body = (
        <>
          <AboutCheck checked={a.gray} onChange={(v) => set({ gray: v })} label={S.blocks.gray} />
          <AboutField label={S.blocks.mobile}>
            <AboutSel
              value={a.mobile}
              onChange={(v) => set({ mobile: v })}
              options={[
                ["scroll", S.blocks.scroll],
                ["grid", S.blocks.grid],
              ]}
            />
          </AboutField>
        </>
      )
      break
    }
    case "aboutGallery": {
      const a = normalizeAboutGallery(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.cols}>
            <AboutSel
              value={String(a.cols)}
              onChange={(v) => set({ cols: Number(v) })}
              options={GALLERY_COLS.map((c) => [String(c), String(c)] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.mobile}>
            <AboutSel
              value={a.mobile}
              onChange={(v) => set({ mobile: v })}
              options={[
                ["grid", S.blocks.grid],
                ["scroll", S.blocks.scroll],
              ]}
            />
          </AboutField>
          <AboutCheck checked={a.lightbox} onChange={(v) => set({ lightbox: v })} label={S.blocks.lightbox} />
        </>
      )
      break
    }
    case "aboutFaq": {
      body = (
        <AboutCheck
          checked={node.attrs.first === true}
          onChange={(v) => set({ first: v })}
          label={S.blocks.firstOpen}
        />
      )
      break
    }
    case "logoItem": {
      const a = normalizeLogoItem(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.src}>
            <AboutPick label={S.blocks.pick} onClick={() => onPickMedia?.((url) => set({ src: url }))} />
            <AboutTxt value={a.src ?? ""} onChange={(v) => set({ src: v || null })} placeholder="https://…" />
          </AboutField>
          <AboutField label={S.blocks.alt}>
            <AboutTxt value={a.alt} onChange={(v) => set({ alt: v })} />
          </AboutField>
          <AboutField label={S.blocks.href}>
            <AboutTxt value={a.href ?? ""} onChange={(v) => set({ href: v || null })} placeholder="https://…" />
          </AboutField>
          <AboutField label={S.blocks.label}>
            <AboutTxt value={a.label} onChange={(v) => set({ label: v })} />
          </AboutField>
          <AboutCheck checked={a.decorative} onChange={(v) => set({ decorative: v })} label={S.blocks.decorative} />
        </>
      )
      break
    }
    case "galleryItem": {
      const a = normalizeGalleryItem(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.src}>
            <AboutPick label={S.blocks.pick} onClick={() => onPickMedia?.((url) => set({ src: url }))} />
            <AboutTxt value={a.src ?? ""} onChange={(v) => set({ src: v || null })} placeholder="https://…" />
          </AboutField>
          <AboutField label={S.blocks.caption}>
            <AboutTxt value={a.caption} onChange={(v) => set({ caption: v })} />
          </AboutField>
          <AboutField label={S.blocks.href}>
            <AboutTxt value={a.href ?? ""} onChange={(v) => set({ href: v || null })} placeholder="https://…" />
          </AboutField>
          <AboutField label={S.blocks.alt}>
            <AboutTxt value={a.alt} onChange={(v) => set({ alt: v })} />
          </AboutField>
          <AboutCheck checked={a.decorative} onChange={(v) => set({ decorative: v })} label={S.blocks.decorative} />
        </>
      )
      break
    }
    case "readMore":
      body = <AboutCheck checked={node.attrs.open === true} onChange={(v) => set({ open: v })} label={X.open} />
      break
    case "stepsBlock":
      body = <AboutCheck checked={node.attrs.numbers !== false} onChange={(v) => set({ numbers: v })} label={X.numbers} />
      break
    case "stepItem": {
      const parentPos = editor.state.doc.resolve(pos).before()
      const parent = editor.state.doc.resolve(pos).parent
      body = (
        <>
          <AboutField label={X.icon}>
            <AboutSel
              value={String(node.attrs.icon ?? "")}
              onChange={(v) => set({ icon: v })}
              options={[["", X.noIcon] as const, ...ICON_NAMES.map((i) => [i, i] as const)]}
            />
          </AboutField>
          {parent.type.name === "stepsBlock" ? (
            <AboutCheck
              checked={parent.attrs.numbers !== false}
              onChange={(v) =>
                editor.view.dispatch(editor.view.state.tr.setNodeMarkup(parentPos, undefined, { ...parent.attrs, numbers: v }))
              }
              label={X.numbers}
            />
          ) : null}
        </>
      )
      break
    }
    case "barItem":
      body = (
        <AboutField label={X.value}>
          <AboutNum value={normalizeBarValue(node.attrs.value)} min={0} max={100} onChange={(v) => set({ value: v })} />
        </AboutField>
      )
      break
    case "flipGrid": {
      const a = normalizeFlips(node.attrs)
      body = (
        <AboutField label={X.cols}>
          <AboutSel value={String(a.cols)} onChange={(v) => set({ cols: Number(v) })} options={FLIP_COLS.map((c) => [String(c), String(c)] as const)} />
        </AboutField>
      )
      break
    }
    case "marquee": {
      const a = normalizeMarquee(node.attrs)
      const speedLabel = { slow: X.slow, normal: X.normal, fast: X.fast }
      body = (
        <>
          <AboutField label={X.speed}>
            <AboutSel value={a.speed} onChange={(v) => set({ speed: v })} options={MARQUEE_SPEEDS.map((v) => [v, speedLabel[v]] as const)} />
          </AboutField>
          <AboutCheck checked={a.pause} onChange={(v) => set({ pause: v })} label={X.pause} />
        </>
      )
      break
    }
    case "bentoGrid": {
      const a = normalizeBento(node.attrs)
      body = (
        <AboutField label={X.cols}>
          <AboutSel value={String(a.cols)} onChange={(v) => set({ cols: Number(v) })} options={BENTO_COLS.map((c) => [String(c), String(c)] as const)} />
        </AboutField>
      )
      break
    }
    case "bentoCell": {
      const a = normalizeBentoCell(node.attrs)
      const parentPos = editor.state.doc.resolve(pos).before()
      const parent = editor.state.doc.resolve(pos).parent
      const lookLabel = { card: X.card, plain: X.plain, brand: X.brand }
      body = (
        <>
          <AboutField label={X.cols}>
            <AboutSel value={String(a.c)} onChange={(v) => set({ c: Number(v) })} options={[1, 2, 3].map((c) => [String(c), String(c)] as const)} />
          </AboutField>
          <AboutField label={X.rows}>
            <AboutSel value={String(a.r)} onChange={(v) => set({ r: Number(v) })} options={[1, 2].map((c) => [String(c), String(c)] as const)} />
          </AboutField>
          <AboutField label={X.look}>
            <AboutSel value={a.look} onChange={(v) => set({ look: v })} options={BENTO_LOOKS.map((v) => [v, lookLabel[v]] as const)} />
          </AboutField>
          {parent.type.name === "bentoGrid" ? (
            <AboutField label={`${X.parent} ${X.cols}`}>
              <AboutSel
                value={String(normalizeBento(parent.attrs).cols)}
                onChange={(v) =>
                  editor.view.dispatch(editor.view.state.tr.setNodeMarkup(parentPos, undefined, { ...parent.attrs, cols: Number(v) }))
                }
                options={BENTO_COLS.map((c) => [String(c), String(c)] as const)}
              />
            </AboutField>
          ) : null}
        </>
      )
      break
    }
    case "contactBlock": {
      const C = NS.richPage.blocks.contact
      const raw = node.attrs as Record<string, unknown>
      const hours = (raw.hours ?? {}) as Record<string, string>
      const text = (k: string) => String(raw[k] ?? "")
      body = (
        <div className="flex w-full min-w-[min(88vw,40rem)] flex-col gap-1">
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            <AboutField label={C.address}>
              <AboutTxt value={text("address")} onChange={(v) => set({ address: v })} />
            </AboutField>
            <AboutField label={C.phone}>
              <AboutTxt value={text("phone")} onChange={(v) => set({ phone: v })} placeholder="+964 750 000 0000" />
            </AboutField>
            <AboutField label={C.email}>
              <AboutTxt value={text("email")} onChange={(v) => set({ email: v })} placeholder="name@example.org" />
            </AboutField>
            <AboutField label={C.wa}>
              <AboutTxt value={text("wa")} onChange={(v) => set({ wa: v })} placeholder="9647500000000" />
            </AboutField>
            <AboutField label={C.waText}>
              <AboutTxt value={text("waText")} onChange={(v) => set({ waText: v })} />
            </AboutField>
          </div>
          <p className="text-muted-foreground text-[11px]">
            {C.hours} — {C.hoursHint}
          </p>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
            {DAYS.map((d) => (
              <label key={d} className="flex items-center gap-1 text-[11px]">
                <span className="text-muted-foreground w-16 shrink-0 truncate">{C.days[d]}</span>
                <AboutTxt
                  value={hours[d] ?? ""}
                  onChange={(v) => set({ hours: { ...hours, [d]: v } })}
                  placeholder="09:00-17:00"
                  className={cn("w-24", (hours[d] ?? "") !== "" && normalizeHours(hours[d]) === "" && "border-destructive")}
                />
              </label>
            ))}
          </div>
        </div>
      )
      break
    }
    case "beforeAfter": {
      const B = NS.richPage.blocks.beforeAfter
      const raw = node.attrs as Record<string, unknown>
      const text = (k: string) => String(raw[k] ?? "")
      body = (
        <div className="grid w-full min-w-[min(88vw,38rem)] grid-cols-1 gap-1 sm:grid-cols-2">
          <AboutField label={B.before}>
            <AboutPick label={B.pick} onClick={() => onPickMedia?.((url) => set({ before: url }))} />
            <AboutTxt value={text("before")} onChange={(v) => set({ before: v })} placeholder="https://…" />
          </AboutField>
          <AboutField label={B.after}>
            <AboutPick label={B.pick} onClick={() => onPickMedia?.((url) => set({ after: url }))} />
            <AboutTxt value={text("after")} onChange={(v) => set({ after: v })} placeholder="https://…" />
          </AboutField>
          <AboutField label={B.altBefore}>
            <AboutTxt value={text("altBefore")} onChange={(v) => set({ altBefore: v })} />
          </AboutField>
          <AboutField label={B.altAfter}>
            <AboutTxt value={text("altAfter")} onChange={(v) => set({ altAfter: v })} />
          </AboutField>
          <AboutField label={B.pos}>
            <input
              type="range"
              min={10}
              max={90}
              value={Number(raw.pos ?? 50)}
              onChange={(e) => set({ pos: Number(e.target.value) })}
              className="w-40 accent-current"
              aria-label={B.pos}
            />
          </AboutField>
        </div>
      )
      break
    }
    case "audioBlock":
    case "pdfBlock": {
      const M = NS.richPage.blocks.media
      const raw = node.attrs as Record<string, unknown>
      const isPdf = name === "pdfBlock"
      body = (
        <>
          <AboutField label={M.src}>
            <MediaUpload
              accept={isPdf ? "application/pdf" : "audio/*"}
              label={M.upload}
              busyLabel={M.uploading}
              failedLabel={M.uploadFailed}
              upload={onUploadFile}
              onDone={(url) => set({ src: url })}
            />
            <AboutTxt value={String(raw.src ?? "")} onChange={(v) => set({ src: v })} placeholder="https://…" className="w-56" />
          </AboutField>
          <AboutField label={M.title}>
            <AboutTxt value={String(raw.title ?? "")} onChange={(v) => set({ title: v })} className="w-44" />
          </AboutField>
          {isPdf ? (
            <AboutField label={M.height}>
              <AboutNum value={Number(raw.vh ?? 70)} min={30} max={100} onChange={(v) => set({ vh: v })} />
            </AboutField>
          ) : null}
        </>
      )
      break
    }
    case "contactForm": {
      const C = NS.richPage.blocks.cform
      body = (
        <>
          <AboutField label={C.title}>
            <AboutTxt value={String(node.attrs.title ?? "")} onChange={(v) => set({ title: v })} className="w-60" />
          </AboutField>
          <span className="text-muted-foreground w-full text-[10px]">{C.hint}</span>
        </>
      )
      break
    }
    case "footnote": {
      const F = NS.richPage.blocks.footnote
      body = (
        <>
          <AboutField label={F.text}>
            <AboutTxt value={String(node.attrs.text ?? "")} onChange={(v) => set({ text: v })} placeholder={F.textPh} className="w-72" />
          </AboutField>
          <span className="text-muted-foreground w-full text-[10px]">{F.hint}</span>
        </>
      )
      break
    }
    case "qrBlock": {
      const Q = NS.richPage.blocks.qr
      const a = normalizeQr(node.attrs)
      const raw = node.attrs as Record<string, unknown>
      const kindLabel = { page: Q.page, whatsapp: Q.whatsapp, url: Q.url }
      const sizeLabel = { s: Q.s, m: Q.m, l: Q.l }
      body = (
        <>
          <AboutField label={Q.kind}>
            <AboutSel value={a.kind} onChange={(v) => set({ kind: v })} options={QR_KINDS.map((k) => [k, kindLabel[k]] as const)} />
          </AboutField>
          {a.kind !== "page" ? (
            <AboutField label={Q.value}>
              <AboutTxt value={String(raw.value ?? "")} onChange={(v) => set({ value: v })} placeholder={Q.valuePh} className="w-56" />
            </AboutField>
          ) : null}
          <AboutField label={Q.size}>
            <AboutSel value={a.size} onChange={(v) => set({ size: v })} options={QR_SIZES.map((k) => [k, sizeLabel[k]] as const)} />
          </AboutField>
          <AboutField label={Q.label}>
            <AboutTxt value={String(raw.label ?? "")} onChange={(v) => set({ label: v })} className="w-40" />
          </AboutField>
        </>
      )
      break
    }
    case "tabsBlock": {
      const a = normalizeTabs(node.attrs)
      const lookLabel = { line: X.line, pills: X.pills }
      body = (
        <AboutField label={X.look}>
          <AboutSel value={a.look} onChange={(v) => set({ look: v })} options={TAB_LOOKS.map((v) => [v, lookLabel[v]] as const)} />
        </AboutField>
      )
      break
    }
    case "socialItem": {
      const a = normalizeSocialItem(node.attrs)
      body = (
        <>
          <AboutField label={S.blocks.net}>
            <AboutSel
              value={a.net}
              onChange={(v) => set({ net: v })}
              options={SOCIAL_NETS.map((n) => [n, n] as const)}
            />
          </AboutField>
          <AboutField label={S.blocks.href}>
            <AboutTxt value={a.href ?? ""} onChange={(v) => set({ href: v || null })} placeholder="https://…" />
          </AboutField>
        </>
      )
      break
    }
  }

  return (
    <div className={cn(barClass, "max-w-[min(94vw,52rem)]")} dir={UI_DIR} data-rc-toolbar="about-block">
      <div className={rowClass}>{body}</div>
      <div className={rowClass}>
        <Btn label={S.blocks.remove} onClick={remove}>
          <TrashIcon className="size-4" />
        </Btn>
      </div>
    </div>
  )
}

// ---- About-block toolbar primitives (module level: React Compiler rule) ----

function AboutField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
      <span className="w-14 shrink-0">{label}</span>
      {children}
    </label>
  )
}

function AboutTxt({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <input
      className={cn(inputClass, "h-7 flex-1", className)}
      dir="ltr"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function AboutSel({
  value,
  onChange,
  options,
}: {
  value: string
  onChange: (v: string) => void
  options: readonly (readonly [string, string])[]
}) {
  return (
    <select
      className={cn(inputClass, "h-7")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  )
}

function AboutCheck({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <label className="flex items-center gap-1 text-[11px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

/** Upload button for the audio / PDF blocks: the file goes through the shared upload service. */
function MediaUpload({
  accept,
  label,
  busyLabel,
  failedLabel,
  upload,
  onDone,
}: {
  accept: string
  label: string
  busyLabel: string
  failedLabel: string
  upload?: (file: File) => Promise<string>
  onDone: (url: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (!file || !upload) return
          setBusy(true)
          setFailed(false)
          upload(file)
            .then(onDone)
            .catch(() => setFailed(true))
            .finally(() => setBusy(false))
        }}
      />
      <Btn wide label={label} disabled={busy || !upload} onClick={() => input.current?.click()}>
        {busy ? busyLabel : label}
      </Btn>
      {failed ? <span className="text-destructive text-[11px]">{failedLabel}</span> : null}
    </>
  )
}

function AboutNum({
  value,
  min,
  max,
  onChange,
}: {
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}) {
  return (
    <input
      type="number"
      dir="ltr"
      min={min}
      max={max}
      className={cn(inputClass, "h-7 w-16")}
      value={value}
      onChange={(e) => onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value) || 0))))}
    />
  )
}

function AboutPick({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Btn label={label} onClick={onClick}>
      <PhotoIcon className="size-4" />
    </Btn>
  )
}

// ============================================================
// Video tools — size, side, source, link form, autoplay, poster
// ============================================================

const V = NS.richPage.video
const VIDEO_ALIGN_LABEL: Record<(typeof IMAGE_ALIGNS)[number], string> = {
  left: V.alignLeft,
  center: V.alignCenter,
  right: V.alignRight,
}

export function VideoToolbarBody({
  editor,
  onChange,
  onPickMedia,
}: {
  editor: Editor
  /** Open the video dialog on this player (change its address). */
  onChange: () => void
  onPickMedia?: (cb: (url: string) => void) => void
}) {
  useEditorTick(editor)
  const sel = selectedVideo(editor.state)
  if (!sel) return null
  const a = normalizeVideoEmbed(sel.node.attrs)
  const url = videoPageUrl(a)
  const inItem = !!freeItemContext(editor.state)
  const update = (attrs: Record<string, unknown>) => {
    const tr = editor.state.tr.setNodeMarkup(sel.pos, undefined, { ...sel.node.attrs, ...attrs })
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, sel.pos)))
  }
  const kind = a.file ? V.kindFile : a.provider === "vimeo" ? V.kindVimeo : V.kindYoutube

  return (
    <div className={barClass} dir={UI_DIR} data-rc-toolbar="video">
      <div className={rowClass} role="toolbar" aria-label={V.size}>
        <span className="text-muted-foreground px-1 text-[11px]">{V.size}</span>
        {[25, 50, 75, 100].map((w) => (
          <Btn key={w} wide label={`${w}%`} pressed={a.width === w} onClick={() => update({ width: w })}>
            {w}%
          </Btn>
        ))}
        <input
          type="range"
          min={RANGES.width.min}
          max={100}
          step={1}
          value={Math.round(a.width)}
          onChange={(e) => update({ width: Number(e.target.value) })}
          className="w-24 accent-current"
          aria-label={V.size}
          title={V.sizeHint}
        />
        <span className="w-9 text-[11px] tabular-nums" dir="ltr">
          {Math.round(a.width)}%
        </span>
        {a.width < 100 ? (
          <>
            <Sep />
            <span className="text-muted-foreground px-1 text-[11px]">{V.align}</span>
            {IMAGE_ALIGNS.map((al) => (
              <Btn key={al} wide label={VIDEO_ALIGN_LABEL[al]} pressed={a.align === al} onClick={() => update({ align: al })}>
                {VIDEO_ALIGN_LABEL[al]}
              </Btn>
            ))}
          </>
        ) : null}
        <Sep />
        <span className="text-muted-foreground px-1 text-[11px]">{kind}</span>
        <Btn wide label={V.change} onClick={onChange}>
          <PencilSquareIcon className="size-4" />
          <span className="ms-1">{V.change}</span>
        </Btn>
        {url ? (
          <Btn label={V.open} onClick={() => window.open(url, "_blank", "noopener")}>
            <ArrowTopRightOnSquareIcon className="size-4" />
          </Btn>
        ) : null}
        {url ? (
          <Btn wide label={V.showLink} onClick={() => showPlayerAsLink(editor.view, sel.pos)}>
            <LinkIcon className="size-4" />
            <span className="ms-1">{V.showLink}</span>
          </Btn>
        ) : null}
        {!inItem ? (
          <Btn label={S.float.float} onClick={() => floatBlock(editor.view, sel.pos)}>
            <ArrowsPointingOutIcon className="size-4" />
          </Btn>
        ) : null}
        <Btn
          label={V.remove}
          onClick={() => confirmDelete(editor.view, S.deletes.video, () => editor.chain().focus().deleteSelection().run())}
        >
          <TrashIcon className="size-4" />
        </Btn>
      </div>
      <div className={rowClass}>
        <label className="flex items-center gap-1.5 px-1 text-[11px]">
          <input type="checkbox" checked={a.autoplay} onChange={(e) => update({ autoplay: e.target.checked })} />
          {V.autoplay}
        </label>
        <label className="flex items-center gap-1 px-1 text-[11px]">
          <span className="text-muted-foreground">{V.titleLabel}</span>
          <input
            key={`${sel.pos}:${a.title}`}
            defaultValue={a.title}
            maxLength={300}
            className={cn(inputClass, "w-56")}
            onBlur={(e) => {
              if (e.target.value !== a.title) update({ title: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                ;(e.target as HTMLInputElement).blur()
              }
            }}
          />
        </label>
        {a.file && onPickMedia ? (
          <>
            <Btn wide label={V.posterPick} pressed={!!a.poster} onClick={() => onPickMedia((u) => update({ poster: u }))}>
              <PhotoIcon className="size-4" />
              <span className="ms-1">{V.poster}</span>
            </Btn>
            {a.poster ? (
              <Btn label={V.posterClear} onClick={() => update({ poster: null })}>
                <XMarkIcon className="size-4" />
              </Btn>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  )
}
