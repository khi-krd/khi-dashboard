/**
 * Whole-page export / import (spec §16.9): both languages, the text styles
 * and a list of the media the page uses, as one JSON file. Importing it back
 * gives exactly the same page.
 */
import { normalizeTextStyles, type TextStyles } from "@/lib/rich-page/formats"

export const EXPORT_FORMAT = "khi-about-page"
export const EXPORT_VERSION = 1
/** A page is text; five megabytes of JSON is already an accident. */
export const MAX_EXPORT_BYTES = 5 * 1024 * 1024

export type PageExport = {
  format: typeof EXPORT_FORMAT
  version: typeof EXPORT_VERSION
  exportedAt: string
  ckb: string
  ku: string
  settings: TextStyles
  /** Every uploaded file the page points at (images, posters, videos, downloads). */
  media: string[]
}

/** URLs the document uses: img/source/video sources, posters, background images, file links. */
export function mediaUrls(html: string): string[] {
  const found = new Set<string>()
  for (const m of html.matchAll(/\s(?:src|poster|data-bg-image|data-src|data-file|data-poster)="([^"]+)"/gi)) {
    const url = m[1].replace(/&amp;/g, "&")
    if (/^https?:\/\//i.test(url) || url.startsWith("/")) found.add(url)
  }
  for (const m of html.matchAll(/<a\b[^>]*\shref="([^"]+\.(?:pdf|docx?|xlsx?|pptx?|zip|mp3|wav|mp4))"/gi)) {
    found.add(m[1].replace(/&amp;/g, "&"))
  }
  return [...found].sort()
}

export function buildExport(input: { ckb: string; ku: string; settings: TextStyles }, now = new Date()): PageExport {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    ckb: input.ckb,
    ku: input.ku,
    settings: normalizeTextStyles(input.settings),
    media: [...new Set([...mediaUrls(input.ckb), ...mediaUrls(input.ku)])].sort(),
  }
}

export type ParsedExport = { ok: true; data: PageExport } | { ok: false; reason: "tooBig" | "notJson" | "notAboutPage" | "newerVersion" | "badContent" }

export function parseExport(text: string): ParsedExport {
  if (text.length > MAX_EXPORT_BYTES) return { ok: false, reason: "tooBig" }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, reason: "notJson" }
  }
  if (!raw || typeof raw !== "object") return { ok: false, reason: "notAboutPage" }
  const o = raw as Record<string, unknown>
  if (o.format !== EXPORT_FORMAT) return { ok: false, reason: "notAboutPage" }
  if (typeof o.version !== "number" || o.version > EXPORT_VERSION) return { ok: false, reason: "newerVersion" }
  if (typeof o.ckb !== "string" || typeof o.ku !== "string") return { ok: false, reason: "badContent" }
  return {
    ok: true,
    data: {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: typeof o.exportedAt === "string" ? o.exportedAt : "",
      ckb: o.ckb,
      ku: o.ku,
      settings: normalizeTextStyles(o.settings ?? null),
      media: Array.isArray(o.media) ? o.media.filter((m): m is string => typeof m === "string") : mediaUrls(`${o.ckb} ${o.ku}`),
    },
  }
}

/** What an import would bring, for the preview. */
export function summarizeDocument(html: string): { sections: number; images: number; tables: number; words: number } {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
  return {
    sections: (html.match(/<section\b[^>]*\bclass="[^"]*\brc-sec\b/gi) ?? []).length || (html.trim() ? 1 : 0),
    images: (html.match(/<img\b/gi) ?? []).length,
    tables: (html.match(/<table\b/gi) ?? []).length,
    words: text.split(/\s+/).filter(Boolean).length,
  }
}

/** A table as CSV (quotes doubled, fields with , " or a line break quoted). */
export function tableToCsv(rows: string[][]): string {
  const field = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return rows.map((r) => r.map(field).join(",")).join("\r\n")
}
