"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import {
  ComputerDesktopIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  EyeIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { missingAltCount } from "@/components/about/rich-page/alt"
import type { Device, RichLang } from "@/components/about/rich-page/frame"
import { Button } from "@/components/ui/button"
import {
  useAboutRichDraft,
  usePublishAboutRichDraft,
  useUnpublishAboutRich,
} from "@/hooks/useAbout"
import { isRichPageEmpty } from "@/lib/rich-page/text"
import { toastApiError } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { AboutDto } from "@/types/about"

const S = NS.richPage

// TipTap + the designer load only when someone opens it.
const RichPageDesigner = dynamic(
  () => import("@/components/about/rich-page/designer").then((m) => m.RichPageDesigner),
  { ssr: false },
)
const RichPagePreview = dynamic(
  () => import("@/components/about/rich-page/frame").then((m) => m.RichPagePreview),
  { ssr: false, loading: () => <div className="bg-muted h-96 animate-pulse rounded-lg" /> },
)

const richOf = (about: AboutDto, lang: RichLang) =>
  (lang === "ckb" ? about.ckbContent?.richBody : about.kmrContent?.richBody) ?? ""

function StatusPill({ published }: { published: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        published
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : "text-muted-foreground",
      )}
    >
      {published ? S.published : S.notPublished}
    </span>
  )
}

/** Edit-mode card: status, publish / unpublish of the draft, designer + preview launchers. */
export function AboutRichPageCard({
  aboutDto,
  onSaved,
}: {
  aboutDto: AboutDto
  onSaved: () => void
}) {
  const [designer, setDesigner] = useState<null | "edit" | "preview">(null)
  const aboutId = aboutDto.id ?? 0
  const draft = useAboutRichDraft(aboutId, !designer)
  const publishMut = usePublishAboutRichDraft(aboutId)
  const unpublishMut = useUnpublishAboutRich(aboutId)
  const published = draft.data?.richPublished ?? !!aboutDto.richPublished
  const unpublishedChanges = !!draft.data?.unpublishedChanges
  const busy = publishMut.isPending || unpublishMut.isPending

  const publish = () => {
    const d = draft.data
    if (!d) return
    if (missingAltCount(d.richBodyCkb) + missingAltCount(d.richBodyKmr) > 0) {
      // The designer selects the first picture that needs a description.
      toast.error(S.designer.altMissing("…"))
      setDesigner("edit")
      return
    }
    if (!window.confirm(S.designer.publishConfirm)) return
    publishMut.mutate({ baseRevision: d.revision }, {
      onSuccess: () => {
        toast(S.designer.published)
        onSaved()
      },
      onError: (err) => toastApiError(err, S.designer.publishFailed),
    })
  }

  const unpublish = () => {
    if (!window.confirm(S.unpublishConfirm)) return
    unpublishMut.mutate(undefined, {
      onSuccess: () => {
        toast(S.unpublishedToast)
        onSaved()
      },
      onError: (err) => toastApiError(err, S.designer.saveFailed),
    })
  }

  return (
    <section className="border-primary/30 bg-card rounded-xl border-2 p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">{S.cardTitle}</h3>
            <StatusPill published={published} />
          </div>
          <p className="text-muted-foreground max-w-xl text-sm">{S.cardHint}</p>
          <p className="text-muted-foreground text-xs">
            {published ? S.publishedHint : S.notPublishedHint} {S.draftHint}
          </p>
          {published && unpublishedChanges ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">{S.unpublishedChangesHint}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setDesigner("edit")}>
            <PencilSquareIcon className="size-4" />
            {S.open}
          </Button>
          <Button type="button" variant="outline" onClick={() => setDesigner("preview")}>
            <EyeIcon className="size-4" />
            {S.designer.preview}
          </Button>
          {!published || unpublishedChanges ? (
            <Button type="button" variant="secondary" disabled={busy || !draft.data} onClick={publish}>
              {published ? S.publishDraft : S.publish}
            </Button>
          ) : null}
          {published ? (
            <Button type="button" variant="outline" disabled={busy} onClick={unpublish}>
              {S.unpublish}
            </Button>
          ) : null}
        </div>
      </div>
      {designer ? (
        <RichPageDesigner
          about={aboutDto}
          initialMode={designer}
          onClose={() => {
            setDesigner(null)
            void draft.refetch()
            onSaved()
          }}
        />
      ) : null}
    </section>
  )
}

/** View-mode panel: the stored page in a device frame, per language. */
export function AboutRichPagePreviewPanel({ about }: { about: AboutDto }) {
  const [lang, setLang] = useState<RichLang>("ckb")
  const [device, setDevice] = useState<Device>("tablet")
  const html = richOf(about, lang)
  const other: RichLang = lang === "ckb" ? "ku" : "ckb"
  // Same fallback as the website: an empty language shows the other one.
  const shown = isRichPageEmpty(html) ? richOf(about, other) : html
  const shownLang = isRichPageEmpty(html) ? other : lang
  if (isRichPageEmpty(richOf(about, "ckb")) && isRichPageEmpty(richOf(about, "ku"))) return null

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">{S.cardTitle}</h2>
          <StatusPill published={!!about.richPublished} />
        </div>
        <div className="flex gap-2">
          <div className="bg-muted inline-flex rounded-lg p-[3px]">
            {(["ckb", "ku"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                className={cn("rounded-md px-2.5 py-1 text-xs", lang === l ? "bg-background shadow-sm" : "text-foreground/60")}
              >
                {l === "ckb" ? NS.lang.ckb : NS.lang.kmr}
              </button>
            ))}
          </div>
          <div className="bg-muted inline-flex rounded-lg p-[3px]">
            {(
              [
                ["desktop", ComputerDesktopIcon, S.designer.desktop],
                ["tablet", DeviceTabletIcon, S.designer.tablet],
                ["mobile", DevicePhoneMobileIcon, S.designer.mobile],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={device === id}
                onClick={() => setDevice(id)}
                className={cn("rounded-md px-2 py-1", device === id ? "bg-background shadow-sm" : "text-foreground/60")}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </div>
      </div>
      {shownLang !== lang ? <p className="text-muted-foreground text-xs">{S.empty}</p> : null}
      <div className="bg-muted/40 max-h-[80vh] overflow-auto rounded-lg border p-3">
        <RichPagePreview html={shown} lang={shownLang} device={device} />
      </div>
    </section>
  )
}
