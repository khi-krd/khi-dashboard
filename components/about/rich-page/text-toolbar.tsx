"use client"

import { useContext, useState } from "react"
import type { Editor } from "@tiptap/react"
import { BubbleMenu } from "@tiptap/react/menus"
import { AllSelection, PluginKey, TextSelection } from "@tiptap/pm/state"
import {
  Bars3BottomLeftIcon,
  Bars3BottomRightIcon,
  Bars3Icon,
  Bars4Icon,
  ChevronDownIcon,
  LinkIcon,
  ListBulletIcon,
  NumberedListIcon,
  PaintBrushIcon,
  SwatchIcon,
} from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { appendToDesigner, Btn, inCanvas, useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import { armFormatPainter, formatPainterArmed } from "@/components/about/rich-page/text-extensions"
import { ColorField, Field, fieldInput, keepFocus, MiniDoc, NumberField, SavedColorsContext, Seg, Toggle } from "@/components/about/rich-page/text-ui"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  blockFormatId,
  blockSettingsAt,
  calloutAt,
  clearFormatting,
  countH1,
  currentBlockFormat,
  type Ctx,
  insertDefinitionList,
  insertDivider,
  insertNbsp,
  listAttrsAt,
  listDepth,
  markAttrsAt,
  patchBlockSettings,
  patchCallout,
  patchInlineStyle,
  patchListAttrs,
  setAbbr,
  setAlign,
  setBlockFormat,
  setCheckMark,
  setCustomStyle,
  setHeadingLook,
  setHighlight,
  setListStart,
  setTextColor,
  setTextDir,
  setTooltip,
  setUnderline,
  stepIndent,
  textblocksInSelection,
  toggleSimpleMark,
  type BlockFormat,
} from "@/lib/rich-page-text-commands"
import {
  BULLET_STYLES,
  type BulletStyle,
  CALLOUT_TONES,
  normalizeCalloutAttrs,
  DIVIDER_VARIANTS,
  FONT_SIZE_PRESETS,
  FONTS,
  type FontId,
  FONT_IDS,
  HEADING_LEVELS,
  type HeadingLevel,
  type InlineStyle,
  LINE_HEIGHTS,
  LIST_SPACINGS,
  MARKER_SIZES,
  MAX_LIST_DEPTH,
  NUMBER_STYLES,
  NEWSPAPER_GAPS,
  BOX_PADS,
  type NumberStyle,
  QUOTE_VARIANTS,
  RANGES_TEXT,
  TEXT_CASES,
  TEXT_SHADOWS,
  type TextStyles,
  UNDERLINE_STYLES,
  type UnderlineStyle,
  CHECK_MARKS,
  type CheckMark,
  type CustomStyle as CustomStyleDef,
} from "@/lib/rich-page/formats"
import { ICON_NAMES, type IconName } from "@/lib/rich-page/icons"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const T = NS.richPage.text
type Lang = "ckb" | "ku"

/** A command context over the live editor (state is read fresh on every call). */
export const ctxOf = (editor: Editor): Ctx => ({
  get state() {
    return editor.state
  },
  dispatch: (tr) => editor.view.dispatch(tr),
})

const triggerClass =
  "hover:bg-accent hover:text-accent-foreground data-popup-open:bg-accent flex h-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs transition-colors disabled:opacity-40"

const selectClass = cn(fieldInput, "w-full")

// ============================================================
// Format dropdown (§4.1) — every option in its real design
// ============================================================

type FormatEntry = { id: string; fmt: BlockFormat; label: string; preview: React.ReactNode }

const SAMPLE = T.format.sample

const CALLOUT_LABEL: Record<(typeof CALLOUT_TONES)[number], string> = {
  info: T.format.calloutInfo,
  success: T.format.calloutSuccess,
  warning: T.format.calloutWarning,
  note: T.format.calloutNote,
  custom: T.format.calloutCustom,
}
const QUOTE_LABEL: Record<(typeof QUOTE_VARIANTS)[number], string> = {
  line: T.format.quoteLine,
  mark: T.format.quoteMark,
  box: T.format.quoteBox,
  center: T.format.quoteCenter,
  pull: T.format.pull,
}
const CALLOUT_ICON: Record<(typeof CALLOUT_TONES)[number], IconName> = {
  info: "info",
  success: "success",
  warning: "warning",
  note: "note",
  custom: "star",
}

const FORMAT_GROUPS: { title: string; entries: FormatEntry[] }[] = [
  {
    title: T.format.groupText,
    entries: [
      { id: "p", fmt: { kind: "paragraph", variant: null }, label: T.format.p, preview: <p>{SAMPLE}</p> },
      { id: "lead", fmt: { kind: "paragraph", variant: "lead" }, label: T.format.lead, preview: <p className="rc-lead">{SAMPLE}</p> },
      { id: "small", fmt: { kind: "paragraph", variant: "small" }, label: T.format.small, preview: <p className="rc-small">{SAMPLE}</p> },
      { id: "caption", fmt: { kind: "paragraph", variant: "caption" }, label: T.format.caption, preview: <p className="rc-caption">{SAMPLE}</p> },
    ],
  },
  {
    title: T.format.groupHeadings,
    entries: HEADING_LEVELS.map((level) => {
      const H = `h${level}` as "h1"
      return {
        id: `h${level}`,
        fmt: { kind: "heading", level } as BlockFormat,
        label: T.format.h(level),
        preview: <H>{SAMPLE}</H>,
      }
    }),
  },
  {
    title: T.format.groupQuotes,
    entries: QUOTE_VARIANTS.map((variant) => ({
      id: `quote-${variant}`,
      fmt: { kind: "quote", variant } as BlockFormat,
      label: QUOTE_LABEL[variant],
      preview: (
        <blockquote data-variant={variant === "line" ? undefined : variant}>
          <p>{SAMPLE}</p>
        </blockquote>
      ),
    })),
  },
  {
    title: T.format.groupCallouts,
    entries: CALLOUT_TONES.map((tone) => ({
      id: `callout-${tone}`,
      fmt: { kind: "callout", tone } as BlockFormat,
      label: CALLOUT_LABEL[tone],
      preview: (
        <div className="rc-callout" data-tone={tone} data-icon={CALLOUT_ICON[tone]}>
          <div className="rc-callout-body">
            <p>{SAMPLE}</p>
          </div>
        </div>
      ),
    })),
  },
  {
    title: T.format.groupCode,
    entries: [
      { id: "code-code", fmt: { kind: "code", variant: "code" }, label: T.format.code, preview: <pre><code>const khi = 1</code></pre> },
      { id: "code-plain", fmt: { kind: "code", variant: "plain" }, label: T.format.pre, preview: <pre data-variant="plain">{"line  one\nline  two"}</pre> },
    ],
  },
]

