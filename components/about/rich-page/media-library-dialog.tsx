"use client"

import { useEffect, useState } from "react"
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { toastApiError } from "@/lib/toast"
import { listMedia } from "@/services/mediaService"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.media

/**
 * The media library: every image already in storage, newest first, plus an
 * "upload new" tile that falls back to the caller's file picker.
 */
export function MediaLibraryDialog({
  open,
  onOpenChange,
  onUpload,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ask the caller to run its upload flow (file input → upload → insert). */
  onUpload: () => void
  /** Called with a stored image URL when the admin picks one. */
  onPick: (url: string) => void
}) {
  const [urls, setUrls] = useState<string[] | null>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    listMedia()
      .then((list) => {
        if (alive) setUrls(list)
      })
      .catch((err) => {
        toastApiError(err, S.uploadFailed)
        if (alive) setUrls([])
      })
    return () => {
      alive = false
    }
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={UI_DIR} className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{S.library}</DialogTitle>
        </DialogHeader>
        <div className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-5">
          <button
            type="button"
            className="border-border hover:border-primary flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs"
            onClick={onUpload}
          >
            <ArrowUpTrayIcon className="size-5" />
            {S.upload}
          </button>
          {urls === null ? (
            <p className="text-muted-foreground col-span-full py-8 text-center text-xs">
              {S.loading}
            </p>
          ) : urls.length === 0 ? (
            <p className="text-muted-foreground col-span-full py-8 text-center text-xs">
              {S.empty}
            </p>
          ) : (
            urls.map((u) => (
              <button
                key={u}
                type="button"
                className="border-border hover:border-primary focus-visible:ring-ring overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:outline-none"
                title={u.split("/").pop()}
                onClick={() => onPick(u)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- library thumbnail */}
                <img
                  src={u}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full object-cover"
                />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
