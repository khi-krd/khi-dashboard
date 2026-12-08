/**
 * Firefox scrolls to a new DOM selection on its next frame. Selecting a floating item whole puts a
 * selection range around an absolutely placed box, and Firefox scrolled the page to where that box
 * sits in the text flow — even though the box itself was in full view — so every first click on a
 * card made the sections jump. (Chromium does not scroll.) Runs `fn`, then holds every scrolling
 * ancestor where it was for a few frames; a wheel, key, touch or press from the user ends the hold.
 */
export function keepScroll(from: Element, fn: () => void) {
  const kept: { el: Element; top: number; left: number }[] = []
  for (let el: Element | null = from; el; el = el.parentElement) {
    const s = getComputedStyle(el)
    if (/auto|scroll/.test(s.overflowY + s.overflowX)) kept.push({ el, top: el.scrollTop, left: el.scrollLeft })
  }
  const root = document.scrollingElement ?? document.documentElement
  kept.push({ el: root, top: root.scrollTop, left: root.scrollLeft })

  fn()

  const USER = ["wheel", "touchstart", "keydown", "pointerdown"] as const
  let stopped = false
  const stop = () => {
    stopped = true
    for (const t of USER) window.removeEventListener(t, stop, true)
  }
  for (const t of USER) window.addEventListener(t, stop, { capture: true, passive: true })
  let frames = 0
  const hold = () => {
    if (stopped) return
    for (const k of kept) {
      if (k.el.scrollTop !== k.top) k.el.scrollTop = k.top
      if (k.el.scrollLeft !== k.left) k.el.scrollLeft = k.left
    }
    if (++frames < 6) requestAnimationFrame(hold)
    else stop()
  }
  requestAnimationFrame(hold)
}
