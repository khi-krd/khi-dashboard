"use client"

import { useCallback, useRef, useState } from "react"

import { NS } from "@/components/about/about-strings"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.crop

const RATIOS = [
  { id: "free", label: S.free, v: null as number | null },
  { id: "1:1", label: "1:1", v: 1 },
  { id: "4:3", label: "4:3", v: 4 / 3 },
  { id: "16:9", label: "16:9", v: 16 / 9 },
  { id: "3:4", label: "3:4", v: 3 / 4 },
]

type Rect = { x: number; y: number; w: number; h: number }
type Pt = { x: number; y: number }

/** Pointer-drag crop over the displayed image; Apply produces a File. */
export function CropDialog({
  src,
  open,
  onOpenChange,
  onDone,
}: {
  src: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (file: File) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted per opening, so the drag state resets itself. */}
      {open ? (
        <CropBody src={src} onDone={onDone} onCancel={() => onOpenChange(false)} />
      ) : null}
    </Dialog>
  )
}

function CropBody({
  src,
  onDone,
  onCancel,
}: {
  src: string
  onDone: (file: File) => void
  onCancel: () => void
}) {
  const imgRef = useRef<HTMLImageElement>(null)
  const [ratio, setRatio] = useState<number | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const drag = useRef<{ start: Pt; rect: Rect | null } | null>(null)
  const [busy, setBusy] = useState(false)

  const toLocal = (e: React.PointerEvent): Pt => {
    const r = imgRef.current!.getBoundingClientRect()
    return {
      x: Math.min(r.width, Math.max(0, e.clientX - r.left)),
      y: Math.min(r.height, Math.max(0, e.clientY - r.top)),
    }
  }

  const onDown = (e: React.PointerEvent) => {
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const p = toLocal(e)
    drag.current = { start: p, rect: null }
    setRect({ x: p.x, y: p.y, w: 0, h: 0 })
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = toLocal(e)
    let w = Math.abs(p.x - d.start.x)
    let h = Math.abs(p.y - d.start.y)
    if (ratio) {
      // Grow the larger axis, keep the ratio.
      if (w / Math.max(h, 1) > ratio) w = h * ratio
      else h = w / ratio
    }
    const x = p.x < d.start.x ? d.start.x - w : d.start.x
    const y = p.y < d.start.y ? d.start.y - h : d.start.y
    setRect({ x, y, w, h })
  }
  const onUp = () => (drag.current = null)

  const apply = useCallback(async () => {
    const img = imgRef.current
    if (!img || !rect || rect.w < 8 || rect.h < 8) return
    setBusy(true)
    try {
      const disp = img.getBoundingClientRect()
      const sx = img.naturalWidth / disp.width
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(rect.w * sx)
      canvas.height = Math.round(rect.h * sx)
      const ctx = canvas.getContext("2d")!
      ctx.drawImage(
        img,
        rect.x * sx,
        rect.y * sx,
        rect.w * sx,
        rect.h * sx,
        0,
        0,
        canvas.width,
        canvas.height,
      )
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, "image/png"),
      )
      if (!blob) throw new Error("crop failed")
      const name = src.split("/").pop()?.replace(/\.[a-z]+$/i, "") || "image"
      onDone(new File([blob], `${name}-crop.png`, { type: "image/png" }))
    } finally {
      setBusy(false)
    }
  }, [rect, src, onDone])

  return (
      <DialogContent dir={UI_DIR} className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{S.title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap gap-1">
          {RATIOS.map((r) => (
            <Button
              key={r.id}
              type="button"
              size="sm"
              variant={ratio === r.v ? "default" : "outline"}
              onClick={() => setRatio(r.v)}
            >
              {r.label}
            </Button>
          ))}
        </div>
        <div className="relative mx-auto max-h-[60vh] w-fit max-w-full select-none overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element -- crop source preview; proxied same-origin so the canvas isn't tainted */}
          <img
            ref={imgRef}
            src={`/api-proxy/api/v1/media/proxy?url=${encodeURIComponent(src)}`}
            alt=""
            draggable={false}
            className="max-h-[60vh] max-w-full touch-none"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          />
          {rect ? (
            <div
              className="border-primary pointer-events-none absolute border-2 bg-white/20"
              style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
            />
          ) : null}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            {S.cancel}
          </Button>
          <Button type="button" disabled={busy || !rect || rect.w < 8} onClick={() => void apply()}>
            {S.apply}
          </Button>
        </DialogFooter>
      </DialogContent>
  )
}
