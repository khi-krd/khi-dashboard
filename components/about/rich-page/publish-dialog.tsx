"use client"

import { useEffect, useMemo, useState } from "react"
import type { Editor } from "@tiptap/react"
import { XMarkIcon } from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { collectIssues, issueMessage, SEV_ICON } from "@/components/about/rich-page/editor-aids"
import type { RichLang } from "@/components/about/rich-page/frame"
import { Button } from "@/components/ui/button"
import { formatUiDigits as formatCkbDigits } from "@/components/about/rich-page/ui-lang"
import { siteOrigin } from "@/lib/site-origin"
import type { Issue } from "@/lib/rich-page-checker"
import { formatSiteTime, isoToSiteInput, nowSiteInput, SITE_TIMEZONE, siteInputToIso } from "@/lib/site-time"
import { toastApiError } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { AboutPreviewLink, AboutRichDraft } from "@/types/about"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.publishDialog
const LANG_LABEL: Record<RichLang, string> = { ckb: NS.lang.ckb, ku: NS.lang.kmr }
const SHOWN = 8

type Found = Issue & { lang: RichLang }

export type PublishDialogProps = {
  meta: AboutRichDraft
  editors: Record<RichLang, Editor | null>
  dirty: boolean
  /** The site already shows exactly this draft: nothing to publish now. */
  upToDate: boolean
  busy: boolean
  onClose: () => void
  /** Saves first when needed, then publishes. The dialog has already confirmed. */
  onPublish: () => Promise<boolean>
  onSchedule: (isoOrNull: string | null) => Promise<void>
  onCreateLink: (hours: number) => Promise<AboutPreviewLink>
  onCancelLink: () => Promise<void>
  /** Close the dialog and select the finding in its language's editor. */
  onJump: (lang: RichLang, pos: number) => void
}

/**
 * "Publish & share" (spec §16.8): the pre-publish checklist, publish now or at
 * a chosen site time, and the secret preview link of the draft. Nothing here
 * changes the page by itself — every button is a deliberate act.
 */
