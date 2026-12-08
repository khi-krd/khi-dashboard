"use client"

import { useEffect, useState } from "react"
import type { Editor } from "@tiptap/react"

import { NS } from "@/components/about/about-strings"
import { insertFloatingTextBox, insertFloatingTextBoxAt } from "@/components/about/rich-page/float"

const F = NS.richPage.float

/**
 * "Add text box" placement mode (like Word's "Draw Text Box"): after pressing the toolbar button, a
 * click puts a text box exactly there and a drag draws its width — anywhere on the page: over the text,
 * in a free section, or on the white space beside it. Enter places it in the middle of the screen;
 * Esc (or pressing the button again) cancels.
 */
export function TextBoxPlacer({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [band, setBand] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

  useEffect(() => {
    const view = editor.view
    const stage = document.querySelector<HTMLElement>(".rc-stage")
    let start: { x: number; y: number } | null = null
    const inStage = (t: EventTarget | null) => !!stage && t instanceof Node && stage.contains(t)
    document.documentElement.classList.add("rc-placing")

    const down = (e: PointerEvent) => {
      if (!inStage(e.target) || e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      start = { x: e.clientX, y: e.clientY }
      setBand({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY })
    }
    const move = (e: PointerEvent) => {
      if (start) setBand({ x0: start.x, y0: start.y, x1: e.clientX, y1: e.clientY })
    }
    const up = (e: PointerEvent) => {
      if (!start) return
      const s = start
      start = null
      setBand(null)
      const w = Math.abs(e.clientX - s.x)
      if (w > 24) insertFloatingTextBoxAt(view, { left: Math.min(s.x, e.clientX), top: Math.min(s.y, e.clientY), width: w })
      else insertFloatingTextBoxAt(view, { left: s.x, top: s.y })
      onDone()
    }
    // ProseMirror must not move the caret or select anything while placing.
    const swallow = (e: Event) => {
      if (inStage(e.target)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        onDone()
      } else if (e.key === "Enter" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        e.stopPropagation()
        insertFloatingTextBox(view)
        onDone()
      }
    }
    window.addEventListener("pointerdown", down, true)
    window.addEventListener("pointermove", move, true)
    window.addEventListener("pointerup", up, true)
    window.addEventListener("mousedown", swallow, true)
    window.addEventListener("click", swallow, true)
    window.addEventListener("keydown", key, true)
    return () => {
      document.documentElement.classList.remove("rc-placing")
      window.removeEventListener("pointerdown", down, true)
      window.removeEventListener("pointermove", move, true)
      window.removeEventListener("pointerup", up, true)
      window.removeEventListener("mousedown", swallow, true)
      window.removeEventListener("click", swallow, true)
      window.removeEventListener("keydown", key, true)
    }
  }, [editor, onDone])

  return (
    <>
      <div
        role="status"
        className="bg-foreground text-background pointer-events-none fixed inset-x-0 top-24 z-[75] mx-auto w-fit max-w-[92vw] rounded-full px-4 py-1.5 text-center text-xs font-medium shadow-lg"
      >
        {F.placeHint}
      </div>
      {band ? (
        <div
          className="rc-place-band"
          style={{
            left: Math.min(band.x0, band.x1),
            top: Math.min(band.y0, band.y1),
            width: Math.abs(band.x1 - band.x0),
            height: Math.max(8, Math.abs(band.y1 - band.y0)),
          }}
        />
      ) : null}
    </>
  )
}
