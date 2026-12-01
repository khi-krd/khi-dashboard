/**
 * Pictures in a stored document with no description that are not marked
 * decorative — publishing is refused while there are any.
 */
export function missingAltCount(html: string): number {
  if (!html.trim()) return 0
  const doc = new DOMParser().parseFromString(html, "text/html")
  let n = 0
  doc.querySelectorAll(".rc-img").forEach((el) => {
    if (!el.hasAttribute("data-decorative") && !el.querySelector("img")?.getAttribute("alt")?.trim()) n++
  })
  doc.querySelectorAll(".rc-card-media img").forEach((img) => {
    if (!img.closest(".rc-card")?.hasAttribute("data-decorative") && !img.getAttribute("alt")?.trim()) n++
  })
  return n
}
