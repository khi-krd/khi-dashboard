/**
 * Video addresses in the editor: pasted as a link (the text keeps reading as text) with the
 * offer to show a player instead; a player can go back to being a link; a link can become a
 * player from the link dialog.
 */
import { Extension } from "@tiptap/core"
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { htmlIsJustTheUrl, isBareUrl, videoAttrsFor } from "@/lib/rich-page-video-links"
import { normalizeVideoEmbed, videoPageUrl, type VideoEmbedAttrs } from "@/lib/rich-page/schema"

const S = NS.richPage.video

/**
 * Pasting a video address on its own: it lands as a link where the caret is and a toast offers
 * the player. Runs before the link extension's own paste handling.
 */
export const VideoLinkPaste = Extension.create({
  name: "videoLinkPaste",
  priority: 1000,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (view, event, slice) => {
            // Browsers hand the clipboard over on the event; a paste that arrives without it (some
            // synthetic pastes) is read from the text ProseMirror already parsed out of it.
            const data = event.clipboardData
            const text = data ? data.getData("text/plain") : slice.content.textBetween(0, slice.content.size, "\n")
            if (!isBareUrl(text)) return false
            const url = text.trim()
            if (!htmlIsJustTheUrl(data?.getData("text/html") ?? "", url)) return false
            if (!videoAttrsFor(url)) return false
            const { state } = view
            const link = state.schema.marks.link
            const { $from, from, to } = state.selection
            if (!link || !$from.parent.isTextblock || !$from.parent.type.allowsMarkType(link)) return false
            const tr = state.tr.replaceWith(from, to, state.schema.text(url, [link.create({ href: url })]))
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + url.length)).scrollIntoView())
            offerPlayer(view, url, from)
            event.preventDefault()
            return true
          },
        },
      }),
    ]
  },
})

function offerPlayer(view: EditorView, url: string, near: number) {
  toast(S.pasted, {
    description: S.pastedHint,
    duration: 12000,
    action: { label: S.showPlayer, onClick: () => void showLinkAsPlayer(view, url, near) },
    cancel: { label: S.keepLink, onClick: () => {} },
  })
}

/** The link text for `url` nearest to `near` — the page may have changed since it was pasted. */
export function findLinkText(view: EditorView, url: string, near?: number): { from: number; to: number } | null {
  let best: { from: number; to: number } | null = null
  view.state.doc.descendants((node, pos) => {
    if (!node.isText) return
    if (!node.marks.some((m) => m.type.name === "link" && m.attrs.href === url)) return
    const range = { from: pos, to: pos + node.nodeSize }
    if (!best || (near != null && Math.abs(range.from - near) < Math.abs(best.from - near))) best = range
  })
  return best
}

/** Replace the text from `from` to `to` (a link) with a player for `attrs`; a paragraph holding only the link becomes the player. */
export function replaceWithPlayer(view: EditorView, from: number, to: number, attrs: VideoEmbedAttrs): boolean {
  const { schema } = view.state
  const node = schema.nodes.videoEmbed.create(normalizeVideoEmbed(attrs))
  try {
    const tr = view.state.tr.replaceRangeWith(from, to, node)
    // The player is wherever the range fitting put it: the videoEmbed closest to the mapped start.
    const guess = tr.mapping.map(from)
    let at: number | null = null
    tr.doc.descendants((n, pos) => {
      if (n.type.name !== "videoEmbed") return
      if (at == null || Math.abs(pos - guess) < Math.abs(at - guess)) at = pos
    })
    if (at != null) tr.setSelection(NodeSelection.create(tr.doc, at))
    view.dispatch(tr.scrollIntoView())
    view.focus()
    return true
  } catch {
    return false
  }
}

/** A pasted / existing link to a video becomes the player. */
export function showLinkAsPlayer(view: EditorView, url: string, near?: number): boolean {
  const attrs = videoAttrsFor(url)
  if (!attrs) return false
  const range = findLinkText(view, url, near)
  if (!range) {
    toast.error(S.linkGone)
    return false
  }
  return replaceWithPlayer(view, range.from, range.to, attrs)
}

/** The player at `pos` becomes a paragraph holding its address as a link. */
export function showPlayerAsLink(view: EditorView, pos: number): boolean {
  const node = view.state.doc.nodeAt(pos)
  if (!node || node.type.name !== "videoEmbed") return false
  const url = videoPageUrl(normalizeVideoEmbed(node.attrs))
  const { schema } = view.state
  if (!url || !schema.marks.link) return false
  const para = schema.nodes.paragraph.create(null, schema.text(url, [schema.marks.link.create({ href: url })]))
  const tr = view.state.tr.replaceWith(pos, pos + node.nodeSize, para)
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1 + url.length)).scrollIntoView())
  view.focus()
  return true
}
