"use client"

import { useState } from "react"
import {
  ArrowPathIcon,
  ClockIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import {
  LANG_DIR,
  RichPagePreview,
  type RichLang,
} from "@/components/about/rich-page/frame"
import { formatServerTime } from "@/components/about/rich-page/server-time"
import { Button } from "@/components/ui/button"
import {
  useAboutRichVersion,
  useAboutRichVersions,
  useRestoreAboutRichVersion,
} from "@/hooks/useAbout"
import { toastApiError } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { AboutRichDraft, AboutRichVersionKind } from "@/types/about"

const S = NS.richPage.versions

const versionTime = formatServerTime

const KIND_STYLE: Record<AboutRichVersionKind, string> = {
  SAVE: "border-sky-500/40 text-sky-700 dark:text-sky-400",
  AUTOSAVE: "text-muted-foreground",
  PUBLISH: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
  UNPUBLISH: "border-rose-500/40 text-rose-700 dark:text-rose-400",
  RESTORE: "border-amber-500/40 text-amber-700 dark:text-amber-400",
  DISCARD: "border-dashed text-muted-foreground",
  BASELINE: "border-violet-500/40 text-violet-700 dark:text-violet-400",
}

const KIND_LABEL: Record<AboutRichVersionKind, string> = {
  SAVE: S.kindSave,
  AUTOSAVE: S.kindAutosave,
  PUBLISH: S.kindPublish,
  UNPUBLISH: S.kindUnpublish,
  RESTORE: S.kindRestore,
  DISCARD: S.kindDiscard,
  BASELINE: S.kindBaseline,
}

/**
 * Version history drawer for the rich-page designer.
 *
 * Lists every snapshot the backend recorded (append-only). Selecting one
 * previews that exact document; "بەراورد" puts it next to the current draft;
 * restore copies it into the draft (the website changes only on publish) and
 * records a new RESTORE version.
 */
export function VersionsPanel({
  aboutId,
  lang,
  currentHtml,
  beforeRestore,
  onClose,
  onRestored,
}: {
  aboutId: number
  lang: RichLang
  currentHtml: string
  /** Saves pending edits first so the replaced draft is in the history; false = stop. */
  beforeRestore: () => Promise<boolean>
  onClose: () => void
  /** Called with the new draft so the designer re-seeds its editors. */
  onRestored: (draft: AboutRichDraft) => void
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [compare, setCompare] = useState(false)
  const versions = useAboutRichVersions(aboutId)
  const selected = useAboutRichVersion(aboutId, selectedId)
  const restoreMut = useRestoreAboutRichVersion(aboutId)

  const selectedBody =
    (lang === "ckb"
      ? selected.data?.richBodyCkb
      : selected.data?.richBodyKmr) ?? ""

  const restore = async () => {
    if (!selectedId || !window.confirm(S.restoreConfirm)) return
    if (!(await beforeRestore())) {
      toast.error(NS.richPage.designer.saveFailed)
      return
    }
    restoreMut.mutate(selectedId, {
      onSuccess: (draft) => {
        toast(S.restored)
        onRestored(draft)
      },
      onError: (err) => toastApiError(err, S.restoreFailed),
    })
  }

  return (
    <div
      className="bg-background fixed inset-y-0 end-0 z-[60] flex w-full max-w-md flex-col border-s shadow-xl"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={S.title}
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <ClockIcon className="text-muted-foreground size-5" />
        <h2 className="text-sm font-semibold">{S.title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={NS.richPage.designer.close}
          className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1"
        >
          <XMarkIcon className="size-5" />
        </button>
      </header>

      <p className="text-muted-foreground border-b px-4 py-2 text-xs">{S.hint}</p>

      <div className="max-h-64 overflow-auto border-b">
        {versions.isLoading ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            {S.loading}
          </p>
        ) : !versions.data?.length ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            {S.empty}
          </p>
        ) : (
          versions.data.map((v, i) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setSelectedId(v.id)}
              aria-pressed={selectedId === v.id}
              className={cn(
                "hover:bg-muted/60 flex w-full items-center gap-2 px-4 py-2 text-start",
                selectedId === v.id && "bg-muted",
              )}
            >
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px]",
                  KIND_STYLE[v.kind] ?? "",
                )}
              >
                {KIND_LABEL[v.kind] ?? v.kind}
              </span>
              <span className="text-xs">
                {versionTime(v.createdAt)}
              </span>
              <span className="text-muted-foreground text-[11px]">
                {v.createdBy || S.byUnknown}
              </span>
              {v.richPublished ? (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  ● {S.publishedMark}
                </span>
              ) : null}
              {i === 0 ? (
                <span className="text-muted-foreground ms-auto text-[10px]">
                  {S.current}
                </span>
              ) : null}
            </button>
          ))
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {!selectedId ? (
          <p className="text-muted-foreground px-4 py-10 text-center text-sm">
            {S.selectHint}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b px-4 py-2">
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={compare}
                  onChange={(e) => setCompare(e.target.checked)}
                />
                {S.compare}
              </label>
              <Button
                type="button"
                size="sm"
                className="ms-auto"
                disabled={restoreMut.isPending || !selected.data}
                onClick={() => void restore()}
              >
                <ArrowPathIcon className="size-4" />
                {restoreMut.isPending ? "…" : S.restore}
              </Button>
            </div>
            <div
              className={cn(
                "grid min-h-0 flex-1 overflow-auto",
                compare && "grid-cols-2 divide-x",
              )}
            >
              {compare ? (
                <div className="rc-stage overflow-auto p-3">
                  <p className="text-muted-foreground sticky top-0 mb-2 text-center text-[11px]">
                    {S.current}
                  </p>
                  <RichPagePreview
                    html={currentHtml}
                    lang={lang}
                    device="desktop"
                  />
                </div>
              ) : null}
              <div className="rc-stage overflow-auto p-3">
                {compare ? (
                  <p className="text-muted-foreground sticky top-0 mb-2 text-center text-[11px]">
                    {versionTime(selected.data?.createdAt)}
                  </p>
                ) : null}
                {selected.data ? (
                  <div dir={LANG_DIR[lang]} lang={lang}>
                    <RichPagePreview
                      html={selectedBody}
                      lang={lang}
                      device="desktop"
                    />
                  </div>
                ) : (
                  <p className="text-muted-foreground px-4 py-10 text-center text-sm">
                    {S.loading}
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
