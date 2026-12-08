"use client"

import { useEffect, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection } from "@tiptap/pm/state"
import { MapPinIcon, TrashIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  encodeHotspots,
  HOTSPOT_MAX,
  HOTSPOT_TEXT_MAX,
  HOTSPOT_TITLE_MAX,
  normalizeHotspots,
  type Hotspot,
} from "@/lib/rich-page/hotspots"
import { hotspotsOf, isSafeHref } from "@/lib/rich-page/schema"
import { cn } from "@/lib/utils"

const S = NS.richPage.hotspots

const round1 = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10
const field = "border-input bg-background focus-visible:ring-ring w-full rounded-md border px-2 py-1.5 text-sm outline-none focus-visible:ring-2"

/**
 * Image hotspots (spec §16.3): click the picture to drop a point, drag a point to move it (arrow keys
 * nudge it), and give each one a title, a short text and an optional link. Visitors get a small popup
 * when they tap a point. One transaction on "Apply" — one undo step.
 */
export function HotspotsDialog({ editor, pos, onClose }: { editor: Editor; pos: number; onClose: () => void }) {
  const node = editor.state.doc.nodeAt(pos)
  const [list, setList] = useState<Hotspot[]>(() => (node ? hotspotsOf(node.attrs) : []))
  const [sel, setSel] = useState<number | null>(list.length ? 0 : null)
  const stage = useRef<HTMLDivElement>(null)
  // The editor's floating toolbars sit above dialogs: keep them out of the way while this one is open.
  useEffect(() => {
    document.documentElement.classList.add("rc-dialog-open")
    return () => document.documentElement.classList.remove("rc-dialog-open")
  }, [])
  if (!node || node.type.name !== "pageImage") return null
  const src = String(node.attrs.src ?? "")

  const patch = (i: number, p: Partial<Hotspot>) => setList((l) => l.map((h, k) => (k === i ? { ...h, ...p } : h)))
  const at = (e: { clientX: number; clientY: number }) => {
    const r = stage.current?.getBoundingClientRect()
    if (!r || !r.width || !r.height) return null
    return { x: round1(((e.clientX - r.left) / r.width) * 100), y: round1(((e.clientY - r.top) / r.height) * 100) }
  }
  const add = (e: React.MouseEvent) => {
    if (list.length >= HOTSPOT_MAX) return
    const p = at(e)
    if (!p) return
    setList((l) => [...l, { ...p, title: "", text: "", href: "" }])
    setSel(list.length)
  }
  const drag = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setSel(i)
    const move = (ev: PointerEvent) => {
      const p = at(ev)
      if (p) patch(i, p)
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up, { once: true })
  }
  const nudge = (i: number) => (e: React.KeyboardEvent) => {
    const d = e.shiftKey ? 5 : 1
    const by = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key]
    if (!by) return
    e.preventDefault()
    patch(i, { x: round1(list[i].x + by[0]), y: round1(list[i].y + by[1]) })
  }
  const remove = (i: number) => {
    setList((l) => l.filter((_, k) => k !== i))
    setSel(null)
  }
  const apply = () => {
    // Points with neither a title nor a text, and unsafe links, are dropped by the same rules the site uses.
    const hs = encodeHotspots(normalizeHotspots(list, isSafeHref))
    const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, hs })
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    editor.view.focus()
    onClose()
  }
  const cur = sel != null ? list[sel] : null

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir={UI_DIR} className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{S.title}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-xs leading-relaxed">{S.hint}</p>
        <div className="grid max-h-[68vh] gap-4 overflow-y-auto md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="bg-muted/40 flex items-start justify-center rounded-lg border p-2">
            <div ref={stage} className="relative inline-block max-w-full cursor-crosshair select-none" onClick={add} dir="ltr">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" draggable={false} className="block max-h-[60vh] max-w-full rounded" />
              {list.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  title={S.marker}
                  aria-label={`${S.point(i + 1)}: ${h.title || h.text}`}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={drag(i)}
                  onKeyDown={nudge(i)}
                  onFocus={() => setSel(i)}
                  className={cn(
                    "absolute grid size-7 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full border-2 border-white text-xs font-bold text-white shadow-lg touch-none",
                    sel === i ? "bg-orange-600 ring-2 ring-orange-300" : "bg-emerald-700",
                  )}
                  style={{ left: `${h.x}%`, top: `${h.y}%` }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {list.length === 0 ? (
                <p className="text-muted-foreground text-xs">{S.empty}</p>
              ) : (
                list.map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSel(i)}
                    className={cn(
                      "flex max-w-[11rem] items-center gap-1 truncate rounded-full border px-2 py-0.5 text-xs",
                      sel === i && "border-primary bg-primary/10 font-semibold",
                      !h.title && !h.text && "border-destructive text-destructive",
                    )}
                  >
                    <MapPinIcon className="size-3.5 shrink-0" />
                    <span className="truncate">{h.title || h.text || S.point(i + 1)}</span>
                  </button>
                ))
              )}
              <span className="text-muted-foreground ms-auto text-[11px]">
                {S.count(list.length)} · {S.max(HOTSPOT_MAX)}
              </span>
            </div>

            {cur && sel != null ? (
              <div className="flex flex-col gap-2 rounded-lg border p-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-muted-foreground">{S.pointTitle}</span>
                  <input
                    className={field}
                    maxLength={HOTSPOT_TITLE_MAX}
                    value={cur.title}
                    onChange={(e) => patch(sel, { title: e.target.value })}
                    autoFocus
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-muted-foreground">{S.pointText}</span>
                  <textarea
                    className={cn(field, "min-h-20 resize-y")}
                    maxLength={HOTSPOT_TEXT_MAX}
                    value={cur.text}
                    onChange={(e) => patch(sel, { text: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-muted-foreground">{S.pointLink}</span>
                  <input
                    className={field}
                    dir="ltr"
                    placeholder="https://… / /services"
                    value={cur.href}
                    onChange={(e) => patch(sel, { href: e.target.value })}
                  />
                </label>
                {cur.href && !isSafeHref(cur.href) ? <p className="text-destructive text-[11px]">{S.badLink}</p> : null}
                {!cur.title && !cur.text ? <p className="text-destructive text-[11px]">{S.needsText}</p> : null}
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => remove(sel)}>
                  <TrashIcon className="me-1 size-4" />
                  {S.remove}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {list.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" className="me-auto" onClick={() => { setList([]); setSel(null) }}>
              {S.clearAll}
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={onClose}>
            {S.cancel}
          </Button>
          <Button type="button" onClick={apply}>
            {S.apply}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
