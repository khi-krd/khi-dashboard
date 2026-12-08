/**
 * The designer's checker (spec §13): finds the things that make a page hard
 * to read, hard to reach or hurt SEO. Pure — works on a ProseMirror document
 * and returns issues with the position to jump to; the panel words them.
 */
import type { Node as PMNode } from "@tiptap/pm/model"

import { contrastRatio, MIN_CONTRAST } from "@/lib/rich-page-text-commands"
import { isSafeHref, normalizeImageAttrs } from "@/lib/rich-page/schema"

export type IssueKind =
  | "altMissing"
  | "manyH1"
  | "skippedLevel"
  | "emptyHeading"
  | "lowContrast"
  | "tableNoHeader"
  | "emptyLink"
  | "badAnchor"
  | "badLink"
  | "overlap"
  | "floatOutside"
  | "bigImage"
  | "emptySection"
  | "emptyCardTitle"
  | "emptyTextBox"
  | "emptyLines"
  | "floatCovers"

export type Severity = "error" | "warning" | "info"

export type Issue = {
  kind: IssueKind
  severity: Severity
  /** Document position to select when the admin clicks the issue. */
  pos: number
  /** Values for the message (a count, a level, a name …). */
  params: Record<string, string | number>
}

export const SEVERITY: Record<IssueKind, Severity> = {
  altMissing: "error",
  manyH1: "warning",
  skippedLevel: "warning",
  emptyHeading: "warning",
  lowContrast: "warning",
  tableNoHeader: "warning",
  emptyLink: "error",
  badAnchor: "warning",
  badLink: "error",
  overlap: "warning",
  floatOutside: "warning",
  bigImage: "info",
  emptySection: "info",
  emptyCardTitle: "warning",
  emptyTextBox: "warning",
  emptyLines: "info",
  floatCovers: "warning",
}

/** Empty lines in a row that read as a hole in the page (one is just a spare line). */
export const EMPTY_LINES_RUN = 2

/** Pixels beyond which an uploaded image is flagged as heavy. */
export const BIG_IMAGE_PX = 3000

type Options = {
  /** The page background (CSS colour) the text colours are measured against. */
  pageBackground?: string
  /** Turns a palette name ("primary") into a colour the contrast maths can read. */
  resolveColor?: (stored: string) => string
}

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v)

