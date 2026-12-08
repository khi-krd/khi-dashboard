"use client"

import { useState } from "react"
import { ArrowDownTrayIcon, ArrowUpTrayIcon, XMarkIcon } from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatUiDigits as formatCkbDigits } from "@/components/about/rich-page/ui-lang"
import { type PageExport, parseExport, summarizeDocument } from "@/lib/rich-page-export"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const T = NS.richPage.pageIo

/** Plain file download from the browser (nothing is uploaded anywhere). */
export function downloadText(filename: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const stamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

export function PageIoMenu({
  onExport,
  onPicked,
}: {
  onExport: () => void
  /** The parsed file, ready for the preview dialog. */
  onPicked: (data: PageExport) => void
}) {
  const pick = () => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "application/json,.json"
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      const parsed = parseExport(await file.text())
      if (!parsed.ok) toast.error(T.errors[parsed.reason])
      else onPicked(parsed.data)
    }
    input.click()
  }
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="outline" size="icon" aria-label={T.menu} title={T.menu} />}>
        <ArrowDownTrayIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent dir={UI_DIR} align="end" className="w-64 gap-1 p-1.5">
        <button type="button" onClick={onExport} className="hover:bg-accent flex items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs">
          <ArrowDownTrayIcon className="size-4" />
          {T.export}
        </button>
        <button type="button" onClick={pick} className="hover:bg-accent flex items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs">
          <ArrowUpTrayIcon className="size-4" />
          {T.import}
        </button>
      </PopoverContent>
    </Popover>
  )
}

export function ImportDialog({
  data,
  current,
  onConfirm,
  onClose,
}: {
  data: PageExport
  current: { ckb: string; ku: string }
  onConfirm: () => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const rows = (["ckb", "ku"] as const).map((l) => ({
    lang: l === "ckb" ? NS.lang.ckb : NS.lang.kmr,
    now: summarizeDocument(current[l]),
    next: summarizeDocument(data[l]),
  }))
  const n = (v: number) => formatCkbDigits(v)
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={T.importTitle} dir={UI_DIR}>
      <div className="bg-background w-full max-w-lg rounded-xl border p-5 shadow-2xl">
        <header className="mb-2 flex items-center">
          <h2 className="text-base font-semibold">{T.importTitle}</h2>
          <button type="button" onClick={onClose} aria-label={T.cancel} className="hover:bg-muted ms-auto rounded-md p-1">
            <XMarkIcon className="size-5" />
          </button>
        </header>
        <p className="text-muted-foreground mb-3 text-xs leading-relaxed">{T.importHint}</p>
        {data.exportedAt ? <p className="text-muted-foreground mb-2 text-[11px]">{T.exportedAt(new Date(data.exportedAt).toLocaleString())}</p> : null}
        <table className="mb-3 w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b text-start">
              <th className="py-1 text-start font-medium" />
              <th className="py-1 text-start font-medium">{T.current}</th>
              <th className="py-1 text-start font-medium">{T.incoming}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.lang} className="border-b align-top">
                <th className="py-1.5 text-start font-medium">{r.lang}</th>
                <td className="py-1.5">{`${n(r.now.sections)} ${T.sections} · ${n(r.now.words)} ${T.words} · ${n(r.now.images)} ${T.images} · ${n(r.now.tables)} ${T.tables}`}</td>
                <td className="py-1.5 font-medium">{`${n(r.next.sections)} ${T.sections} · ${n(r.next.words)} ${T.words} · ${n(r.next.images)} ${T.images} · ${n(r.next.tables)} ${T.tables}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-muted-foreground mb-4 text-[11px]">{T.media(n(data.media.length))}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {T.cancel}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              onConfirm()
            }}
          >
            {T.confirm}
          </Button>
        </div>
      </div>
    </div>
  )
}
