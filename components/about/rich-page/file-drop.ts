import type { Node as PMNode } from "@tiptap/pm/model"
import { NodeSelection, TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { hostOf, nearestSection, sectionAt } from "@/components/about/rich-page/float"
import {
  DEFAULT_FREE_ITEM,
  DEFAULT_VIDEO_EMBED,
  freeBoxToString,
  normalizeImageAttrs,
  normalizeVideoEmbed,
  type FreeBox,
} from "@/lib/rich-page/schema"
import { toastApiError } from "@/lib/toast"
import { uploadMedia } from "@/services/mediaService"

const S = NS.richPage.float

/** Pictures and videos only: that is what the page can show. */
export const isMediaFile = (f: File) => f.type.startsWith("image/") || f.type.startsWith("video/")

/** Files being dragged (not text or a link) — checked from `dragenter`/`dragover`, where the list itself is hidden. */
export const dragHasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  Array.from(e.dataTransfer?.types ?? []).includes("Files")

function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      resolve({})
      URL.revokeObjectURL(url)
    }
    img.src = url
  })
}

type Uploaded = { kind: "image"; src: string; width?: number; height?: number } | { kind: "video"; src: string; name: string }

/** Upload with a small pool so several files travel at once, never flooding the connection. */
function makeUploader(files: File[], onProgress: (done: number, total: number, percent: number) => void) {
  const total = files.length
  const percents = files.map(() => 0)
  let done = 0
  let running = 0
  const waiting: Array<() => void> = []
  const report = () => onProgress(done, total, percents.reduce((a, b) => a + b, 0) / total)
  const acquire = () =>
    new Promise<void>((resolve) => {
      if (running < 3) {
        running++
        resolve()
      } else waiting.push(() => { running++; resolve() })
    })
  const release = () => {
    running--
    waiting.shift()?.()
  }
  return files.map(async (file, i): Promise<Uploaded | null> => {
    await acquire()
    try {
      const isVideo = file.type.startsWith("video/")
      const [res, size] = await Promise.all([
        uploadMedia(file, "about", (p) => {
          percents[i] = p
          report()
        }),
        isVideo ? Promise.resolve({}) : imageSize(file),
      ])
      percents[i] = 100
      return isVideo
        ? { kind: "video", src: res.fileUrl, name: file.name.replace(/\.[^.]+$/, "") }
        : { kind: "image", src: res.fileUrl, ...size }
    } catch (err) {
      toastApiError(err, S.failed(file.name))
      return null
    } finally {
      done++
      report()
      release()
    }
  })
}

function nodeFor(view: EditorView, up: Uploaded, boxW: number | null): PMNode {
  const { schema } = view.state
  if (up.kind === "video") {
    return schema.nodes.videoEmbed.create(
      normalizeVideoEmbed({ ...DEFAULT_VIDEO_EMBED, file: up.src, title: up.name }),
    )
  }
  const img = schema.nodes.pageImage.create(
    normalizeImageAttrs({
      src: up.src,
      naturalWidth: up.width,
      naturalHeight: up.height,
      // On the page: a centred picture on its own line; floating: it fills its box.
      layout: "block",
      align: "center",
      width: boxW != null ? 100 : 60,
    }),
  )
  return schema.nodes.paragraph.create(null, img)
}

/**
 * Drop pictures and videos on the page: any number at once, uploaded in parallel with one
 * progress toast. They go where they were dropped — in the text flow after the block under the
 * pointer, or floating exactly under the pointer when dropped in a free section, on the white
 * space beside the text, or with Alt held.
 */
export function dropFiles(
  view: EditorView,
  files: File[],
  at: { clientX: number; clientY: number; alt: boolean } | null,
): boolean {
  const media = files.filter(isMediaFile)
  if (!media.length) {
    if (files.length) toast.error(S.onlyMedia)
    return files.length > 0
  }
  const hit = at ? view.posAtCoords({ left: at.clientX, top: at.clientY }) : null
  const section =
    (hit ? sectionAt(view, hit.pos) : null) ??
    (at ? nearestSection(view, at.clientY) : sectionAt(view, view.state.selection.from))
  if (!section) return true

  const body = section.dom.querySelector<HTMLElement>(":scope > .rc-sec-body")
  const bodyRect = body?.getBoundingClientRect()
  const beside = !!at && !!bodyRect && (at.clientX < bodyRect.left || at.clientX > bodyRect.right)
  const floating = !!at && (section.free || at.alt || beside)

  const toastId = toast.loading(S.uploading(0, media.length))
  const uploads = makeUploader(media, (done, total) => {
    toast.loading(S.uploading(done, total), { id: toastId })
  })

  void (async () => {
    // Flow insertion point: right after the block under the pointer (else after the caret's block).
    let cursor: number | null = null
    let placed = 0
    let last: { pos: number; node: PMNode } | null = null
    for (let i = 0; i < uploads.length; i++) {
      const up = await uploads[i]
      if (!up) continue
      const live = sectionAt(view, Math.min(hit?.pos ?? view.state.selection.from, view.state.doc.content.size)) ?? section
      const schema = view.state.schema
      let tr = view.state.tr
      if (floating && at) {
        // Centre the new item on the pointer; several files fan out so none hides another.
        const w = up.kind === "video" ? 44 : 30
        const host = hostOf(live)
        const h = host.getBoundingClientRect()
        const rtl = getComputedStyle(host).direction === "rtl"
        const px = (w / 100) * h.width
        const cx = at.clientX + i * 28
        const left = cx - px / 2
        const box: FreeBox = {
          x: Math.max(-50, Math.min(150, Math.round(((rtl ? h.right - (left + px) : left - h.left) / (h.width || 1)) * 10000) / 100)),
          y: Math.max(-50, Math.min(400, Math.round((((at.clientY + i * 28) - h.top - 40) / (h.height || 1)) * 10000) / 100)),
          w,
          r: 0,
          z: Math.min(50, 1 + placed),
          h: 0,
        }
        const item = schema.nodes.freeItem.create(
          { ...DEFAULT_FREE_ITEM, d: freeBoxToString(box) },
          nodeFor(view, up, w),
        )
        const end = live.pos + live.node.nodeSize - 1
        tr = tr.insert(end, item)
        last = { pos: end, node: item }
      } else {
        if (cursor == null) {
          const $p = view.state.doc.resolve(Math.min(hit?.pos ?? view.state.selection.from, view.state.doc.content.size))
          cursor = live.pos + live.node.nodeSize - 1
          for (let d = $p.depth; d >= 1; d--) {
            if ($p.node(d - 1).type.name === "pageSection") {
              cursor = $p.after(d)
              break
            }
          }
        }
        const node = nodeFor(view, up, null)
        tr = tr.insert(cursor, node)
        last = { pos: cursor, node }
        cursor += node.nodeSize
      }
      placed++
      view.dispatch(tr)
    }
    if (last) {
      // Select what was added last: a picture's own toolbar opens, a video can be tuned at once.
      try {
        const tr = view.state.tr
        const target = last.node.type.name === "freeItem" ? last.pos + 1 : last.pos
        const sel = tr.doc.nodeAt(target)?.type.spec.selectable
        tr.setSelection(
          last.node.type.name === "videoEmbed" && sel ? NodeSelection.create(tr.doc, target) : TextSelection.near(tr.doc.resolve(Math.min(target + 1, tr.doc.content.size))),
        )
        view.dispatch(tr.scrollIntoView())
      } catch {
        // selection is only a convenience
      }
    }
    if (placed) toast.success(S.uploaded(placed), { id: toastId })
    else toast.dismiss(toastId)
  })()
  return true
}
