/**
 * Video addresses in text — pure helpers (no DOM, no editor) shared by the paste handler, the
 * video dialog and the link dialog.
 */
import {
  DEFAULT_VIDEO_EMBED,
  isVideoFileUrl,
  normalizeVideoEmbed,
  parseVideoUrl,
  type VideoEmbedAttrs,
} from "@/lib/rich-page/schema"

/** A readable title from a file address: "team-visit_2024.mp4" → "team visit 2024". */
export function fileTitle(url: string): string {
  try {
    const name = decodeURIComponent(new URL(url, "https://x.invalid").pathname.split("/").pop() ?? "")
    return name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim().slice(0, 120)
  } catch {
    return ""
  }
}

/**
 * The player an address stands for: a YouTube / Vimeo page (any of the forms people paste), or a
 * direct video file (mp4, webm, ogv, m4v). Null for everything else.
 */
export function videoAttrsFor(url: unknown): VideoEmbedAttrs | null {
  if (typeof url !== "string") return null
  const t = url.trim()
  const parsed = parseVideoUrl(t)
  if (parsed) return normalizeVideoEmbed({ ...DEFAULT_VIDEO_EMBED, ...parsed })
  if (isVideoFileUrl(t)) return normalizeVideoEmbed({ ...DEFAULT_VIDEO_EMBED, file: t, title: fileTitle(t) })
  return null
}

/** One web address and nothing else — what a pasted video link looks like. */
export function isBareUrl(text: string): boolean {
  const t = text.trim()
  return !!t && !/\s/.test(t) && /^https?:\/\/\S+$/i.test(t)
}

/**
 * Pasted HTML that carries nothing but the address (a bare link, or the address inside a
 * paragraph); anything richer is a real passage and is pasted as such.
 */
export function htmlIsJustTheUrl(html: string, url: string): boolean {
  if (!html.trim()) return true
  const text = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .trim()
  return text === url.trim()
}
