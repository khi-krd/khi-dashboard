"use client"

import { useMemo, useState } from "react"
import { PlusIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { ColorField, Field, fieldInput, MiniDoc, NumberField, Seg, Toggle } from "@/components/about/rich-page/text-ui"
import { newCustomStyleId } from "@/lib/rich-page-text-commands"
import {
  FONT_IDS,
  FONTS,
  MAX_CUSTOM_STYLES,
  normalizeTextStyles,
  RANGES_TEXT,
  STYLE_CASES,
  TEXT_STYLE_IDS,
  textStylesCss,
  type FontId,
  type StyleProps,
  type TextStyleId,
  type TextStyles,
} from "@/lib/rich-page/formats"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { usePanelDismiss } from "@/components/about/rich-page/panel-dismiss"

const T = NS.richPage.text.styles
type Scope = "all" | "ckb" | "ku"
type Lang = "ckb" | "ku"
type Selected = { kind: "builtin"; id: TextStyleId } | { kind: "custom"; id: string }

type Prop = "font" | "weight" | "size" | "lh" | "ls" | "color" | "hover" | "bg" | "sa" | "sb" | "case" | "deco" | "italic"

/** The properties each style's CSS actually reads — nothing else is offered. */
const TEXT_PROPS: Prop[] = ["font", "weight", "size", "lh", "ls", "color", "sb", "sa", "case", "deco", "italic"]
const PROPS: Record<TextStyleId, Prop[]> = {
  p: TEXT_PROPS,
  lead: TEXT_PROPS,
  small: TEXT_PROPS,
  caption: TEXT_PROPS,
  h1: TEXT_PROPS,
  h2: TEXT_PROPS,
  h3: TEXT_PROPS,
  h4: TEXT_PROPS,
  h5: TEXT_PROPS,
  h6: TEXT_PROPS,
  quote: ["font", "weight", "size", "lh", "ls", "color", "sb", "sa", "case", "italic"],
  pull: ["font", "weight", "size", "lh", "ls", "color", "bg", "sb", "sa", "case", "italic"],
  callout: ["font", "weight", "size", "lh", "ls", "color", "bg", "sb", "sa", "italic"],
  code: ["font", "size", "lh", "color", "bg", "sb", "sa"],
  link: ["weight", "color", "hover", "deco"],
  list: ["font", "weight", "size", "lh", "ls", "color", "case", "italic"],
  cardtitle: ["font", "weight", "size", "lh", "ls", "color", "case", "italic"],
  cardtext: ["font", "weight", "size", "lh", "ls", "color", "case", "italic"],
}
const CUSTOM_PROPS: Prop[] = ["font", "weight", "size", "ls", "color", "bg", "case", "deco", "italic"]

const GROUPS: { title: string; ids: TextStyleId[] }[] = [
  { title: T.groups.text, ids: ["p", "lead", "small", "caption", "list", "link"] },
  { title: T.groups.headings, ids: ["h1", "h2", "h3", "h4", "h5", "h6"] },
  { title: T.groups.blocks, ids: ["quote", "pull", "callout", "code", "cardtitle", "cardtext"] },
]

const SAMPLE_FOR: Record<TextStyleId, (text: string) => React.ReactNode> = {
  p: (t) => <p>{t}</p>,
  lead: (t) => <p className="rc-lead">{t}</p>,
  small: (t) => <p className="rc-small">{t}</p>,
  caption: (t) => <p className="rc-caption">{t}</p>,
  h1: (t) => <h1>{t}</h1>,
  h2: (t) => <h2>{t}</h2>,
  h3: (t) => <h3>{t}</h3>,
  h4: (t) => <h4>{t}</h4>,
  h5: (t) => <h5>{t}</h5>,
  h6: (t) => <h6>{t}</h6>,
  quote: (t) => (
    <blockquote>
      <p>{t}</p>
    </blockquote>
  ),
  pull: (t) => (
    <blockquote data-variant="pull">
      <p>{t}</p>
    </blockquote>
  ),
  callout: (t) => (
    <div className="rc-callout" data-tone="info" data-icon="info">
      <div className="rc-callout-body">
        <p>{t}</p>
      </div>
    </div>
  ),
  code: (t) => (
    <pre>
      <code>{t}</code>
    </pre>
  ),
  link: (t) => (
    <p>
      <a href="#" onClick={(e) => e.preventDefault()}>
        {t}
      </a>
    </p>
  ),
  cardtitle: (t) => <h3 className="rc-card-title">{t}</h3>,
  cardtext: (t) => <p className="rc-card-text">{t}</p>,
  list: (t) => (
    <ul>
      <li>
        <p>{t}</p>
      </li>
    </ul>
  ),
}

const clean = (p: StyleProps): StyleProps | undefined => {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === null) continue
    if (k === "size") {
      const size = Object.fromEntries(Object.entries(v as object).filter(([, n]) => n !== undefined && n !== null))
      if (Object.keys(size).length) out.size = size
      continue
    }
    out[k] = v
  }
  return Object.keys(out).length ? (out as StyleProps) : undefined
}

