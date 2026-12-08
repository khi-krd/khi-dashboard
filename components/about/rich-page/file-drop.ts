import type { Node as PMNode } from "@tiptap/pm/model"
import { NodeSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { hostOf, nearestSection, sectionAt } from "@/components/about/rich-page/float"
import {
  makePlaceholder,
  newUploadId,
  placeholderMeta,
  placeholderPos,
  type Placeholder,
  type PlaceholderKind,
  type Placement,
  type UploadId,
} from "@/components/about/rich-page/upload-placeholders"
import { prepareImage, type PreparedImage } from "@/components/about/rich-page/upload-prep"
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

/** Uploads travelling at once: enough to use the line, never flooding it. */
const POOL = 3
/** Width of a dropped picture / video on its own line, in % of the line. */
const FLOW_WIDTH = 60
/** Width of a dropped picture / video as a floating item, in % of the section. */
const FLOAT_WIDTH: Record<PlaceholderKind, number> = { image: 30, video: 44 }

type Job = {
  id: UploadId
  kind: PlaceholderKind
  file: File
  /** Floating: the box the item takes; null = in the text flow. */
  box: FreeBox | null
  ph: Placeholder
}

type Section = NonNullable<ReturnType<typeof sectionAt>>

/**
 * Drop pictures and videos on the page: any number at once. Each one is ON THE PAGE the moment it
 * is dropped — shown from the file itself with a progress bar — and uploads in the background;
 * when its bytes have arrived the real picture / player takes the placeholder's place. Large
 * photos are shrunk before they travel (upload-prep.ts). They go where they were dropped: in the
 * text flow after the block under the pointer, or floating exactly under the pointer when dropped
 * in a free section, on the white space beside the text, or with Alt held.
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

  // Where everything goes — decided now, once; later edits move it through the decoration mapping.
  const anchor = floating ? section.pos + section.node.nodeSize - 1 : flowCursor(view, hit?.pos ?? view.state.selection.from, section)
  const host = hostOf(section)
  const hostRect = host.getBoundingClientRect()
  const rtl = getComputedStyle(host).direction === "rtl"

  const jobs: Job[] = media.map((file, i) => {
    const kind: PlaceholderKind = file.type.startsWith("video/") ? "video" : "image"
    const box = floating && at ? boxUnderPointer(at, i, kind, hostRect, rtl) : null
    const ph = makePlaceholder(kind, file, box ? { flow: false, style: boxStyle(box) } : { flow: true, width: FLOW_WIDTH })
    return { id: newUploadId(), kind, file, box, ph }
  })

  // 1. Placeholders at once: the picture is on the page before a byte has travelled.
  view.dispatch(
    placeholderMeta(view.state.tr, {
      add: jobs.map((j, i) => ({ id: j.id, pos: anchor, side: i + 1, dom: j.ph.el })),
    }),
  )
  // 2. Upload a few at a time; each one lands where its placeholder stands.
  void runUploads(view, jobs)
  return true
}

/** Flow insertion point: right after the block under the pointer (else after the caret's block). */
function flowCursor(view: EditorView, hitPos: number, section: Section): number {
  const $p = view.state.doc.resolve(Math.min(hitPos, view.state.doc.content.size))
  for (let d = $p.depth; d >= 1; d--) {
    if ($p.node(d - 1).type.name === "pageSection") return $p.after(d)
  }
  return section.pos + section.node.nodeSize - 1
}

/** Centre the new item on the pointer; several files fan out so none hides another. */
function boxUnderPointer(
  at: { clientX: number; clientY: number },
  i: number,
  kind: PlaceholderKind,
  h: DOMRect,
  rtl: boolean,
): FreeBox {
  const w = FLOAT_WIDTH[kind]
  const px = (w / 100) * h.width
  const cx = at.clientX + i * 28
  const left = cx - px / 2
  const r2 = (n: number) => Math.round(n * 100) / 100
  return {
    x: Math.max(-50, Math.min(150, r2(((rtl ? h.right - (left + px) : left - h.left) / (h.width || 1)) * 100))),
    y: Math.max(-50, Math.min(400, r2(((at.clientY + i * 28 - h.top - 40) / (h.height || 1)) * 100))),
    w,
    r: 0,
    z: Math.min(50, 1 + i),
    h: 0,
  }
}

/** The style a floating item carries (schema freeItemAttrs) — the placeholder sits exactly where the item will. */
const boxStyle = (b: FreeBox) => `--dx: ${b.x}%; --dy: ${b.y}%; --dw: ${b.w}%; --dr: ${b.r}deg; --dz: ${b.z};`

async function runUploads(view: EditorView, jobs: Job[]) {
  const pending = new Set(jobs)
  let placed = 0
  let lastNode: { pos: number; node: PMNode } | null = null

  const one = async (job: Job) => {
    try {
      const prepared: PreparedImage = job.kind === "image" ? await prepareImage(job.file) : { file: job.file }
      const res = await uploadMedia(prepared.file, "about", (p) => job.ph.progress(p))
      job.ph.progress(100)
      if (view.isDestroyed) return
      const node = nodeFor(view, job, res.fileUrl, prepared)
      pending.delete(job)
      const landed = land(view, job, node, jobs, pending)
      if (landed != null) {
        placed++
        lastNode = { pos: landed, node }
      }
    } catch (err) {
      pending.delete(job)
      job.ph.fail()
      toastApiError(err, S.failed(job.file.name))
      // The failed placeholder lingers a moment (so the message makes sense), then goes.
      window.setTimeout(() => {
        if (!view.isDestroyed) view.dispatch(placeholderMeta(view.state.tr, { remove: [job.id] }))
      }, 2500)
    } finally {
      job.ph.dispose()
    }
  }

  // A small pool: the next file starts as soon as one of the POOL slots frees up.
  const queue = [...jobs]
  await Promise.all(
    Array.from({ length: Math.min(POOL, queue.length) }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await one(job)
    }),
  )

  if (view.isDestroyed) return
  if (placed > 1) toast.success(S.uploaded(placed))
  // One file: it is selected so its tools are at hand (the page does not scroll — it is already in view).
  if (placed === 1 && lastNode) selectLanded(view, lastNode)
}

