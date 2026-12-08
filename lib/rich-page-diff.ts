/**
 * Visual compare of two versions of the About page (spec §16.8): the sections,
 * and inside a changed section its blocks, are matched with a longest-common-
 * subsequence; what is left over is marked `data-rc-diff="added|removed|changed"`
 * so the preview can colour it. Only markers are added — no text is touched.
 */
import { wrapRichPageSections } from "@/lib/rich-page/text"

export type DiffMark = "added" | "removed" | "changed"
export type DiffResult = {
  /** The older document with its marks. */
  old: string
  /** The newer document with its marks. */
  next: string
  added: number
  removed: number
  changed: number
}

type ParseHtml = (html: string) => Document

const browserParse: ParseHtml = (html) => new DOMParser().parseFromString(`<body>${html}</body>`, "text/html")

/** Indices (into a and b) of the equal pairs of a longest common subsequence. */
function lcs(a: string[], b: string[]): Array<[number, number]> {
  const n = a.length
  const m = b.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push([i++, j++])
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++
    else j++
  }
  return out
}

const signature = (el: Element) => el.outerHTML.replace(/ data-rc-diff="[a-z]+"/g, "")

type Counts = { added: number; removed: number; changed: number }

/**
 * Marks two element lists against each other. Unmatched runs between equal
 * elements are paired in order as "changed" (and handed to `inside`), the
 * surplus is "removed" (old side) or "added" (new side).
 */
function markLists(olds: Element[], news: Element[], counts: Counts, inside?: (o: Element, n: Element) => void) {
  const pairs = lcs(olds.map(signature), news.map(signature))
  pairs.push([olds.length, news.length])
  let io = 0
  let jn = 0
  for (const [pi, pj] of pairs) {
    const oldRun = olds.slice(io, pi)
    const newRun = news.slice(jn, pj)
    const both = Math.min(oldRun.length, newRun.length)
    for (let k = 0; k < both; k++) {
      oldRun[k].setAttribute("data-rc-diff", "changed")
      newRun[k].setAttribute("data-rc-diff", "changed")
      counts.changed++
      inside?.(oldRun[k], newRun[k])
    }
    for (const o of oldRun.slice(both)) {
      o.setAttribute("data-rc-diff", "removed")
      counts.removed++
    }
    for (const n of newRun.slice(both)) {
      n.setAttribute("data-rc-diff", "added")
      counts.added++
    }
    io = pi + 1
    jn = pj + 1
  }
}

const sectionsOf = (doc: Document) => [...doc.body.querySelectorAll(":scope > section.rc-sec")]
const blocksOf = (section: Element) => [...(section.querySelector(":scope > .rc-sec-body")?.children ?? [])]

export function markDiff(oldHtml: string, newHtml: string, parse: ParseHtml = browserParse): DiffResult {
  const oldDoc = parse(wrapRichPageSections(oldHtml))
  const newDoc = parse(wrapRichPageSections(newHtml))
  const counts: Counts = { added: 0, removed: 0, changed: 0 }
  const sectionCounts: Counts = { added: 0, removed: 0, changed: 0 }
  // Whole sections first; a changed section is then compared block by block, and
  // only its blocks are counted (the section itself just carries the outline).
  markLists(sectionsOf(oldDoc), sectionsOf(newDoc), sectionCounts, (o, n) => {
    markLists(blocksOf(o), blocksOf(n), counts)
  })
  counts.added += sectionCounts.added
  counts.removed += sectionCounts.removed
  return { old: oldDoc.body.innerHTML, next: newDoc.body.innerHTML, ...counts }
}