export function TextStylesPanel({
  styles,
  onChange,
  lang,
  customUses,
  onApplyCustom,
  onClose,
}: {
  styles: TextStyles
  onChange: (next: TextStyles) => void
  lang: Lang
  customUses: Record<string, number>
  /** Applies a custom style to the editor's selection. */
  onApplyCustom: (id: string) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState<Selected>({ kind: "builtin", id: "p" })
  const [scope, setScope] = useState<Scope>("all")

  const props: StyleProps =
    selected.kind === "builtin"
      ? (styles.styles[selected.id]?.[scope] ?? {})
      : (styles.custom.find((c) => c.id === selected.id)?.props ?? {})
  const fields = selected.kind === "builtin" ? PROPS[selected.id] : CUSTOM_PROPS

  const commit = (next: TextStyles) => onChange(normalizeTextStyles(next))

  const patch = (p: Partial<StyleProps>) => {
    const merged = clean({ ...props, ...p, size: p.size ? { ...props.size, ...p.size } : props.size })
    if (selected.kind === "builtin") {
      const entry = { ...(styles.styles[selected.id] ?? {}) }
      if (merged) entry[scope] = merged
      else delete entry[scope]
      const all = { ...styles.styles }
      if (Object.keys(entry).length) all[selected.id] = entry
      else delete all[selected.id]
      commit({ ...styles, styles: all })
    } else {
      commit({
        ...styles,
        custom: styles.custom.map((c) => (c.id === selected.id ? { ...c, props: merged ?? {} } : c)),
      })
    }
  }

  const resetSelected = () => {
    if (!window.confirm(T.resetConfirm)) return
    if (selected.kind === "builtin") {
      const all = { ...styles.styles }
      delete all[selected.id]
      commit({ ...styles, styles: all })
    } else patchCustomProps({})
  }
  const patchCustomProps = (p: StyleProps) =>
    selected.kind === "custom" &&
    commit({ ...styles, custom: styles.custom.map((c) => (c.id === selected.id ? { ...c, props: p } : c)) })

  const addCustom = () => {
    if (styles.custom.length >= MAX_CUSTOM_STYLES) return
    const id = newCustomStyleId(styles.custom.map((c) => c.id))
    commit({ ...styles, custom: [...styles.custom, { id, name: T.customDefaultName, props: {} }] })
    setSelected({ kind: "custom", id })
  }
  const deleteCustom = (id: string) => {
    if (!window.confirm(T.customDeleteConfirm)) return
    commit({ ...styles, custom: styles.custom.filter((c) => c.id !== id) })
    setSelected({ kind: "builtin", id: "p" })
  }
  const rename = (id: string, name: string) =>
    commit({ ...styles, custom: styles.custom.map((c) => (c.id === id ? { ...c, name: name.slice(0, 60) } : c)) })

  const changed = (id: TextStyleId) => !!styles.styles[id]
  const font = props.font ?? "body"
  const previewCss = useMemo(() => textStylesCss(styles, ".rc-ts-preview"), [styles])
  const customCurrent = selected.kind === "custom" ? styles.custom.find((c) => c.id === selected.id) : undefined
  const panelRef = usePanelDismiss<HTMLElement>(onClose)

  return (
    <aside
      ref={panelRef}
      className="bg-background fixed inset-y-0 end-0 z-[55] flex w-full max-w-[26rem] flex-col border-s shadow-xl"
      dir={UI_DIR}
      aria-label={T.title}
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="text-sm font-semibold">{T.title}</h2>
        <button type="button" onClick={onClose} aria-label={T.close} title={T.close} className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1">
          <XMarkIcon className="size-5" />
        </button>
      </header>
      <p className="text-muted-foreground border-b px-4 py-2 text-[11px] leading-snug">{T.hint}</p>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto px-4 py-3">
        <div className="space-y-1.5">
          {GROUPS.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <p className="text-muted-foreground mb-0.5 text-[10px] font-semibold">{g.title}</p>
              <div className="flex flex-wrap gap-1">
                {g.ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected.kind === "builtin" && selected.id === id}
                    onClick={() => setSelected({ kind: "builtin", id })}
                    className={cn(
                      "hover:bg-accent rounded-md border px-2 py-0.5 text-xs",
                      selected.kind === "builtin" && selected.id === id && "bg-accent ring-ring/40 ring-1",
                    )}
                  >
                    {T.names[id]}
                    {changed(id) ? <span className="text-primary ms-1" title={T.changed}>•</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div role="group" aria-label={T.custom}>
            <p className="text-muted-foreground mb-0.5 flex items-center text-[10px] font-semibold">
              {T.custom}
              <button
                type="button"
                onClick={addCustom}
                disabled={styles.custom.length >= MAX_CUSTOM_STYLES}
                title={T.customAdd}
                aria-label={T.customAdd}
                className="hover:bg-accent ms-1 rounded p-0.5 disabled:opacity-40"
              >
                <PlusIcon className="size-3.5" />
              </button>
            </p>
            <div className="flex flex-wrap gap-1">
              {styles.custom.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={selected.kind === "custom" && selected.id === c.id}
                  onClick={() => setSelected({ kind: "custom", id: c.id })}
                  className={cn(
                    "hover:bg-accent rounded-md border px-2 py-0.5 text-xs",
                    selected.kind === "custom" && selected.id === c.id && "bg-accent ring-ring/40 ring-1",
                  )}
                >
                  {c.name}
                </button>
              ))}
            </div>
            {!styles.custom.length ? <p className="text-muted-foreground mt-1 text-[10px] leading-snug">{T.customHint}</p> : null}
          </div>
        </div>

        <hr />

        {customCurrent ? (
          <div className="space-y-2">
            <Field label={T.customName}>
              <input className={cn(fieldInput, "w-full")} value={customCurrent.name} maxLength={60} onChange={(e) => rename(customCurrent.id, e.target.value)} />
            </Field>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-muted-foreground">{T.customInUse(customUses[customCurrent.id] ?? 0)}</span>
              <button type="button" className="text-primary underline" onClick={() => onApplyCustom(customCurrent.id)}>
                {T.apply}
              </button>
              <button type="button" className="text-destructive ms-auto flex items-center gap-1" onClick={() => deleteCustom(customCurrent.id)}>
                <TrashIcon className="size-3.5" />
                {T.customDelete}
              </button>
            </div>
          </div>
        ) : (
          <Field label={T.scope} hint={T.scopeHint}>
            <Seg<Scope>
              label={T.scope}
              value={scope}
              options={[
                { id: "all", label: T.scopeAll },
                { id: "ckb", label: T.scopeCkb },
                { id: "ku", label: T.scopeKu },
              ]}
              onChange={(s) => s && setScope(s)}
            />
          </Field>
        )}

        <div className="space-y-3">
          {fields.includes("font") ? (
            <Field label={T.font}>
              <select
                aria-label={T.font}
                className={cn(fieldInput, "w-full")}
                value={props.font ?? ""}
                onChange={(e) => {
                  const f = (e.target.value || undefined) as FontId | undefined
                  patch({ font: f, weight: f && props.weight && !FONTS[f].weights.includes(props.weight) ? undefined : props.weight })
                }}
              >
                <option value="">{T.inherit}</option>
                {FONT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {NS.richPage.text.inline.fonts[id]}
                    {(scope === "ckb" || (selected.kind === "builtin" && scope === "all" && lang === "ckb")) && !FONTS[id].arabic ? ` ${NS.richPage.text.inline.noArabic}` : ""}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {fields.includes("weight") ? (
            <Field label={T.weight}>
              <select aria-label={T.weight} className={cn(fieldInput, "w-full")} value={props.weight ?? ""} onChange={(e) => patch({ weight: e.target.value ? Number(e.target.value) : undefined })}>
                <option value="">{T.inherit}</option>
                {FONTS[font].weights.map((w) => (
                  <option key={w} value={w}>
                    {NS.richPage.text.inline.weights[w]}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {fields.includes("size") ? (
            <Field label={T.sizeTitle} hint={T.sizeHint}>
              <div className="flex gap-3">
                {(
                  [
                    ["d", T.sizeD],
                    ["t", T.sizeT],
                    ["m", T.sizeM],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex flex-col gap-0.5 text-[10px]">
                    {label}
                    <NumberField
                      label={`${T.sizeTitle} — ${label}`}
                      value={props.size?.[k]}
                      min={RANGES_TEXT.fontSize.min}
                      max={RANGES_TEXT.fontSize.max}
                      step={0.0625}
                      className="w-16"
                      onCommit={(v) => patch({ size: { [k]: v ?? undefined } })}
                    />
                  </label>
                ))}
              </div>
            </Field>
          ) : null}
          <div className="flex gap-3">
            {fields.includes("lh") ? (
              <Field label={T.lineHeight}>
                <NumberField label={T.lineHeight} value={props.lh} min={RANGES_TEXT.lineHeight.min} max={RANGES_TEXT.lineHeight.max} step={0.05} onCommit={(v) => patch({ lh: v ?? undefined })} />
              </Field>
            ) : null}
            {fields.includes("ls") ? (
              <Field label={T.letterSpacing}>
                <NumberField label={T.letterSpacing} value={props.ls} min={RANGES_TEXT.letterSpacing.min} max={RANGES_TEXT.letterSpacing.max} step={0.01} onCommit={(v) => patch({ ls: v ?? undefined })} />
              </Field>
            ) : null}
          </div>
          <div className="flex gap-3">
            {fields.includes("sb") ? (
              <Field label={T.spaceAbove}>
                <NumberField label={T.spaceAbove} value={props.sb} min={0} max={RANGES_TEXT.space.max} step={0.25} onCommit={(v) => patch({ sb: v ?? undefined })} />
              </Field>
            ) : null}
            {fields.includes("sa") ? (
              <Field label={T.spaceBelow}>
                <NumberField label={T.spaceBelow} value={props.sa} min={0} max={RANGES_TEXT.space.max} step={0.25} onCommit={(v) => patch({ sa: v ?? undefined })} />
              </Field>
            ) : null}
          </div>
          {fields.includes("color") ? (
            <ColorField label={T.color} value={props.color ?? null} checkContrast onChange={(c) => patch({ color: c ?? undefined })} />
          ) : null}
          {fields.includes("color") ? <p className="text-muted-foreground -mt-2 text-[10px]">{T.darkSkipped}</p> : null}
          {fields.includes("hover") ? <ColorField label={T.hover} value={props.hover ?? null} onChange={(c) => patch({ hover: c ?? undefined })} /> : null}
          {fields.includes("bg") ? <ColorField label={T.bg} value={props.bg ?? null} onChange={(c) => patch({ bg: c ?? undefined })} /> : null}
          {fields.includes("case") && (selected.kind === "custom" || lang === "ku" || scope === "ku" || scope === "all") ? (
            <Field label={T.case}>
              <Seg<string>
                label={T.case}
                value={props.case ?? null}
                options={[{ id: null, label: T.inherit }, ...STYLE_CASES.filter((c) => c !== "none").map((c) => ({ id: c as string, label: NS.richPage.text.inline.cases[c] ?? c }))]}
                onChange={(c) => patch({ case: (c as StyleProps["case"]) ?? undefined })}
              />
            </Field>
          ) : null}
          {fields.includes("deco") ? (
            <Field label={T.deco}>
              <Seg<string>
                label={T.deco}
                value={props.deco ?? null}
                options={[
                  { id: null, label: T.inherit },
                  { id: "none", label: T.decoNone },
                  { id: "underline", label: T.decoUnderline },
                ]}
                onChange={(d) => patch({ deco: (d as StyleProps["deco"]) ?? undefined })}
              />
            </Field>
          ) : null}
          {fields.includes("italic") ? (
            <Toggle checked={!!props.italic} onChange={(v) => patch({ italic: v ? true : undefined })}>
              {T.italic}
            </Toggle>
          ) : null}
        </div>

        <div className="rc-ts-preview rounded-md border" aria-hidden>
          <style>{previewCss}</style>
          <MiniDoc lang={lang} className="p-3">
            {selected.kind === "builtin" ? (
              SAMPLE_FOR[selected.id](selected.id.startsWith("h") && selected.id.length === 2 ? T.sample.heading : T.sample[selected.id])
            ) : (
              <p>
                <span data-cs={selected.id}>{customCurrent?.name || T.sample.p}</span>
              </p>
            )}
          </MiniDoc>
        </div>
      </div>

      <footer className="flex items-center gap-2 border-t px-4 py-2">
        <button type="button" onClick={resetSelected} className="hover:bg-accent rounded-md border px-2 py-1 text-xs">
          {T.reset}
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(T.resetConfirm)) commit({ ...styles, styles: {} })
          }}
          className="text-muted-foreground hover:bg-accent rounded-md px-2 py-1 text-xs"
        >
          {T.resetAll}
        </button>
      </footer>
    </aside>
  )
}

export { TEXT_STYLE_IDS }