/** The node a finished upload becomes: a centred picture on its own line (filling a floating box), or a file player. */
function nodeFor(view: EditorView, job: Job, src: string, prepared: PreparedImage): PMNode {
  const { schema } = view.state
  if (job.kind === "video") {
    const video = schema.nodes.videoEmbed.create(
      normalizeVideoEmbed({ ...DEFAULT_VIDEO_EMBED, file: src, title: job.file.name.replace(/\.[^.]+$/, "") }),
    )
    return job.box ? freeItem(view, job.box, video) : video
  }
  const img = schema.nodes.pageImage.create(
    normalizeImageAttrs({
      src,
      naturalWidth: prepared.width,
      naturalHeight: prepared.height,
      layout: "block",
      align: "center",
      width: job.box ? 100 : FLOW_WIDTH,
    }),
  )
  const para = schema.nodes.paragraph.create(null, img)
  return job.box ? freeItem(view, job.box, para) : para
}

const freeItem = (view: EditorView, box: FreeBox, content: PMNode) =>
  view.state.schema.nodes.freeItem.create({ ...DEFAULT_FREE_ITEM, d: freeBoxToString(box) }, content)

/**
 * Put the finished node where its placeholder stands and take the placeholder away — one
 * transaction. Files dropped together keep their order: the placeholders of earlier files stay
 * before the new node, later ones move after it. Returns the node's position, or null.
 */
function land(view: EditorView, job: Job, node: PMNode, jobs: Job[], pending: Set<Job>): number | null {
  const state = view.state
  const was = placeholderPos(state, job.id)
  // The place it was dropped on is gone (its section was deleted): it goes after the caret's block instead.
  const at = was ?? afterCaretBlock(state)
  if (at == null) return null
  const tr = state.tr
  try {
    tr.insert(at, node)
  } catch {
    return null
  }
  const remove: UploadId[] = [job.id]
  const add: Placement[] = []
  const mine = jobs.indexOf(job)
  if (was != null) {
    for (const other of jobs) {
      if (!pending.has(other) || placeholderPos(state, other.id) !== was) continue
      remove.push(other.id)
      const i = jobs.indexOf(other)
      add.push({ id: other.id, pos: i < mine ? at : at + node.nodeSize, side: i + 1, dom: other.ph.el })
    }
  }
  view.dispatch(placeholderMeta(tr, { remove, add }).setMeta("addToHistory", true))
  return at
}

/** After the block that holds the caret, inside its section. */
function afterCaretBlock(state: EditorView["state"]): number | null {
  const $p = state.selection.$from
  for (let d = $p.depth; d >= 1; d--) {
    if ($p.node(d - 1).type.name === "pageSection") return $p.after(d)
  }
  return null
}

function selectLanded(view: EditorView, last: { pos: number; node: PMNode }) {
  try {
    const tr = view.state.tr
    // A floating item is selected whole; a picture on its own line is selected itself (inside its paragraph).
    const target = last.node.type.name === "paragraph" ? last.pos + 1 : last.pos
    const node = tr.doc.nodeAt(target)
    if (!node || !node.type.spec.selectable) return
    view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, target)))
  } catch {
    // selection is only a convenience
  }
}
