"use client"

import { createContext, useContext, useState, type ReactNode } from "react"

import { NS } from "@/components/about/about-strings"
import { contrastRatio, MIN_CONTRAST } from "@/lib/rich-page-text-commands"
import { colorCss, PALETTE, type SavedColors } from "@/lib/rich-page/formats"
import { cn } from "@/lib/utils"

const S = NS.richPage.text.inline

/** Colours and gradients the admin saved (shared by every colour picker in the designer). */
export const SavedColorsContext = createContext<{
  saved: SavedColors | undefined
  saveColor: (color: string) => void
  saveGradient: (gradient: string) => void
} | null>(null)

/** Keeps the editor's selection while a control is clicked. */
export const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

export const fieldInput =
  "border-input bg-background h-7 min-w-0 rounded-md border px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-muted-foreground text-[11px] font-medium">{label}</span>
      {children}
      {hint ? <span className="text-muted-foreground text-[10px] leading-snug">{hint}</span> : null}
    </div>
  )
}

/** A row of mutually exclusive choices (segmented control). */
export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T | null
  options: { id: T | null; label: ReactNode; title?: string }[]
  onChange: (id: T | null) => void
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("bg-muted inline-flex flex-wrap gap-0.5 rounded-md p-0.5", className)}>
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          title={o.title}
          onMouseDown={keepFocus}
          onClick={() => onChange(o.id)}
          className={cn(
            "min-h-6 rounded px-2 text-[11px] transition-colors",
            value === o.id ? "bg-background shadow-sm" : "text-foreground/65 hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

/**
 * A number the admin types: keeps its own draft text so half-typed values
 * ("1.") are not rewritten, commits on change when it parses, and clamps on blur.
 */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 1,
  placeholder,
  label,
  className,
}: {
  value: number | null | undefined
  onCommit: (v: number | null) => void
  min: number
  max: number
  step?: number
  placeholder?: string
  label: string
  className?: string
}) {
  const [draft, setDraft] = useState(value == null ? "" : String(value))
  // Follow outside changes (another selection, undo) without an effect.
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setDraft(value == null ? "" : String(value))
  }
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      value={draft}
      className={cn(fieldInput, "w-20", className)}
      onChange={(e) => {
        setDraft(e.target.value)
        if (e.target.value === "") return
        const n = Number(e.target.value)
        if (Number.isFinite(n) && n >= min && n <= max) onCommit(n)
      }}
      onBlur={() => {
        if (draft === "") {
          onCommit(null)
          return
        }
        const n = Math.min(max, Math.max(min, Number(draft)))
        if (Number.isFinite(n)) {
          setDraft(String(n))
          onCommit(n)
        } else setDraft(value == null ? "" : String(value))
      }}
    />
  )
}

/** The page's palette + a few neutrals; names are stored so a theme change recolours them. */
const NEUTRALS = ["#000000", "#ffffff", "#b91c1c", "#c2410c", "#a16207", "#15803d", "#0e7490", "#1d4ed8", "#6d28d9", "#be185d"]

/** The page's background as the editor sees it, for the contrast check. */
export function pageBackground(): string {
  if (typeof document === "undefined") return "#ffffff"
  const el = document.querySelector<HTMLElement>(".rc-viewport")
  const bg = el ? getComputedStyle(el).backgroundColor : ""
  return bg && bg !== "rgba(0, 0, 0, 0)" ? bg : "#ffffff"
}

/** A stored colour (hex or palette name) resolved to something contrastRatio can read. */
export function resolveColor(stored: string): string {
  if (!(PALETTE as readonly string[]).includes(stored)) return stored
  if (typeof document === "undefined") return "#000000"
  const el = document.querySelector<HTMLElement>(".rc-viewport")
  const v = el ? getComputedStyle(el).getPropertyValue(`--rc-c-${stored}`).trim() : ""
  if (!v) return "#000000"
  // The token may itself point at another variable (--rc-fg): resolve through a probe.
  const probe = document.createElement("span")
  probe.style.color = v
  el?.appendChild(probe)
  const out = getComputedStyle(probe).color
  probe.remove()
  return out
}