export function PublishDialog({ meta, editors, dirty, upToDate, busy, onClose, onPublish, onSchedule, onCreateLink, onCancelLink, onJump }: PublishDialogProps) {
  const found = useMemo<Found[]>(() => {
    const all: Found[] = []
    for (const lang of ["ckb", "ku"] as RichLang[]) {
      const ed = editors[lang]
      if (!ed || ed.isDestroyed) continue
      for (const i of collectIssues(ed)) all.push({ ...i, lang })
    }
    return all
  }, [editors])
  const blocking = found.filter((i) => i.kind === "altMissing").length
  const notes = found.filter((i) => i.severity !== "info")

  const [when, setWhen] = useState(() => (meta.scheduledAt ? isoToSiteInput(meta.scheduledAt) : ""))
  const [hours, setHours] = useState("24")
  const [link, setLink] = useState<AboutPreviewLink | null>(null)
  const [working, setWorking] = useState<null | "publish" | "schedule" | "link">(null)
  const [copied, setCopied] = useState<RichLang | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const publish = async () => {
    if (!window.confirm(NS.richPage.designer.publishConfirm)) return
    setWorking("publish")
    try {
      if (await onPublish()) onClose()
    } finally {
      setWorking(null)
    }
  }

  const schedule = async () => {
    const iso = siteInputToIso(when)
    if (!iso || new Date(iso).getTime() < Date.now() + 60_000) {
      toast.error(S.schedulePast)
      return
    }
    setWorking("schedule")
    try {
      await onSchedule(iso)
      toast(S.scheduleDone)
    } catch (err) {
      toastApiError(err, S.scheduleFailed)
    } finally {
      setWorking(null)
    }
  }

  const cancelSchedule = async () => {
    setWorking("schedule")
    try {
      await onSchedule(null)
      setWhen("")
      toast(S.scheduleCancelled)
    } catch (err) {
      toastApiError(err, S.scheduleFailed)
    } finally {
      setWorking(null)
    }
  }

  const createLink = async () => {
    setWorking("link")
    try {
      setLink(await onCreateLink(Number(hours)))
    } catch (err) {
      toastApiError(err, S.previewFailed)
    } finally {
      setWorking(null)
    }
  }

  const cancelLink = async () => {
    setWorking("link")
    try {
      await onCancelLink()
      setLink(null)
      toast(S.previewCancelled)
    } catch (err) {
      toastApiError(err, S.previewFailed)
    } finally {
      setWorking(null)
    }
  }

  const urlFor = (lang: RichLang) => (link ? `${siteOrigin()}/${lang}/about/preview/${link.token}` : "")
  const copy = async (lang: RichLang) => {
    try {
      await navigator.clipboard.writeText(urlFor(lang))
      setCopied(lang)
      toast(S.copied)
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      // Clipboard blocked: the address is selectable in the box.
    }
  }

  const disabled = busy || working !== null

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={S.title} dir={UI_DIR} onClick={onClose}>
      <div className="bg-background flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2 border-b px-5 py-3">
          <h2 className="text-base font-semibold">{S.title}</h2>
          <button type="button" onClick={onClose} aria-label={S.close} title={S.close} className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1">
            <XMarkIcon className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-auto px-5 py-4">
          {/* 1 — Pre-publish checklist */}
          <section aria-labelledby="pd-check">
            <h3 id="pd-check" className="mb-2 text-sm font-semibold">
              {S.checkTitle}
            </h3>
            {notes.length === 0 && blocking === 0 ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">{S.checkClean}</p>
            ) : (
              <>
                <p className="text-muted-foreground mb-2 text-xs">{S.checkSome(formatCkbDigits(found.length))}</p>
                <ul className="divide-y rounded-lg border">
                  {found.slice(0, SHOWN).map((i, idx) => (
                    <li key={`${i.lang}-${i.kind}-${i.pos}-${idx}`}>
                      <button type="button" onClick={() => onJump(i.lang, i.pos)} title={S.go} className="hover:bg-accent flex w-full items-start gap-2 px-3 py-2 text-start text-xs">
                        {SEV_ICON[i.severity]}
                        <span className="flex-1 leading-snug">{issueMessage(i)}</span>
                        <span className="text-muted-foreground bg-muted rounded px-1.5 text-[10px]">{LANG_LABEL[i.lang]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {found.length > SHOWN ? <p className="text-muted-foreground mt-1 text-xs">{S.more(formatCkbDigits(found.length - SHOWN))}</p> : null}
              </>
            )}
            {blocking > 0 ? (
              <p role="alert" className="mt-2 text-xs font-medium text-red-700 dark:text-red-400">
                {S.altBlock}
              </p>
            ) : null}
          </section>

          {/* 2 — Publish now */}
          <section aria-labelledby="pd-now" className="space-y-2">
            <h3 id="pd-now" className="text-sm font-semibold">
              {S.publishNow}
            </h3>
            <p className="text-muted-foreground text-xs">
              {S.publishHint}
              {dirty ? ` ${S.savesFirst}` : ""}
            </p>
            <Button type="button" disabled={disabled || blocking > 0 || upToDate} onClick={() => void publish()}>
              {notes.length > 0 ? S.publishAnyway : S.publishNow}
            </Button>
            {upToDate ? <p className="text-muted-foreground text-xs">{NS.richPage.designer.sameAsSite}</p> : null}
          </section>

          {/* 3 — Schedule */}
          <section aria-labelledby="pd-sched" className="space-y-2 border-t pt-4">
            <h3 id="pd-sched" className="text-sm font-semibold">
              {S.scheduleTitle}
            </h3>
            <p className="text-muted-foreground text-xs">{S.scheduleHint(SITE_TIMEZONE)}</p>
            {meta.scheduledAt ? (
              <p className="rounded-md bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
                {S.scheduled(formatSiteTime(meta.scheduledAt))}
                {meta.scheduledBy ? ` · ${S.scheduledBy(meta.scheduledBy)}` : ""}
              </p>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">{S.scheduleAt}</span>
                <input
                  type="datetime-local"
                  dir="ltr"
                  value={when}
                  min={nowSiteInput()}
                  onChange={(e) => setWhen(e.target.value)}
                  className="bg-background h-9 rounded-md border px-2 text-sm"
                />
              </label>
              <Button type="button" variant="outline" disabled={disabled || blocking > 0 || !when} onClick={() => void schedule()}>
                {S.schedule}
              </Button>
              {meta.scheduledAt ? (
                <Button type="button" variant="ghost" disabled={disabled} onClick={() => void cancelSchedule()}>
                  {S.cancelSchedule}
                </Button>
              ) : null}
            </div>
          </section>

          {/* 4 — Secret preview link */}
          <section aria-labelledby="pd-prev" className="space-y-2 border-t pt-4">
            <h3 id="pd-prev" className="text-sm font-semibold">
              {S.previewTitle}
            </h3>
            <p className="text-muted-foreground text-xs">{S.previewHint}</p>
            {meta.previewActive && !link ? (
              <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                {S.previewActive(formatSiteTime(meta.previewExpiresAt))}
              </p>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-muted-foreground">{S.previewFor}</span>
                <select value={hours} onChange={(e) => setHours(e.target.value)} className="bg-background h-9 rounded-md border px-2 text-sm">
                  {Object.entries(S.hours).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="button" variant="outline" disabled={disabled} onClick={() => void createLink()}>
                {meta.previewActive || link ? S.previewNew : S.previewCreate}
              </Button>
              {meta.previewActive || link ? (
                <Button type="button" variant="ghost" disabled={disabled} onClick={() => void cancelLink()}>
                  {S.cancelPreview}
                </Button>
              ) : null}
            </div>
            {link ? (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">{S.previewShownOnce}</p>
                {(["ckb", "ku"] as RichLang[]).map((l) => (
                  <div key={l} className="flex items-center gap-2">
                    <input
                      readOnly
                      dir="ltr"
                      value={urlFor(l)}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label={LANG_LABEL[l]}
                      className="bg-muted h-8 min-w-0 flex-1 rounded-md border px-2 font-mono text-[11px]"
                    />
                    <Button type="button" size="sm" variant="outline" className={cn(copied === l && "text-emerald-700")} onClick={() => void copy(l)}>
                      {copied === l ? S.copied : l === "ckb" ? S.copyCkb : S.copyKu}
                    </Button>
                  </div>
                ))}
                <p className="text-muted-foreground text-[11px]">{S.previewActive(formatSiteTime(link.expiresAt))}</p>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  )
}