const DIVIDER_LABEL: Record<string, string> = T.format.divider

export function FormatMenu({ editor, lang, inCards }: { editor: Editor; lang: Lang; inCards: boolean }) {
  useEditorTick(editor)
  const [open, setOpen] = useState(false)
  const current = currentBlockFormat(editor.state)
  const currentId = current ? blockFormatId(current) : null
  const label =
    FORMAT_GROUPS.flatMap((g) => g.entries).find((e) => e.id === currentId)?.label ?? T.format.p
  const heading = textblocksInSelection(editor.state).find((b) => b.node.type.name === "heading")?.node
  const callout = calloutAt(editor.state)
  const calloutAttrs = callout ? normalizeCalloutAttrs(callout.node.attrs) : null

  const apply = (e: FormatEntry) => {
    setBlockFormat(ctxOf(editor), e.fmt)
    editor.view.focus()
    if (e.fmt.kind === "heading" && e.fmt.level === 1) toast.warning(T.format.h1Warning)
    setOpen(false)
  }
  const divider = (variant: string) => {
    insertDivider(ctxOf(editor), variant)
    editor.view.focus()
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={inCards}
        aria-label={T.format.label}
        title={T.format.label}
        onMouseDown={keepFocus}
        className={cn(triggerClass, "border-input border")}
      >
        <span className="max-w-32 truncate">{label}</span>
        <ChevronDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(34rem,80vh)] w-[22rem] gap-1 overflow-auto p-1.5" dir={UI_DIR}>
        {heading ? (
          <div className="border-b p-1.5 pb-2">
            <Field label={T.format.styleAs} hint={T.format.styleAsHint}>
              <Seg<number>
                label={T.format.styleAs}
                value={(heading.attrs.look as number | null) ?? null}
                options={[
                  { id: null, label: T.format.styleAsSame },
                  ...HEADING_LEVELS.filter((l) => l !== heading.attrs.level).map((l) => ({ id: l as number, label: `H${l}` })),
                ]}
                onChange={(v) => {
                  setHeadingLook(ctxOf(editor), (v as HeadingLevel | null) ?? null)
                  editor.view.focus()
                }}
              />
            </Field>
          </div>
        ) : null}
        {calloutAttrs ? (
          <div className="space-y-2 border-b p-1.5 pb-2">
            <Field label={T.format.calloutIcon}>
              <select
                aria-label={T.format.calloutIcon}
                className={selectClass}
                value={calloutAttrs.icon}
                onChange={(e) => patchCallout(ctxOf(editor), { icon: e.target.value as IconName | "none" })}
              >
                <option value="none">{T.format.calloutNoIcon}</option>
                {ICON_NAMES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            {calloutAttrs.tone === "custom" ? (
              <>
                <ColorField label={T.format.calloutBg} value={calloutAttrs.bg} onChange={(c) => patchCallout(ctxOf(editor), { bg: c })} />
                <ColorField label={T.format.calloutBorder} value={calloutAttrs.border} onChange={(c) => patchCallout(ctxOf(editor), { border: c })} />
              </>
            ) : (
              <p className="text-muted-foreground text-[10px]">{T.format.calloutCustomHint}</p>
            )}
          </div>
        ) : null}
        {FORMAT_GROUPS.map((group) => (
          <div key={group.title} role="group" aria-label={group.title}>
            <p className="text-muted-foreground px-2 pt-1.5 pb-0.5 text-[10px] font-semibold">{group.title}</p>
            {group.entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => apply(entry)}
                aria-current={entry.id === currentId}
                className={cn(
                  "hover:bg-accent flex w-full flex-col gap-0.5 rounded-md px-2 py-1 text-start",
                  entry.id === currentId && "bg-accent ring-ring/40 ring-1",
                )}
              >
                <span className="text-muted-foreground text-[10px]">{entry.label}</span>
                <span className="block max-h-[4.2rem] overflow-hidden">
                  <MiniDoc lang={lang} className="rc-fmt-flat">
                    {entry.preview}
                  </MiniDoc>
                </span>
              </button>
            ))}
          </div>
        ))}
        <div role="group" aria-label={T.format.groupDividers}>
          <p className="text-muted-foreground px-2 pt-1.5 pb-0.5 text-[10px] font-semibold">{T.format.groupDividers}</p>
          {DIVIDER_VARIANTS.map((variant) => (
            <button
              key={variant}
              type="button"
              onMouseDown={keepFocus}
              onClick={() => divider(variant)}
              className="hover:bg-accent flex w-full flex-col gap-0.5 rounded-md px-2 py-1 text-start"
            >
              <span className="text-muted-foreground text-[10px]">{DIVIDER_LABEL[variant] ?? variant}</span>
              <MiniDoc lang={lang} className="rc-fmt-flat">
                <hr data-variant={variant === "line" ? undefined : variant} data-icon={variant === "icon" ? "star" : undefined} />
              </MiniDoc>
            </button>
          ))}
        </div>
        {countH1(editor.state.doc) > 1 ? (
          <p role="alert" className="mx-1.5 mb-1 rounded-md bg-amber-50 p-2 text-[10px] leading-snug text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {T.format.h1Warning}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

// ============================================================
// Inline text menu (§4.2)
// ============================================================

type TextTab = "font" | "color" | "effects" | "more"

const SIZE_KEYS = Object.keys(FONT_SIZE_PRESETS) as (keyof typeof FONT_SIZE_PRESETS)[]

export function TextMenu({
  editor,
  lang,
  styles,
  onSaveAsStyle,
}: {
  editor: Editor
  lang: Lang
  styles: TextStyles
  /** Turns the selection's look into a named style and applies it. */
  onSaveAsStyle: () => void
}) {
  useEditorTick(editor)
  const [tab, setTab] = useState<TextTab>("font")
  const [tip, setTip] = useState("")
  const [abbr, setAbbrText] = useState("")
  const [keepLinks, setKeepLinks] = useState(true)
  const ctx = ctxOf(editor)
  const savedColors = useContext(SavedColorsContext)
  const done = () => {
    // Number / text inputs keep their own focus; buttons hand it back.
    if (!(document.activeElement instanceof HTMLInputElement) && !(document.activeElement instanceof HTMLSelectElement)) {
      editor.view.focus()
    }
  }

  const ts = markAttrsAt(editor.state, "textStyle")
  const inline = ((ts?.inline as Partial<InlineStyle> | null) ?? {}) as Partial<InlineStyle>
  const color = (ts?.color as string | null) ?? null
  const hl = markAttrsAt(editor.state, "highlight")
  const ul = markAttrsAt(editor.state, "underline")
  const line = (ul?.line as { style?: UnderlineStyle | null; color?: string | null; thickness?: number | null } | null) ?? {}
  const dir = markAttrsAt(editor.state, "textDir")?.dir as "ltr" | "rtl" | undefined
  const customId = markAttrsAt(editor.state, "customStyle")?.id as string | undefined
  const tooltip = markAttrsAt(editor.state, "tooltip")?.text as string | undefined
  const abbrTitle = markAttrsAt(editor.state, "abbr")?.title as string | undefined
  const fontId: FontId = inline.font ?? "body"
  const weights = FONTS[fontId].weights

  const patch = (p: Partial<InlineStyle>) => {
    patchInlineStyle(ctx, p)
    done()
  }
  const mark = (name: string) => {
    toggleSimpleMark(ctx, name)
    editor.view.focus()
  }

  const active = (name: string) => editor.isActive(name)
  const tabs: { id: TextTab; label: string }[] = [
    { id: "font", label: T.inline.tabFont },
    { id: "color", label: T.inline.tabColor },
    { id: "effects", label: T.inline.tabEffects },
    { id: "more", label: T.inline.tabMore },
  ]

  return (
    <Popover>
      <PopoverTrigger aria-label={T.inline.open} title={T.inline.open} onMouseDown={keepFocus} className={cn(triggerClass, "w-9")}>
        <span className="text-sm font-semibold" aria-hidden>
          A<span className="text-[9px]">a</span>
        </span>
        <ChevronDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(34rem,80vh)] w-[21rem] gap-2.5 overflow-auto p-3" dir={UI_DIR}>
        <Seg<TextTab> label={T.inline.open} value={tab} options={tabs} onChange={(v) => v && setTab(v)} className="w-full [&>button]:flex-1" />

        {tab === "font" ? (
          <>
            <Field label={T.inline.fontFamily}>
              <select
                aria-label={T.inline.fontFamily}
                className={selectClass}
                value={inline.font ?? ""}
                onChange={(e) => {
                  const font = (e.target.value || null) as FontId | null
                  // A weight the new font does not have would silently fall back.
                  const fw = font && inline.fw && !FONTS[font].weights.includes(inline.fw) ? null : (inline.fw ?? null)
                  patch({ font, fw })
                }}
              >
                <option value="">{T.inline.fontDefault}</option>
                {FONT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {T.inline.fonts[id]}
                    {lang === "ckb" && !FONTS[id].arabic ? ` ${T.inline.noArabic}` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={T.inline.weight}>
              <select
                aria-label={T.inline.weight}
                className={selectClass}
                value={inline.fw ?? ""}
                onChange={(e) => patch({ fw: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{T.inline.weightDefault}</option>
                {weights.map((w) => (
                  <option key={w} value={w}>
                    {T.inline.weights[w]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={T.inline.size}>
              <Seg<string>
                label={T.inline.size}
                value={SIZE_KEYS.find((k) => FONT_SIZE_PRESETS[k] === inline.fs) ?? null}
                options={[
                  { id: null, label: T.inline.sizeDefault },
                  ...SIZE_KEYS.map((k) => ({ id: k as string, label: T.inline.sizes[k] })),
                ]}
                onChange={(k) => patch({ fs: k ? FONT_SIZE_PRESETS[k as keyof typeof FONT_SIZE_PRESETS] : null })}
              />
              <div className="flex items-center gap-2">
                <NumberField
                  label={T.inline.sizeCustom}
                  value={inline.fs}
                  min={RANGES_TEXT.fontSize.min}
                  max={RANGES_TEXT.fontSize.max}
                  step={0.05}
                  onCommit={(v) => patch({ fs: v })}
                />
                <span className="text-muted-foreground text-[10px]">{T.inline.sizeCustom}</span>
              </div>
            </Field>
            <Field label={T.inline.letterSpacing}>
              <NumberField
                label={T.inline.letterSpacing}
                value={inline.ls}
                min={RANGES_TEXT.letterSpacing.min}
                max={RANGES_TEXT.letterSpacing.max}
                step={0.01}
                onCommit={(v) => patch({ ls: v })}
              />
            </Field>
            {lang === "ku" ? (
              <Field label={T.inline.textCase}>
                <Seg<string>
                  label={T.inline.textCase}
                  value={inline.case ?? null}
                  options={[{ id: null, label: T.inline.caseNone }, ...TEXT_CASES.map((c) => ({ id: c as string, label: T.inline.cases[c] }))]}
                  onChange={(c) => patch({ case: (c as InlineStyle["case"]) ?? null })}
                />
              </Field>
            ) : (
              <p className="text-muted-foreground text-[10px] leading-snug">{T.inline.caseLatinOnly}</p>
            )}
          </>
        ) : null}

        {tab === "color" ? (
          <>
            <ColorField
              label={T.inline.textColor}
              value={color}
              checkContrast
              onChange={(c) => {
                setTextColor(ctx, c)
                done()
              }}
            />
            <ColorField
              label={T.inline.highlight}
              value={(hl?.color as string | null) ?? null}
              onChange={(c) => {
                setHighlight(ctx, c ?? false)
                done()
              }}
            />
            <Field label={T.inline.gradient}>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-[11px]">
                  {T.inline.gradientFrom}
                  <input
                    type="color"
                    aria-label={T.inline.gradientFrom}
                    className="h-6 w-8 cursor-pointer"
                    value={/^#[0-9a-f]{6}$/i.test(inline.grad?.[0] ?? "") ? inline.grad![0] : "#19563a"}
                    onChange={(e) => patch({ grad: [e.target.value, inline.grad?.[1] ?? "#b45309"] })}
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px]">
                  {T.inline.gradientTo}
                  <input
                    type="color"
                    aria-label={T.inline.gradientTo}
                    className="h-6 w-8 cursor-pointer"
                    value={/^#[0-9a-f]{6}$/i.test(inline.grad?.[1] ?? "") ? inline.grad![1] : "#b45309"}
                    onChange={(e) => patch({ grad: [inline.grad?.[0] ?? "#19563a", e.target.value] })}
                  />
                </label>
                {inline.grad ? (
                  <button type="button" className="text-destructive text-[11px] underline" onMouseDown={keepFocus} onClick={() => patch({ grad: null })}>
                    {T.inline.gradientRemove}
                  </button>
                ) : null}
                {inline.grad && savedColors && !savedColors.saved?.gradients.includes(inline.grad.join(" ")) ? (
                  <button type="button" className="text-primary text-[11px] underline" onMouseDown={keepFocus} onClick={() => savedColors.saveGradient(inline.grad!.join(" "))}>
                    {NS.richPage.pageSettings.saveGradient}
                  </button>
                ) : null}
              </div>
              {savedColors?.saved?.gradients.length ? (
                <div className="flex flex-wrap gap-1 pt-1" role="group" aria-label={NS.richPage.pageSettings.savedGradients}>
                  {savedColors.saved.gradients.map((g) => {
                    const [a, b] = g.split(" ")
                    return (
                      <button
                        key={g}
                        type="button"
                        title={`${NS.richPage.pageSettings.savedGradients}: ${g}`}
                        aria-label={`${NS.richPage.pageSettings.savedGradients}: ${g}`}
                        onMouseDown={keepFocus}
                        onClick={() => patch({ grad: [a, b] })}
                        className="h-5 w-9 rounded-sm border"
                        style={{ background: `linear-gradient(90deg, ${a}, ${b})` }}
                      />
                    )
                  })}
                </div>
              ) : null}
            </Field>
          </>
        ) : null}

        {tab === "effects" ? (
          <>
            <div className="flex flex-wrap gap-1" role="group" aria-label={T.inline.tabEffects}>
              {(
                [
                  ["strike", T.inline.strike, <s key="s">S</s>],
                  ["superscript", T.inline.sup, <span key="p">x²</span>],
                  ["subscript", T.inline.sub, <span key="b">x₂</span>],
                  ["code", T.inline.code, <code key="c">{"</>"}</code>],
                  ["kbd", T.inline.kbd, <kbd key="k" className="rounded border px-1 text-[10px]">⌘</kbd>],
                ] as const
              ).map(([name, title, glyph]) => (
                <Btn key={name} label={title} pressed={active(name)} wide onClick={() => mark(name)}>
                  {glyph}
                </Btn>
              ))}
              <Btn
                label={T.inline.mark}
                pressed={active("highlight")}
                wide
                onClick={() => {
                  setHighlight(ctx, active("highlight") ? false : (hl?.color as string | null) ?? null)
                  editor.view.focus()
                }}
              >
                <mark className="px-1">M</mark>
              </Btn>
            </div>
            <Field label={T.inline.shadow}>
              <Seg<string>
                label={T.inline.shadow}
                value={inline.shadow ?? null}
                options={[{ id: null, label: T.inline.shadowNone }, ...TEXT_SHADOWS.map((s) => ({ id: s as string, label: T.inline.shadows[s] }))]}
                onChange={(s) => patch({ shadow: (s as InlineStyle["shadow"]) ?? null })}
              />
            </Field>
            <Field label={T.inline.underline}>
              <Seg<string>
                label={T.inline.underlineStyle}
                value={ul ? (line.style ?? "solid") : null}
                options={[
                  { id: null, label: T.inline.remove },
                  ...UNDERLINE_STYLES.map((s) => ({ id: s as string, label: T.inline.underlineStyles[s] })),
                ]}
                onChange={(s) => {
                  setUnderline(ctx, s ? { style: s as UnderlineStyle } : null)
                  done()
                }}
              />
              {ul ? (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <ColorField
                    label={T.inline.underlineColor}
                    value={line.color ?? null}
                    onChange={(c) => {
                      setUnderline(ctx, { color: c })
                      done()
                    }}
                  />
                  <Field label={T.inline.underlineThickness}>
                    <NumberField
                      label={T.inline.underlineThickness}
                      value={line.thickness}
                      min={RANGES_TEXT.underlineThickness.min}
                      max={RANGES_TEXT.underlineThickness.max}
                      onCommit={(v) => setUnderline(ctx, { thickness: v })}
                    />
                  </Field>
                </div>
              ) : null}
            </Field>
          </>
        ) : null}

        {tab === "more" ? (
          <>
            <Field label={T.inline.tooltip}>
              <div className="flex gap-1">
                <input
                  className={cn(fieldInput, "flex-1")}
                  placeholder={T.inline.tooltipPlaceholder}
                  maxLength={RANGES_TEXT.tooltip}
                  value={tip || tooltip || ""}
                  onChange={(e) => setTip(e.target.value)}
                />
                <button type="button" className="bg-primary text-primary-foreground rounded-md px-2 text-xs" onMouseDown={keepFocus} onClick={() => setTooltip(ctx, tip || tooltip || null)}>
                  {T.inline.apply}
                </button>
                {tooltip ? (
                  <button type="button" className="text-destructive px-1 text-xs" onMouseDown={keepFocus} onClick={() => { setTooltip(ctx, null); setTip("") }}>
                    {T.inline.remove}
                  </button>
                ) : null}
              </div>
            </Field>
            <Field label={T.inline.abbr}>
              <div className="flex gap-1">
                <input
                  className={cn(fieldInput, "flex-1")}
                  placeholder={T.inline.abbrPlaceholder}
                  maxLength={RANGES_TEXT.abbr}
                  value={abbr || abbrTitle || ""}
                  onChange={(e) => setAbbrText(e.target.value)}
                />
                <button type="button" className="bg-primary text-primary-foreground rounded-md px-2 text-xs" onMouseDown={keepFocus} onClick={() => setAbbr(ctx, abbr || abbrTitle || null)}>
                  {T.inline.apply}
                </button>
                {abbrTitle ? (
                  <button type="button" className="text-destructive px-1 text-xs" onMouseDown={keepFocus} onClick={() => { setAbbr(ctx, null); setAbbrText("") }}>
                    {T.inline.remove}
                  </button>
                ) : null}
              </div>
            </Field>
            <Field label={T.inline.direction} hint={T.inline.dirHint}>
              <Seg<"ltr" | "rtl">
                label={T.inline.direction}
                value={dir ?? null}
                options={[
                  { id: null, label: T.inline.remove },
                  { id: "ltr", label: "LTR", title: T.inline.dirLtr },
                  { id: "rtl", label: "RTL", title: T.inline.dirRtl },
                ]}
                onChange={(d) => {
                  setTextDir(ctx, d)
                  done()
                }}
              />
            </Field>
            <button
              type="button"
              className="hover:bg-accent rounded-md border px-2 py-1 text-start text-xs"
              onMouseDown={keepFocus}
              onClick={() => {
                insertNbsp(ctx)
                editor.view.focus()
              }}
            >
              ⎵ {T.inline.nbsp}
            </button>
            <Field label={T.inline.customStyles}>
              {styles.custom.length ? (
                <div className="flex flex-wrap gap-1">
                  {styles.custom.map((c: CustomStyleDef) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={customId === c.id}
                      onMouseDown={keepFocus}
                      onClick={() => {
                        setCustomStyle(ctx, customId === c.id ? null : c.id)
                        editor.view.focus()
                      }}
                      className={cn("hover:bg-accent rounded-md border px-2 py-0.5 text-xs", customId === c.id && "bg-accent ring-ring/40 ring-1")}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-[10px] leading-snug">{T.inline.noCustomStyles}</p>
              )}
              <button type="button" className="text-primary self-start text-xs underline" onMouseDown={keepFocus} onClick={onSaveAsStyle}>
                {T.inline.saveAsStyle}
              </button>
            </Field>
            <div className="flex flex-wrap items-center gap-3 border-t pt-2">
              <button
                type="button"
                className="hover:bg-accent rounded-md border px-2 py-1 text-xs"
                onMouseDown={keepFocus}
                onClick={() => {
                  clearFormatting(ctx, keepLinks)
                  editor.view.focus()
                }}
              >
                {T.inline.clear}
              </button>
              <Toggle checked={keepLinks} onChange={setKeepLinks}>
                {T.inline.clearKeepLinks}
              </Toggle>
            </div>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

/** Format painter (§4.2): copy a text's formats, then select another text to paste them. */
export function PainterButton({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const armed = formatPainterArmed(editor)
  return (
    <Btn
      label={armed ? T.inline.painterArmed : T.inline.painter}
      pressed={armed}
      onClick={() => armFormatPainter(editor, !armed)}
    >
      <PaintBrushIcon className="size-4" />
    </Btn>
  )
}

// ============================================================
// Paragraph menu (§4.3)
// ============================================================

export function ParagraphMenu({ editor, lang, disabled }: { editor: Editor; lang: Lang; disabled?: boolean }) {
  useEditorTick(editor)
  const ctx = ctxOf(editor)
  const s = blockSettingsAt(editor.state)
  const first = textblocksInSelection(editor.state)[0]?.node
  const align = (first?.attrs.textAlign as string | null) ?? null
  const set = (p: Parameters<typeof patchBlockSettings>[1]) => {
    patchBlockSettings(ctx, p)
    if (!(document.activeElement instanceof HTMLInputElement)) editor.view.focus()
  }
  const lhValue = typeof s.lh === "number" ? "custom" : (s.lh ?? "default")
  const AlignIcon = align === "center" ? Bars3Icon : align === "end" || align === "right" ? Bars3BottomRightIcon : align === "justify" ? Bars4Icon : Bars3BottomLeftIcon

  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        aria-label={T.paragraph.open}
        title={T.paragraph.open}
        onMouseDown={keepFocus}
        className={cn(triggerClass, "w-9")}
      >
        <AlignIcon className="size-4" />
        <ChevronDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(34rem,80vh)] w-[21rem] gap-2.5 overflow-auto p-3" dir={UI_DIR}>
        <Field label={T.paragraph.align}>
          <Seg<string>
            label={T.paragraph.align}
            value={align === "left" ? "start" : align === "right" ? "end" : align}
            options={[
              { id: "start", label: T.paragraph.alignStart },
              { id: "center", label: T.paragraph.alignCenter },
              { id: "end", label: T.paragraph.alignEnd },
              { id: "justify", label: T.paragraph.alignJustify },
            ]}
            onChange={(a) => {
              setAlign(ctx, a)
              editor.view.focus()
            }}
          />
        </Field>
        <Field label={T.paragraph.indent}>
          <div className="flex flex-wrap items-center gap-2">
            <Btn label={T.paragraph.indentLess} wide disabled={s.indent <= 0} onClick={() => { stepIndent(ctx, -1); editor.view.focus() }}>
              −
            </Btn>
            <span className="min-w-4 text-center text-xs tabular-nums">{s.indent}</span>
            <Btn label={T.paragraph.indentMore} wide disabled={s.indent >= 8} onClick={() => { stepIndent(ctx, 1); editor.view.focus() }}>
              +
            </Btn>
            <Toggle checked={s.firstLine} onChange={(v) => set({ firstLine: v })}>
              {T.paragraph.firstLine}
            </Toggle>
          </div>
        </Field>
        <Field label={T.paragraph.lineHeight}>
          <Seg<string>
            label={T.paragraph.lineHeight}
            value={lhValue}
            options={[
              { id: "default", label: T.paragraph.lh.default },
              ...LINE_HEIGHTS.map((l) => ({ id: l as string, label: T.paragraph.lh[l] })),
              { id: "custom", label: T.paragraph.lhCustom },
            ]}
            onChange={(v) => set({ lh: v === "default" ? null : v === "custom" ? 1.6 : (v as (typeof LINE_HEIGHTS)[number]) })}
          />
          {lhValue === "custom" ? (
            <NumberField
              label={T.paragraph.lhCustom}
              value={typeof s.lh === "number" ? s.lh : null}
              min={RANGES_TEXT.lineHeight.min}
              max={RANGES_TEXT.lineHeight.max}
              step={0.1}
              onCommit={(v) => set({ lh: v })}
            />
          ) : null}
        </Field>
        <div className="flex gap-3">
          <Field label={T.paragraph.spaceBefore}>
            <NumberField label={T.paragraph.spaceBefore} value={s.sb} min={0} max={RANGES_TEXT.space.max} step={0.25} onCommit={(v) => set({ sb: v })} />
          </Field>
          <Field label={T.paragraph.spaceAfter}>
            <NumberField label={T.paragraph.spaceAfter} value={s.sa} min={0} max={RANGES_TEXT.space.max} step={0.25} onCommit={(v) => set({ sa: v })} />
          </Field>
        </div>

        <Field label={T.paragraph.box}>
          <Seg<string>
            label={T.paragraph.box}
            value={s.box ?? "none"}
            options={[
              { id: "none", label: T.paragraph.boxNone },
              { id: "side", label: T.paragraph.boxSide },
              { id: "box", label: T.paragraph.boxBox },
            ]}
            onChange={(v) => set({ box: v === "none" ? null : (v as "side" | "box") })}
          />
        </Field>
        {s.box ? (
          <>
            <ColorField label={T.paragraph.boxBg} value={s.boxBg} onChange={(c) => set({ boxBg: c })} />
            <ColorField label={T.paragraph.boxBorder} value={s.boxBorder} onChange={(c) => set({ boxBorder: c })} />
            <div className="flex flex-wrap items-center gap-3">
              <Field label={T.paragraph.boxPad}>
                <Seg<string> label={T.paragraph.boxPad} value={s.boxPad} options={BOX_PADS.map((p) => ({ id: p as string, label: T.paragraph.pads[p] }))} onChange={(p) => p && set({ boxPad: p as (typeof BOX_PADS)[number] })} />
              </Field>
              <Toggle checked={s.boxRound} onChange={(v) => set({ boxRound: v })}>
                {T.paragraph.boxRound}
              </Toggle>
            </div>
          </>
        ) : null}

        <Field label={T.paragraph.dropCap}>
          <Seg<number>
            label={T.paragraph.dropCap}
            value={s.dropCap ?? 0}
            options={[{ id: 0, label: T.paragraph.dropOff }, ...[2, 3, 4].map((n) => ({ id: n, label: T.paragraph.dropLines(n) }))]}
            onChange={(n) => set({ dropCap: n ? (n as 2 | 3 | 4) : null })}
          />
        </Field>
        {s.dropCap ? (
          <>
            <ColorField label={T.paragraph.dropColor} value={s.dropColor} onChange={(c) => set({ dropColor: c })} />
            <Field label={T.paragraph.dropFont}>
              <select aria-label={T.paragraph.dropFont} className={selectClass} value={s.dropFont ?? ""} onChange={(e) => set({ dropFont: (e.target.value || null) as FontId | null })}>
                <option value="">{T.inline.fontDefault}</option>
                {FONT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {T.inline.fonts[id]}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}

        <Field label={T.paragraph.columns} hint={T.paragraph.colsMobileHint}>
          <Seg<number>
            label={T.paragraph.columns}
            value={s.cols ?? 1}
            options={[{ id: 1, label: T.paragraph.colsOff }, ...[2, 3].map((n) => ({ id: n, label: T.paragraph.cols(n) }))]}
            onChange={(n) => set({ cols: n && n > 1 ? (n as 2 | 3) : null })}
          />
        </Field>
        {s.cols ? (
          <div className="flex flex-wrap items-center gap-3">
            <Field label={T.paragraph.colGap}>
              <Seg<string> label={T.paragraph.colGap} value={s.colGap} options={NEWSPAPER_GAPS.map((g) => ({ id: g as string, label: T.paragraph.pads[g] }))} onChange={(g) => g && set({ colGap: g as (typeof NEWSPAPER_GAPS)[number] })} />
            </Field>
            <Toggle checked={s.colRule} onChange={(v) => set({ colRule: v })}>
              {T.paragraph.colRule}
            </Toggle>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5 border-t pt-2">
          <Toggle checked={s.wrap} onChange={(v) => set({ wrap: v })}>
            {T.paragraph.balance}
          </Toggle>
          {lang === "ku" ? (
            <Toggle checked={s.noHyphens} onChange={(v) => set({ noHyphens: v })}>
              {T.paragraph.noHyphens}
            </Toggle>
          ) : null}
          {lang === "ku" ? <p className="text-muted-foreground text-[10px]">{T.paragraph.hyphensHint}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ============================================================
// List menu (§4.4)
// ============================================================

const BULLET_GLYPH: Record<BulletStyle, string> = {
  disc: "●",
  circle: "○",
  square: "■",
  dash: "–",
  check: "✓",
  arrow: "➜",
  star: "★",
  icon: "◈",
  checklist: "✓✗",
}

export function ListMenu({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  useEditorTick(editor)
  const ctx = ctxOf(editor)
  const info = listAttrsAt(editor.state)
  const depth = listDepth(editor.state)
  const inBullet = editor.isActive("bulletList")
  const inOrdered = editor.isActive("orderedList")

  const ensure = (ordered: boolean) => {
    if (ordered ? !editor.isActive("orderedList") : !editor.isActive("bulletList")) {
      const chain = editor.chain().focus()
      ;(ordered ? chain.toggleOrderedList() : chain.toggleBulletList()).run()
    }
  }
  const style = (ordered: boolean, value: BulletStyle | NumberStyle | null) => {
    ensure(ordered)
    patchListAttrs(ctx, { style: value })
    editor.view.focus()
  }
  const attrs = info?.attrs
  const checkAttr = (() => {
    const { $from } = editor.state.selection
    for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "listItem") return $from.node(d).attrs.check as CheckMark | null
    return null
  })()

  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        aria-label={T.list.open}
        title={T.list.open}
        onMouseDown={keepFocus}
        className={cn(triggerClass, "w-9", (inBullet || inOrdered) && "bg-accent")}
      >
        {inOrdered ? <NumberedListIcon className="size-4" /> : <ListBulletIcon className="size-4" />}
        <ChevronDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(34rem,80vh)] w-[21rem] gap-2.5 overflow-auto p-3" dir={UI_DIR}>
        <div className="flex items-center gap-2">
          <Seg<string>
            label={T.list.open}
            value={inOrdered ? "ordered" : inBullet ? "bullet" : null}
            options={[
              { id: "bullet", label: T.list.kindBullet },
              { id: "ordered", label: T.list.kindOrdered },
            ]}
            onChange={(k) => {
              if (!k) return
              if (inBullet || inOrdered) ensure(k === "ordered")
              else (k === "ordered" ? editor.chain().focus().toggleOrderedList() : editor.chain().focus().toggleBulletList()).run()
            }}
          />
          {info ? (
            <span className={cn("ms-auto text-[10px]", depth >= MAX_LIST_DEPTH ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
              {depth >= MAX_LIST_DEPTH ? T.list.maxDepth : T.list.level(depth, MAX_LIST_DEPTH)}
            </span>
          ) : null}
        </div>
        <p className="text-muted-foreground text-[10px]">{T.list.nestHint}</p>

        <Field label={`${T.list.style} — ${T.list.kindBullet}`}>
          <div className="grid grid-cols-3 gap-1">
            <StyleCell active={inBullet && !attrs?.style} onPick={() => style(false, null)} glyph="•" label={T.list.defaultStyle} />
            {BULLET_STYLES.map((b) => (
              <StyleCell key={b} active={inBullet && attrs?.style === b} onPick={() => style(false, b)} glyph={BULLET_GLYPH[b]} label={T.list.bullets[b]} />
            ))}
          </div>
        </Field>
        <Field label={`${T.list.style} — ${T.list.kindOrdered}`}>
          <div className="grid grid-cols-3 gap-1">
            <StyleCell active={inOrdered && !attrs?.style} onPick={() => style(true, null)} glyph="1." label={T.list.defaultStyle} />
            {NUMBER_STYLES.map((n) => (
              <StyleCell key={n} active={inOrdered && attrs?.style === n} onPick={() => style(true, n)} glyph={T.list.numbers[n]} label={T.list.numbers[n]} />
            ))}
          </div>
        </Field>

        {info ? (
          <>
            {attrs?.style === "icon" ? (
              <Field label={T.list.icon}>
                <select
                  aria-label={T.list.icon}
                  className={selectClass}
                  value={attrs.icon ?? "star"}
                  onChange={(e) => patchListAttrs(ctx, { icon: e.target.value as IconName })}
                >
                  {ICON_NAMES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <ColorField label={T.list.markerColor} value={attrs?.markerColor} onChange={(c) => patchListAttrs(ctx, { markerColor: c })} />
            <div className="flex flex-wrap gap-3">
              <Field label={T.list.markerSize}>
                <Seg<string>
                  label={T.list.markerSize}
                  value={attrs?.markerSize ?? "default"}
                  options={[{ id: "default", label: T.list.sizes.default }, ...MARKER_SIZES.map((m) => ({ id: m as string, label: T.list.sizes[m] }))]}
                  onChange={(m) => patchListAttrs(ctx, { markerSize: m === "default" ? null : (m as "s" | "l") })}
                />
              </Field>
              <Field label={T.list.spacing}>
                <Seg<string>
                  label={T.list.spacing}
                  value={attrs?.spacing ?? "default"}
                  options={[{ id: "default", label: T.list.spacings.default }, ...LIST_SPACINGS.map((m) => ({ id: m as string, label: T.list.spacings[m] }))]}
                  onChange={(m) => patchListAttrs(ctx, { spacing: m === "default" ? null : (m as "compact" | "relaxed") })}
                />
              </Field>
            </div>
            {info.ordered ? (
              <div className="flex flex-wrap items-end gap-3">
                <Field label={T.list.start}>
                  <NumberField label={T.list.start} value={info.start} min={RANGES_TEXT.listStart.min} max={RANGES_TEXT.listStart.max} onCommit={(v) => v && setListStart(ctx, v)} />
                </Field>
                <Toggle checked={!!attrs?.reversed} onChange={(v) => patchListAttrs(ctx, { reversed: v })}>
                  {T.list.reversed}
                </Toggle>
              </div>
            ) : null}
            {attrs?.style === "checklist" ? (
              <Field label={T.list.checkMark}>
                <Seg<string>
                  label={T.list.checkMark}
                  value={checkAttr ?? "none"}
                  options={[{ id: "none", label: T.list.checks.none }, ...CHECK_MARKS.map((c) => ({ id: c as string, label: T.list.checks[c] }))]}
                  onChange={(c) => setCheckMark(ctx, c === "none" ? null : (c as CheckMark))}
                />
              </Field>
            ) : null}
          </>
        ) : null}

        <button
          type="button"
          className="hover:bg-accent rounded-md border px-2 py-1 text-start text-xs"
          onMouseDown={keepFocus}
          onClick={() => {
            insertDefinitionList(ctx)
            editor.view.focus()
          }}
        >
          <SwatchIcon className="me-1 inline size-3.5" />
          {T.list.definition}
        </button>
      </PopoverContent>
    </Popover>
  )
}

function StyleCell({ active, onPick, glyph, label }: { active: boolean; onPick: () => void; glyph: string; label: string }) {
  return (
    <button
      type="button"
      onMouseDown={keepFocus}
      onClick={onPick}
      aria-pressed={active}
      title={label}
      className={cn("hover:bg-accent flex flex-col items-center gap-0.5 rounded-md border px-1 py-1 text-[10px]", active && "bg-accent ring-ring/40 ring-1")}
    >
      <span className="text-sm leading-none">{glyph}</span>
      <span className="text-muted-foreground max-w-full truncate">{label}</span>
    </button>
  )
}

// ============================================================
// Floating mini toolbar on selected text (§4.6)
// ============================================================

const selectionMenuKey = new PluginKey("richPageTextSelection")

/** Format, bold, italic, underline, link and a quick colour — right at the selection. */
export function SelectionBar({
  editor,
  lang,
  onOpenLink,
}: {
  editor: Editor
  lang: Lang
  onOpenLink: () => void
}) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={selectionMenuKey}
      appendTo={appendToDesigner}
      options={inCanvas("top")}
      // Inside the designer's layer: over the page and its handles, under the side panels, dialogs
      // and every menu — a bar that floats at the selection must never cover what was opened on top.
      className="z-[45]"
      shouldShow={({ editor: ed, state }) => {
        const sel = state.selection
        if (!ed.isEditable || !(sel instanceof TextSelection || sel instanceof AllSelection) || sel.empty) return false
        // Cards, images and free items have their own bars.
        return !ed.isActive("cardTitle") && !ed.isActive("cardText")
      }}
    >
      <SelectionBarBody editor={editor} lang={lang} onOpenLink={onOpenLink} />
    </BubbleMenu>
  )
}

function SelectionBarBody({ editor, lang, onOpenLink }: { editor: Editor; lang: Lang; onOpenLink: () => void }) {
  useEditorTick(editor)
  const ctx = ctxOf(editor)
  const color = (markAttrsAt(editor.state, "textStyle")?.color as string | null) ?? null
  return (
    <div
      role="toolbar"
      aria-label={T.format.floating}
      dir={UI_DIR}
      className="border-border bg-popover text-popover-foreground flex items-center gap-0.5 rounded-lg border p-1 shadow-lg"
    >
      <FormatMenu editor={editor} lang={lang} inCards={false} />
      <Btn label={NS.richPage.toolbar.bold} pressed={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
        <span className="text-sm font-bold">B</span>
      </Btn>
      <Btn label={NS.richPage.toolbar.italic} pressed={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <span className="text-sm italic">I</span>
      </Btn>
      <Btn label={NS.richPage.toolbar.underline} pressed={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        <span className="text-sm underline">U</span>
      </Btn>
      <Btn label={NS.richPage.toolbar.link} pressed={editor.isActive("link")} onClick={onOpenLink}>
        <LinkIcon className="size-4" />
      </Btn>
      <Popover>
        <PopoverTrigger aria-label={T.inline.textColor} title={T.inline.textColor} onMouseDown={keepFocus} className={cn(triggerClass, "w-7")}>
          <span className="size-4 rounded-full border" style={{ background: color ? `var(--rc-c-${color}, ${color})` : "conic-gradient(#b91c1c, #a16207, #15803d, #1d4ed8, #b91c1c)" }} />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[15.5rem] gap-1.5 p-2" dir={UI_DIR}>
          {/* Fixed column widths and a fixed popover width: the swatches never pile up or spill out. */}
          <div className="rc-swatches rc-viewport grid grid-cols-[repeat(7,1.5rem)] justify-between gap-1.5" role="group" aria-label={T.inline.textColor}>
            <button type="button" title={T.inline.noColor} aria-label={T.inline.noColor} onMouseDown={keepFocus} onClick={() => setTextColor(ctx, null)} className="relative size-6 rounded-full border">
              <span aria-hidden className="absolute inset-x-1 top-1/2 h-px -rotate-45 bg-current" />
            </button>
            {["fg", "primary", "muted", "info", "success", "warning", "danger", "#000000", "#ffffff", "#b91c1c", "#1d4ed8", "#6d28d9"].map((c) => (
              <button
                key={c}
                type="button"
                title={T.inline.palette[c] ?? c}
                aria-label={T.inline.palette[c] ?? c}
                aria-pressed={color === c}
                onMouseDown={keepFocus}
                onClick={() => setTextColor(ctx, c)}
                className={cn("size-6 rounded-full border border-black/15", color === c && "ring-ring ring-2 ring-offset-1")}
                style={{ backgroundColor: c.startsWith("#") ? c : `var(--rc-c-${c})` }}
              />
            ))}
            <label className="relative size-6 cursor-pointer overflow-hidden rounded-full border" title={T.inline.customColor}>
              <span aria-hidden className="absolute inset-0" style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }} />
              <input
                type="color"
                aria-label={T.inline.customColor}
                value={color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#000000"}
                onChange={(e) => setTextColor(ctx, e.target.value.toLowerCase())}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