/** Colour picker: palette first, then neutrals, then any colour; optional contrast warning. */
export function ColorField({
  label,
  value,
  onChange,
  allowNone = true,
  checkContrast = false,
}: {
  label: string
  value: string | null | undefined
  onChange: (v: string | null) => void
  allowNone?: boolean
  checkContrast?: boolean
}) {
  const saved = useContext(SavedColorsContext)
  const ratio = checkContrast && value ? contrastRatio(resolveColor(value), pageBackground()) : null
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground text-[11px] font-medium">{label}</span>
      <div className="rc-viewport flex flex-wrap items-center gap-1 !bg-transparent" role="group" aria-label={label}>
        {allowNone ? (
          <button
            type="button"
            title={S.noColor}
            aria-label={S.noColor}
            aria-pressed={!value}
            onMouseDown={keepFocus}
            onClick={() => onChange(null)}
            className={cn(
              "text-muted-foreground relative size-5 rounded-full border text-[10px] leading-none",
              !value && "ring-ring ring-2",
            )}
          >
            <span aria-hidden className="absolute inset-x-0.5 top-1/2 h-px -rotate-45 bg-current" />
          </button>
        ) : null}
        {PALETTE.map((name) => (
          <button
            key={name}
            type="button"
            title={S.palette[name] ?? name}
            aria-label={S.palette[name] ?? name}
            aria-pressed={value === name}
            onMouseDown={keepFocus}
            onClick={() => onChange(name)}
            className={cn("size-5 rounded-full border border-black/15", value === name && "ring-ring ring-2 ring-offset-1")}
            style={{ backgroundColor: colorCss(name) }}
          />
        ))}
        {NEUTRALS.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            aria-label={c}
            aria-pressed={value === c}
            onMouseDown={keepFocus}
            onClick={() => onChange(c)}
            className={cn("size-5 rounded-full border border-black/15", value === c && "ring-ring ring-2 ring-offset-1")}
            style={{ backgroundColor: c }}
          />
        ))}
        {saved?.saved?.colors.map((c) => (
          <button
            key={`saved-${c}`}
            type="button"
            title={`${NS.richPage.pageSettings.savedColors}: ${c}`}
            aria-label={`${NS.richPage.pageSettings.savedColors}: ${c}`}
            aria-pressed={value === c}
            onMouseDown={keepFocus}
            onClick={() => onChange(c)}
            className={cn("size-5 rounded-sm border border-black/15", value === c && "ring-ring ring-2 ring-offset-1")}
            style={{ backgroundColor: c }}
          />
        ))}
        {saved && value && /^#[0-9a-f]{6}$/i.test(value) && !saved.saved?.colors.includes(value.toLowerCase()) ? (
          <button
            type="button"
            title={NS.richPage.pageSettings.save}
            aria-label={NS.richPage.pageSettings.save}
            onMouseDown={keepFocus}
            onClick={() => saved.saveColor(value.toLowerCase())}
            className="text-muted-foreground hover:text-foreground size-5 rounded-sm border border-dashed text-xs leading-none"
          >
            +
          </button>
        ) : null}
        <label className="relative size-5 cursor-pointer overflow-hidden rounded-full border" title={S.customColor}>
          <span
            aria-hidden
            className="absolute inset-0"
            style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}
          />
          <input
            type="color"
            aria-label={S.customColor}
            value={hex}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
      {checkContrast && value && ratio != null ? (
        <p
          role="status"
          className={cn("text-[10px] leading-snug", ratio < MIN_CONTRAST ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400")}
        >
          {ratio < MIN_CONTRAST ? S.contrastLow(String(ratio)) : S.contrastOk(String(ratio))}
        </p>
      ) : null}
    </div>
  )
}

/** A mini page (`.rc-viewport > .rc-doc`) so previews use the page's real design. */
export function MiniDoc({
  lang,
  children,
  className,
}: {
  lang: "ckb" | "ku"
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn("rc-viewport rc-dash pointer-events-none !bg-transparent", className)}>
      <div className="rc-doc" lang={lang} dir={lang === "ckb" ? "rtl" : "ltr"}>
        {children}
      </div>
    </div>
  )
}
