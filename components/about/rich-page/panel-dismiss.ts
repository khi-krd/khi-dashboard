"use client"

import { useEffect, useRef } from "react"

/** The side panels that are open, newest last: Esc closes only the one on top. */
const stack: symbol[] = []

/**
 * Side panels (page settings, history, text styles, page check, outline) used to stay open until their
 * own ✕ was pressed — covering the page while you worked. They now close like any popup:
 *
 * - Esc closes the newest panel (unless a dialog or menu above it wants the key first);
 * - a click on the page itself closes them all.
 *
 * Clicks on the designer's toolbars are left alone (their buttons toggle the panels), and so is
 * everything drawn above the panel — a dialog opened from it, a colour menu.
 *
 * Put the returned ref on the panel's root element. `outside: false` keeps only the Esc key (a panel
 * that is meant to be read next to the page, like the history's "compare with now").
 */
export function usePanelDismiss<T extends HTMLElement>(onClose: () => void, { outside = true }: { outside?: boolean } = {}) {
  const ref = useRef<T>(null)
  const close = useRef(onClose)
  const byClick = useRef(outside)
  useEffect(() => {
    close.current = onClose
    byClick.current = outside
  })
  useEffect(() => {
    const me = Symbol("panel")
    stack.push(me)
    const onKey = (e: KeyboardEvent) => {
      // (Not `defaultPrevented`: the editor itself marks every Escape as handled, so a panel would never
      // close while the caret is in the page.)
      if (e.key !== "Escape" || stack[stack.length - 1] !== me) return
      if (document.querySelector('[data-slot="dialog-content"]:not([data-closed]), [data-slot="popover-content"]:not([data-closed])')) return
      close.current()
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target
      if (!byClick.current || !(t instanceof Element) || ref.current?.contains(t) || !t.closest(".rc-stage")) return
      close.current()
    }
    window.addEventListener("keydown", onKey)
    // Capture: the editor swallows some pointer events before they bubble.
    window.addEventListener("pointerdown", onDown, true)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("pointerdown", onDown, true)
      const i = stack.indexOf(me)
      if (i >= 0) stack.splice(i, 1)
    }
  }, [])
  return ref
}
