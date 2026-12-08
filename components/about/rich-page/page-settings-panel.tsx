"use client"

import { useState } from "react"
import { PhotoIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { ColorField, Field, fieldInput, NumberField, Seg, Toggle } from "@/components/about/rich-page/text-ui"
import { SnippetsEditor } from "@/components/about/rich-page/snippets"
import { formatUiDigits as formatCkbDigits } from "@/components/about/rich-page/ui-lang"
import {
  BUTTON_STYLES,
  normalizeTextStyles,
  ORG_LIMITS,
  RANGES_THEME,
  SEO_LIMITS,
  SHADOWS,
  type ButtonStyle,
  type OrgInfo,
  type PageTheme,
  type SeoLang,
  type ShadowId,
  type TextStyles,
  type VisitorOptions,
} from "@/lib/rich-page/formats"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { usePanelDismiss } from "@/components/about/rich-page/panel-dismiss"

const T = NS.richPage.pageSettings
type Tab = "theme" | "visitors" | "seo" | "org" | "colors" | "snippets"
type Lang = "ckb" | "ku"

/** Share preview cards: how the link looks when pasted (approximate, by design). */
function SharePreview({ title, description, image, host }: { title: string; description: string; image: string; host: string }) {
  const card = (name: string, body: React.ReactNode) => (
    <figure key={name} className="overflow-hidden rounded-lg border">
      <figcaption className="bg-muted text-muted-foreground px-2 py-0.5 text-[10px] font-semibold">{name}</figcaption>
      {body}
    </figure>
  )
  const img = image ? (
    // eslint-disable-next-line @next/next/no-img-element -- admin-only preview of an arbitrary URL
    <img src={image} alt="" className="h-28 w-full object-cover" />
  ) : (
    <div className="bg-muted text-muted-foreground grid h-28 place-items-center text-[10px]">
      <PhotoIcon className="size-6" />
    </div>
  )
  return (
    <div className="space-y-2" aria-label={T.previewTitle}>
      {card(
        T.previews.whatsapp,
        <div className="bg-[#dcf8c6]/50 p-1.5">
          <div className="overflow-hidden rounded-md bg-white shadow-sm dark:bg-neutral-800">
            {img}
            <div className="p-1.5">
              <p className="line-clamp-1 text-[11px] font-semibold">{title}</p>
              <p className="text-muted-foreground line-clamp-2 text-[10px]">{description}</p>
              <p className="text-muted-foreground text-[9px]">{host}</p>
            </div>
          </div>
        </div>,
      )}
      {card(
        T.previews.facebook,
        <div className="bg-white dark:bg-neutral-900">
          {img}
          <div className="border-t bg-neutral-100 p-2 dark:bg-neutral-800">
            <p className="text-[9px] uppercase text-neutral-500">{host}</p>
            <p className="line-clamp-2 text-[11px] font-semibold">{title}</p>
            <p className="text-muted-foreground line-clamp-1 text-[10px]">{description}</p>
          </div>
        </div>,
      )}
      {card(
        T.previews.x,
        <div className="bg-white p-1.5 dark:bg-neutral-900">
          <div className="overflow-hidden rounded-xl border">
            {img}
            <div className="p-2">
              <p className="line-clamp-1 text-[11px] font-semibold">{title}</p>
              <p className="text-muted-foreground line-clamp-2 text-[10px]">{description}</p>
              <p className="text-muted-foreground text-[9px]">{host}</p>
            </div>
          </div>
        </div>,
      )}
    </div>
  )
}

export function PageSettingsPanel({
  styles,
  onChange,
  lang,
  defaults,
  onPickImage,
  onClose,
}: {
  styles: TextStyles
  onChange: (next: TextStyles) => void
  lang: Lang
  /** What the website uses when a field is empty (first words of the text, page title …). */
  defaults: { title: string; description: string }
  onPickImage: (done: (url: string) => void) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<Tab>("theme")
  const [seoLang, setSeoLang] = useState<Lang>(lang)
  const commit = (patch: Partial<TextStyles>) => onChange(normalizeTextStyles({ ...styles, ...patch }))

  const theme = styles.theme ?? {}
  const setTheme = (p: Partial<PageTheme>) => commit({ theme: { ...theme, ...p } })
  const visitor = styles.visitor ?? {}
  const setVisitor = (p: Partial<VisitorOptions>) => commit({ visitor: { ...visitor, ...p } })
  const seo = styles.seo?.[seoLang] ?? {}
  const setSeo = (p: Partial<SeoLang>) =>
    commit({ seo: { ...styles.seo, [seoLang]: { ...seo, ...p } } })
  const org = styles.org ?? {}
  const setOrg = (p: Partial<OrgInfo>) => commit({ org: { ...org, ...p } })
  const saved = styles.saved ?? { colors: [], gradients: [] }
  const n = (v: number) => formatCkbDigits(v)

  const tabs: { id: Tab; label: string }[] = [
    { id: "theme", label: T.tabs.theme },
    { id: "visitors", label: T.tabs.visitors },
    { id: "seo", label: T.tabs.seo },
    { id: "org", label: T.tabs.org },
    { id: "colors", label: T.tabs.colors },
    { id: "snippets", label: T.tabs.snippets },
  ]
  const host = typeof window !== "undefined" ? window.location.hostname : ""
  const panelRef = usePanelDismiss<HTMLElement>(onClose)

  return (
    <aside ref={panelRef} className="bg-background fixed inset-y-0 end-0 z-[55] flex w-full max-w-[26rem] flex-col border-s shadow-xl" dir={UI_DIR} aria-label={T.title}>
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="text-sm font-semibold">{T.title}</h2>
        <button type="button" onClick={onClose} aria-label={T.close} title={T.close} className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1">
          <XMarkIcon className="size-5" />
        </button>
      </header>
      <div className="border-b px-4 py-2">
        <Seg<Tab> label={T.title} value={tab} options={tabs} onChange={(t) => t && setTab(t)} className="w-full [&>button]:flex-1 [&>button]:py-1.5 [&>button]:leading-snug" />
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto px-4 py-3">
        {tab === "theme" ? (
          <>
            <p className="text-muted-foreground text-[11px] leading-snug">{T.themeHint}</p>
            <ColorField label={T.primary} value={theme.primary ?? null} onChange={(c) => setTheme({ primary: c && /^#|^rgb/.test(c) ? c : undefined })} />
            <ColorField label={T.accent} value={theme.accent ?? null} onChange={(c) => setTheme({ accent: c && /^#|^rgb/.test(c) ? c : undefined })} />
            <Field label={T.radius}>
              <NumberField label={T.radius} value={theme.radius} min={RANGES_THEME.radius.min} max={RANGES_THEME.radius.max} onCommit={(v) => setTheme({ radius: v ?? undefined })} />
            </Field>
            <Field label={T.shadow}>
              <Seg<ShadowId> label={T.shadow} value={theme.shadow ?? null} options={[{ id: null, label: NS.richPage.text.styles.inherit }, ...SHADOWS.map((s) => ({ id: s, label: T.shadows[s] }))]} onChange={(s) => setTheme({ shadow: s ?? undefined })} />
            </Field>
            <Field label={T.button}>
              <Seg<ButtonStyle> label={T.button} value={theme.button ?? null} options={[{ id: null, label: NS.richPage.text.styles.inherit }, ...BUTTON_STYLES.map((b) => ({ id: b, label: T.buttons[b] }))]} onChange={(b) => setTheme({ button: b ?? undefined })} />
            </Field>
            <Field label={T.spacing}>
              <NumberField label={T.spacing} value={theme.spacing} min={RANGES_THEME.spacing.min} max={RANGES_THEME.spacing.max} step={0.05} onCommit={(v) => setTheme({ spacing: v ?? undefined })} />
            </Field>
            <button type="button" className="hover:bg-accent rounded-md border px-2 py-1 text-xs" onClick={() => commit({ theme: undefined })}>
              {T.resetTheme}
            </button>
          </>
        ) : null}

        {tab === "visitors" ? (
          <>
            <p className="text-muted-foreground text-[11px] leading-snug">{T.visitorsHint}</p>
            <Toggle checked={!!visitor.progress} onChange={(v) => setVisitor({ progress: v })}>
              {T.progress}
            </Toggle>
            <Toggle checked={!!visitor.backTop} onChange={(v) => setVisitor({ backTop: v })}>
              {T.backTop}
            </Toggle>
            <Toggle checked={!!visitor.share} onChange={(v) => setVisitor({ share: v })}>
              {T.share}
            </Toggle>
          </>
        ) : null}

        {tab === "seo" ? (
          <>
            <p className="text-muted-foreground text-[11px] leading-snug">{T.seoHint}</p>
            <Field label={T.seoLang}>
              <Seg<Lang>
                label={T.seoLang}
                value={seoLang}
                options={[
                  { id: "ckb", label: NS.lang.ckb },
                  { id: "ku", label: NS.lang.kmr },
                ]}
                onChange={(l) => l && setSeoLang(l)}
              />
            </Field>
            <Field label={`${T.seoTitle} · ${T.seoCount(n((seo.title ?? "").length), n(SEO_LIMITS.title))}`}>
              <input
                className={cn(fieldInput, "w-full")}
                dir={seoLang === "ckb" ? "rtl" : "ltr"}
                lang={seoLang}
                maxLength={SEO_LIMITS.title}
                placeholder={T.seoTitleAuto}
                value={seo.title ?? ""}
                onChange={(e) => setSeo({ title: e.target.value })}
              />
            </Field>
            <Field label={`${T.seoDescription} · ${T.seoCount(n((seo.description ?? "").length), n(SEO_LIMITS.description))}`}>
              <textarea
                className={cn(fieldInput, "h-20 w-full py-1")}
                dir={seoLang === "ckb" ? "rtl" : "ltr"}
                lang={seoLang}
                maxLength={SEO_LIMITS.description}
                placeholder={T.seoDescriptionAuto}
                value={seo.description ?? ""}
                onChange={(e) => setSeo({ description: e.target.value })}
              />
            </Field>
            <Field label={T.seoImage}>
              <div className="flex gap-1">
                <input className={cn(fieldInput, "flex-1")} dir="ltr" maxLength={SEO_LIMITS.image} placeholder={T.seoImageAuto} value={seo.image ?? ""} onChange={(e) => setSeo({ image: e.target.value })} />
                <button type="button" className="hover:bg-accent rounded-md border px-2 text-xs" onClick={() => onPickImage((url) => setSeo({ image: url }))}>
                  {T.seoPickImage}
                </button>
                {seo.image ? (
                  <button type="button" aria-label={T.seoClear} title={T.seoClear} className="text-destructive px-1" onClick={() => setSeo({ image: undefined })}>
                    <TrashIcon className="size-4" />
                  </button>
                ) : null}
              </div>
            </Field>
            <SharePreview title={seo.title || defaults.title} description={seo.description || defaults.description} image={seo.image ?? ""} host={host} />
          </>
        ) : null}

        {tab === "org" ? (
          <>
            <p className="text-muted-foreground text-[11px] leading-snug">{T.orgHint}</p>
            {(
              [
                ["name", T.orgName, ORG_LIMITS.text],
                ["logo", T.orgLogo, ORG_LIMITS.url],
                ["address", T.orgAddress, ORG_LIMITS.text],
                ["phone", T.orgPhone, 32],
                ["email", T.orgEmail, 254],
              ] as const
            ).map(([key, label, max]) => (
              <Field key={key} label={label}>
                <input
                  className={cn(fieldInput, "w-full")}
                  dir={key === "name" || key === "address" ? "auto" : "ltr"}
                  maxLength={max}
                  value={(org[key] as string | undefined) ?? ""}
                  onChange={(e) => setOrg({ [key]: e.target.value || undefined } as Partial<OrgInfo>)}
                />
              </Field>
            ))}
            <Field label={T.orgSocial}>
              <textarea
                className={cn(fieldInput, "h-24 w-full py-1")}
                dir="ltr"
                value={(org.social ?? []).join("\n")}
                onChange={(e) => setOrg({ social: e.target.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) })}
              />
            </Field>
          </>
        ) : null}

        {tab === "snippets" ? (
          <SnippetsEditor snippets={styles.snippets ?? []} onChange={(next) => commit({ snippets: next })} />
        ) : null}

        {tab === "colors" ? (
          <>
            <p className="text-muted-foreground text-[11px] leading-snug">{T.colorsHint}</p>
            <Field label={T.savedColors}>
              {saved.colors.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {saved.colors.map((c) => (
                    <span key={c} className="flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]">
                      <span className="size-4 rounded-sm border" style={{ backgroundColor: c }} />
                      <span dir="ltr">{c}</span>
                      <button type="button" aria-label={`${T.remove} ${c}`} className="text-muted-foreground hover:text-destructive" onClick={() => commit({ saved: { ...saved, colors: saved.colors.filter((x) => x !== c) } })}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-[11px]">{T.colorsEmpty}</p>
              )}
            </Field>
            <Field label={T.savedGradients}>
              {saved.gradients.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {saved.gradients.map((g) => {
                    const [a, b] = g.split(" ")
                    return (
                      <span key={g} className="flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]">
                        <span className="h-4 w-8 rounded-sm border" style={{ background: `linear-gradient(90deg, ${a}, ${b})` }} />
                        <button type="button" aria-label={`${T.remove} ${g}`} className="text-muted-foreground hover:text-destructive" onClick={() => commit({ saved: { ...saved, gradients: saved.gradients.filter((x) => x !== g) } })}>
                          ×
                        </button>
                      </span>
                    )
                  })}
                </div>
              ) : null}
            </Field>
          </>
        ) : null}
      </div>
    </aside>
  )
}
