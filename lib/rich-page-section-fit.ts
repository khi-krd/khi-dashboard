import type { FreeBox } from "@/lib/rich-page/schema"

/**
 * A section holds the items floating over it. The editor measures where the lowest item ends and
 * stores the section's width ÷ height (`data-free-ar`, like a free section's body), so the section is
 * at least that tall on the website too — nothing floats into the next section. Pure maths, used by
 * `measureFreeFit` in free-items.ts.
 */

/**
 * px of breathing room kept under the lowest item — enough that its bottom resize handle stays clear
 * of the "new section here" band that sits on the boundary (0.6rem each side of it).
 */
export const FIT_PAD = 24

export type PlacedItem = {
  /** The top of the item's visual box, px from the host's top (rotation included). */
  top: number
  /** The visual box's height, px. */
  height: number
}

/** The host height every item fits in: the lowest edge plus the pad; 0 with no items. */
export function neededHeight(items: readonly PlacedItem[], pad = FIT_PAD): number {
  let lowest = 0
  for (const it of items) lowest = Math.max(lowest, it.top + it.height)
  return lowest > 0 ? lowest + pad : 0
}

/** The ratio stored for a host `width` px wide that must be `height` px tall (2 decimals, 0.3–8 like the schema). */
export function ratioFor(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 0
  return Math.min(8, Math.max(0.3, Math.round((width / height) * 100) / 100))
}

/**
 * The same place in px when the host goes from `from` to `to` px tall: y (and a stored height) are a
 * % of the host, so they are re-expressed. The item does not move on the screen.
 */
export function reanchorBox(box: FreeBox, from: number, to: number): FreeBox {
  if (!(from > 0) || !(to > 0) || Math.abs(from - to) < 0.5) return box
  const k = from / to
  return { ...box, y: box.y * k, h: box.h > 0 ? box.h * k : 0 }
}

/**
 * Inside its section: never above its top (it may reach below: the section grows). Sideways it may
 * overhang the edge — a design often bleeds a card off the page — but a tenth of it always stays on
 * the section, so it can be grabbed again.
 */
export function keepInside(box: FreeBox): FreeBox {
  const w = Math.min(100, Math.max(5, box.w))
  return { ...box, w, x: Math.min(90, Math.max(Math.max(-50, 10 - w), box.x)), y: Math.max(0, box.y) }
}