export function runChecks(doc: PMNode, opts: Options = {}): Issue[] {
  const out: Issue[] = []
  const add = (kind: IssueKind, pos: number, params: Issue["params"] = {}) =>
    out.push({ kind, severity: SEVERITY[kind], pos, params })

  const anchors = new Set<string>()
  doc.descendants((n) => {
    if (n.type.name === "pageSection" && typeof n.attrs.anchor === "string" && n.attrs.anchor) anchors.add(n.attrs.anchor)
    return true
  })

  const resolve = opts.resolveColor ?? ((c: string) => c)
  const bgOf = (section: PMNode | null) => {
    const own = section && section.attrs.bg === "color" && isHex(section.attrs.bgColor) ? (section.attrs.bgColor as string) : null
    return own ?? opts.pageBackground ?? "#ffffff"
  }

  let h1 = 0
  let prevLevel = 1 // the page title is the H1
  const headings: { pos: number; level: number }[] = []

  const checkHref = (href: unknown, pos: number) => {
    const h = typeof href === "string" ? href.trim() : ""
    if (!h) return add("emptyLink", pos)
    if (!isSafeHref(h)) return add("badLink", pos)
    if (h.startsWith("#") && !anchors.has(h.slice(1))) add("badAnchor", pos, { name: h.slice(1) })
  }

  let section: PMNode | null = null
  doc.descendants((node, pos) => {
    const name = node.type.name

    if (name === "pageSection") {
      section = node
      // Only an empty paragraph (or nothing) inside.
      if (node.attrs.kind !== "free" && !node.textContent.trim() && !hasNonText(node)) add("emptySection", pos)
      emptyRuns(node, pos, (at, count) => add("emptyLines", at, { count }))
      return true
    }

    if (name === "column") {
      emptyRuns(node, pos, (at, count) => add("emptyLines", at, { count }))
      return true
    }

    // A text box with nothing in it: hidden on one device, it still shows as an empty frame on the others.
    if (name === "textBox") {
      if (!node.textContent.trim() && !hasNonText(node)) add("emptyTextBox", pos)
      return true
    }

    if (name === "pageImage") {
      const a = normalizeImageAttrs(node.attrs)
      if (!a.decorative && !a.alt.trim()) add("altMissing", pos)
      const w = Number(node.attrs.naturalWidth ?? 0)
      if (w > BIG_IMAGE_PX) add("bigImage", pos, { px: w })
      return false
    }

    if (name === "card") {
      if (node.attrs.src && !node.attrs.decorative && !String(node.attrs.alt ?? "").trim()) add("altMissing", pos)
      const w = Number(node.attrs.naturalWidth ?? 0)
      if (w > BIG_IMAGE_PX) add("bigImage", pos, { px: w })
      if (node.attrs.href) checkHref(node.attrs.href, pos)
      return true
    }

    if (name === "cardTitle" && !node.textContent.trim()) {
      add("emptyCardTitle", pos)
      return false
    }

    if (name === "heading") {
      const level = Number(node.attrs.level)
      headings.push({ pos, level })
      if (!node.textContent.trim()) add("emptyHeading", pos)
      if (level === 1) h1++
      return true
    }

    if (name === "table") {
      let hasHeader = false
      node.firstChild?.forEach((cell) => {
        if (cell.type.name === "tableHeader") hasHeader = true
      })
      if (!hasHeader) add("tableNoHeader", pos)
      return true
    }

    if (node.isText) {
      const link = node.marks.find((m) => m.type.name === "link")
      if (link) checkHref(link.attrs.href, pos)
      const ts = node.marks.find((m) => m.type.name === "textStyle")
      const color = ts?.attrs.color
      if (typeof color === "string" && color && node.text?.trim()) {
        const ratio = contrastRatio(resolve(color), resolve(bgOf(section)))
        if (ratio !== null && ratio < MIN_CONTRAST) add("lowContrast", pos, { ratio })
      }
    }
    return true
  })

  // Headings: another H1, and levels that jump (H2 → H4).
  for (const h of headings) {
    if (h.level === 1) add("manyH1", h.pos, { count: h1 })
    if (h.level > prevLevel + 1) add("skippedLevel", h.pos, { from: prevLevel, to: h.level })
    prevLevel = h.level
  }

  return out.sort((a, b) => a.pos - b.pos)
}

/** Runs of EMPTY_LINES_RUN or more empty paragraphs directly inside `node` (a section or a column). */
function emptyRuns(node: PMNode, pos: number, report: (at: number, count: number) => void) {
  let start = -1
  let count = 0
  const flush = () => {
    if (count >= EMPTY_LINES_RUN) report(start, count)
    count = 0
  }
  node.forEach((child, offset) => {
    if (child.type.name === "paragraph" && child.content.size === 0) {
      if (!count) start = pos + 1 + offset
      count++
    } else flush()
  })
  flush()
}

/** True when a section holds something other than text (an image, a table, a card …). */
function hasNonText(node: PMNode): boolean {
  let found = false
  node.descendants((n) => {
    if (found) return false
    if (!n.isTextblock && !n.isText && !["pageSection", "columns", "column", "bulletList", "orderedList", "listItem", "blockquote"].includes(n.type.name)) found = true
    return !found
  })
  return found
}

/** Counts by severity, for the toolbar badge. */
export function summarize(issues: readonly Issue[]): Record<Severity, number> {
  const s: Record<Severity, number> = { error: 0, warning: 0, info: 0 }
  for (const i of issues) s[i.severity]++
  return s
}
