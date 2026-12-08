/**
 * Upload placeholders: what a dropped picture or video looks like on the page before its bytes
 * have arrived at the server.
 *
 * They are widget decorations, not document content — the document never holds a half-uploaded
 * file (an autosave in the meantime saves the page as it was). Each placeholder shows the file
 * itself (object URL) at the size and place the finished node will take, with a progress bar
 * that the uploader moves directly in the DOM (no transactions while the bytes travel). When the
 * upload finishes, the real node is inserted where the placeholder stands and the placeholder
 * goes. Positions follow every edit made meanwhile through the decoration mapping.
 */
import { Extension } from "@tiptap/core"
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"

import { NS } from "@/components/about/about-strings"

/** Identity of one upload — an object, so two uploads can never collide. */
export type UploadId = { readonly key: string }

let seq = 0
export const newUploadId = (): UploadId => ({ key: `rc-upload-${Date.now().toString(36)}-${++seq}` })

export type Placement = { id: UploadId; pos: number; side: number; dom: HTMLElement }
type Meta = { add?: Placement[]; remove?: UploadId[] }

export const uploadKey = new PluginKey<DecorationSet>("rcUploadPlaceholders")

const widget = (p: Placement) =>
  Decoration.widget(p.pos, p.dom, {
    id: p.id,
    key: p.id.key,
    side: p.side,
    ignoreSelection: true,
    stopEvent: () => true,
  })

export const UploadPlaceholders = Extension.create({
  name: "uploadPlaceholders",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: uploadKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            set = set.map(tr.mapping, tr.doc)
            const meta = tr.getMeta(uploadKey) as Meta | undefined
            if (!meta) return set
            if (meta.remove?.length) {
              const gone = new Set(meta.remove)
              set = set.remove(set.find(undefined, undefined, (spec) => gone.has(spec.id as UploadId)))
            }
            // Positions in `add` are in the document AFTER this transaction's steps.
            if (meta.add?.length) set = set.add(tr.doc, meta.add.map(widget))
            return set
          },
        },
        props: {
          decorations(state) {
            return this.getState(state)
          },
        },
      }),
    ]
  },
})

/** Put placeholders on the page / take them away, in one transaction (no document change, no undo step). */
export function placeholderMeta(tr: Transaction, meta: Meta): Transaction {
  return tr.setMeta(uploadKey, meta).setMeta("addToHistory", false)
}

/** Where the placeholder of `id` stands now, or null when the place it stood in was deleted. */
export function placeholderPos(state: EditorState, id: UploadId): number | null {
  const found = uploadKey.getState(state)?.find(undefined, undefined, (spec) => spec.id === id)
  return found?.length ? found[0].from : null
}

export type PlaceholderKind = "image" | "video"

export type Placeholder = {
  el: HTMLElement
  progress: (percent: number) => void
  fail: () => void
  dispose: () => void
}

/**
 * The element shown while a file uploads. In the text flow it takes the finished node's line
 * (`--w` = the picture's width in % of the line, centred); as a floating item it is positioned by
 * the same box variables the finished item will carry, so nothing moves when the real node lands.
 */
export function makePlaceholder(
  kind: PlaceholderKind,
  file: File,
  at: { flow: true; width: number } | { flow: false; style: string },
): Placeholder {
  const url = URL.createObjectURL(file)
  const el = document.createElement("div")
  el.className = at.flow ? "rc-upload rc-upload-flow" : "rc-free-item rc-upload rc-upload-free"
  el.contentEditable = "false"
  el.setAttribute("data-rc-upload", kind)
  if (at.flow) el.style.setProperty("--w", `${at.width}%`)
  else el.setAttribute("style", at.style)
  let media: HTMLElement
  if (kind === "video") {
    const v = document.createElement("video")
    v.muted = true
    v.playsInline = true
    v.preload = "metadata"
    v.src = url
    media = v
  } else {
    const img = document.createElement("img")
    img.alt = ""
    img.decoding = "async"
    img.src = url
    media = img
  }
  const bar = document.createElement("div")
  bar.className = "rc-upload-bar"
  const fill = document.createElement("i")
  bar.append(fill)
  const tag = document.createElement("span")
  tag.className = "rc-upload-tag"
  tag.textContent = NS.richPage.upload.preparing
  el.append(media, bar, tag)
  return {
    el,
    progress: (percent) => {
      const p = Math.max(0, Math.min(100, Math.round(percent)))
      fill.style.width = `${p}%`
      tag.textContent = `${p}%`
    },
    fail: () => {
      el.classList.add("rc-upload-failed")
      tag.textContent = NS.richPage.upload.failed
    },
    dispose: () => URL.revokeObjectURL(url),
  }
}
