"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { EditorContent, useEditor, type Editor } from "@tiptap/react"
import { NodeSelection, Selection } from "@tiptap/pm/state"
import {
  ArrowUturnLeftIcon,
  ClockIcon,
  ComputerDesktopIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  EyeIcon,
  InformationCircleIcon,
  PencilSquareIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { useQueryClient } from "@tanstack/react-query"
import { isAxiosError } from "axios"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import {
  createRichPageEditorExtensions,
  selectedImage,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import {
  AboutBlockToolbar,
  CardToolbar,
  ColumnsToolbar,
  FreeItemToolbar,
  ImageToolbar,
  TextBoxToolbar,
} from "@/components/about/rich-page/floating-toolbars"
import {
  DeviceFrame,
  LANG_DIR,
  RichPagePreview,
  type Device,
  type RichLang,
} from "@/components/about/rich-page/frame"
import { ColumnsOverlay } from "@/components/about/rich-page/columns-overlay"
import { ImageOverlay } from "@/components/about/rich-page/image-overlay"
import {
  formatServerClock,
  formatServerTime,
} from "@/components/about/rich-page/server-time"
import {
  LinkDialog,
  MainToolbar,
  VideoDialog,
} from "@/components/about/rich-page/main-toolbar"
import { VersionsPanel } from "@/components/about/rich-page/versions-panel"
import { LinksPanel } from "@/components/about/rich-page/links-panel"
import { MediaLibraryDialog } from "@/components/about/rich-page/media-library-dialog"
import { CropDialog } from "@/components/about/rich-page/crop-dialog"
import { Button } from "@/components/ui/button"
import {
  useAboutRichDraft,
  useDiscardAboutRichDraft,
  usePublishAboutRichDraft,
} from "@/hooks/useAbout"
import { aboutKeys } from "@/lib/about-query-keys"
import { formatCkbDigits } from "@/lib/intl-ckb"
import { normalizeImageAttrs } from "@/lib/rich-page/schema"
import { wrapRichPageSections } from "@/lib/rich-page/text"
import { toastApiError } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { getAboutRichDraft, saveAboutRichDraft } from "@/services/aboutService"
import { uploadMedia } from "@/services/mediaService"
import type { AboutDto, AboutRichDraft, AboutRichDraftSave } from "@/types/about"

const S = NS.richPage
const LANGS: RichLang[] = ["ckb", "ku"]
const DEVICES: { id: Device; label: string; Icon: typeof ComputerDesktopIcon }[] = [
  { id: "desktop", label: S.designer.desktop, Icon: ComputerDesktopIcon },
  { id: "tablet", label: S.designer.tablet, Icon: DeviceTabletIcon },
  { id: "mobile", label: S.designer.mobile, Icon: DevicePhoneMobileIcon },
]

/** Draft document of one language. */
const draftOf = (draft: AboutRichDraft, lang: RichLang) =>
  lang === "ckb" ? draft.richBodyCkb : draft.richBodyKmr

/** Autosave a moment after typing stops, but at least this often while it goes on. */
const AUTOSAVE_IDLE_MS = 2500
const AUTOSAVE_MAX_MS = 15000
const AUTOSAVE_RETRY_MS = 10000

/** The designer's own history entry, about to be removed (see the Back handling). */
let pendingHistoryBack: number | null = null

type SaveState =
  | { state: "idle" | "saving" | "error" }
  | { state: "conflict"; by: string; at: string | null }

/** A 409 from the draft routes: someone saved a newer revision. */
function conflictOf(err: unknown): { by: string; at: string | null } | null {
  if (!isAxiosError(err) || err.response?.status !== 409) return null
  const details = (err.response.data as { details?: Record<string, unknown> } | undefined)?.details ?? {}
  return {
    by: typeof details.updatedBy === "string" ? details.updatedBy : "",
    at: typeof details.updatedAt === "string" ? details.updatedAt : null,
  }
}

/** What gets saved: the schema's HTML, or "" for an empty document. */
const editorValue = (editor: Editor | null) =>
  !editor || editor.isEmpty ? "" : editor.getHTML()

async function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  try {
    const bitmap = await createImageBitmap(file)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  } catch {
    return {}
  }
}

/** Every image (page images and card images) still missing its alt text. */
function findMissingAlt(editor: Editor): number[] {
  const out: number[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "pageImage") {
      const a = normalizeImageAttrs(node.attrs)
      if (!a.decorative && !a.alt.trim()) out.push(pos)
    } else if (node.type.name === "card") {
      if (node.attrs.src && !node.attrs.decorative && !String(node.attrs.alt ?? "").trim()) out.push(pos)
    }
    return true
  })
  return out
}

type DesignerProps = {
  about: AboutDto
  onClose: () => void
  initialMode?: "edit" | "preview"
}

/**
 * The designer edits the DRAFT: it autosaves there, and visitors only see it
 * once it is published. Loads the draft first, then mounts the editors.
 */
export function RichPageDesigner(props: DesignerProps) {
  const draft = useAboutRichDraft(props.about.id ?? 0)
  // Seed once: later refetches (after publish / discard) must not remount the editors.
  const [initial, setInitial] = useState<AboutRichDraft | null>(null)
  if (draft.data && !initial) setInitial(draft.data)

  if (initial) return <DraftDesigner {...props} initialDraft={initial} />
  return (
    <div className="bg-muted fixed inset-0 z-50 grid place-items-center" dir="rtl" role="dialog" aria-modal="true" aria-label={S.designer.title}>
      <div className="bg-background flex flex-col items-center gap-3 rounded-xl border p-6 text-sm shadow-lg">
        <p className={draft.isError ? "text-destructive" : "text-muted-foreground"} aria-live="polite">
          {draft.isError ? S.designer.loadFailed : S.designer.loadingDraft}
        </p>
        <div className="flex gap-2">
          {draft.isError ? (
            <Button type="button" size="sm" onClick={() => void draft.refetch()}>
              {S.designer.retry}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={props.onClose}>
            {S.designer.close}
          </Button>
        </div>
      </div>
    </div>
  )
}

function DraftDesigner({
  about,
  onClose,
  initialMode = "edit",
  initialDraft,
}: DesignerProps & { initialDraft: AboutRichDraft }) {
  const aboutId = about.id ?? 0
  const [lang, setLang] = useState<RichLang>("ckb")
  const [device, setDevice] = useState<Device>("desktop")
  const [mode, setMode] = useState<"edit" | "preview">(initialMode)
  const [linkOpen, setLinkOpen] = useState(false)
  const [videoOpen, setVideoOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [animReplay, setAnimReplay] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [tick, setVersion] = useState(0)
  /** Last saved draft HTML per language — the "no unsaved changes" reference. */
  const [baseline, setBaseline] = useState<Record<RichLang, string | null>>({ ckb: null, ku: null })
  /** Server-side draft state: revision, publish status, who saved last. */
  const [meta, setMeta] = useState<AboutRichDraft>(initialDraft)
  const [save, setSave] = useState<SaveState>({ state: "idle" })
  const queryClient = useQueryClient()
  const publishMut = usePublishAboutRichDraft(aboutId)
  const discardMut = useDiscardAboutRichDraft(aboutId)
  const fileRef = useRef<HTMLInputElement>(null)
  /** What the hidden file input is for: insert, replace, or a card at pos. */
  const [filePick, setFilePick] = useState<
    ({ kind: "insert" } | { kind: "replace" } | { kind: "card"; pos: number }) & { at: number }
  >({ kind: "insert", at: 0 })
  const [mediaOpen, setMediaOpen] = useState(false)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  // Node views ask for "any stored image" via hooks.pickMedia — the pending
  // callback gets the chosen URL.
  const [mediaCb, setMediaCb] = useState<((url: string) => void) | null>(null)
  // Open the picker once the request is in state (still inside the click's user activation).
  useLayoutEffect(() => {
    if (filePick.at) fileRef.current?.click()
  }, [filePick])

  const uploadImage = useCallback(async (file: File) => {
    setUploading(true)
    try {
      const [res, size] = await Promise.all([uploadMedia(file, "about"), imageSize(file)])
      return { src: res.fileUrl, ...size }
    } catch (err) {
      toastApiError(err, S.image.uploadFailed)
      throw err
    } finally {
      setUploading(false)
    }
  }, [])

  const hooks = useMemo<RichPageEditorHooks>(
    () => ({
      uploadImage,
      pickCardImage: (pos) => pickFile("card", pos),
      pickMedia: (cb) => {
        setMediaCb(() => cb)
        setMediaOpen(true)
      },
      openLinkDialog: () => setLinkOpen(true),
    }),
    [uploadImage],
  )

  const extensions = useMemo(
    () => ({ ckb: createRichPageEditorExtensions(hooks), ku: createRichPageEditorExtensions(hooks) }),
    [hooks],
  )
  const makeEditor = (l: RichLang) => ({
    extensions: extensions[l],
    content: wrapRichPageSections(draftOf(initialDraft, l)),
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "rc-doc", lang: l, dir: LANG_DIR[l], spellcheck: "true" },
    },
    onCreate: ({ editor }: { editor: Editor }) =>
      setBaseline((b) => ({ ...b, [l]: editorValue(editor) })),
    onUpdate: () => setVersion((v) => v + 1),
  })
  // One editor per language — both stay mounted so each keeps its undo history.
  const ckbEditor = useEditor(makeEditor("ckb"), [hooks])
  const kuEditor = useEditor(makeEditor("ku"), [hooks])
  const editors: Record<RichLang, Editor | null> = { ckb: ckbEditor, ku: kuEditor }
  const editor = editors[lang]

  const dirtyLangs = LANGS.filter(
    (l) => editors[l] && baseline[l] != null && editorValue(editors[l]) !== baseline[l],
  )
  const dirty = dirtyLangs.length > 0
  // Read by window listeners, which outlive a render.
  const dirtyRef = useRef(dirty)
  const onCloseRef = useRef(onClose)
  /** The newest values for async saves, which outlive the render that started them. */
  const latest = useRef({ editors, baseline, revision: meta.revision })
  useEffect(() => {
    dirtyRef.current = dirty
    onCloseRef.current = onClose
    latest.current = { editors, baseline, revision: meta.revision }
  })

  // ── Draft saving ───────────────────────────────────────────────────────────
  const applyMeta = (next: AboutRichDraft) => {
    latest.current.revision = next.revision
    setMeta(next)
    if (next.versionId != null) void queryClient.invalidateQueries({ queryKey: aboutKeys.versions(aboutId) })
  }

  /** Re-seed both editors from a draft (restore / discard / reload). */
  const reseed = (next: AboutRichDraft, only: RichLang[] = LANGS) => {
    const values: Partial<Record<RichLang, string>> = {}
    for (const l of only) {
      const ed = latest.current.editors[l]
      if (!ed) continue
      ed.commands.setContent(wrapRichPageSections(draftOf(next, l)))
      // The new HTML is the truth now — undo must not walk back into the old draft.
      ;(ed.commands as { clearHistory?: () => boolean }).clearHistory?.()
      values[l] = editorValue(ed)
    }
    setBaseline((b) => ({ ...b, ...values }))
    applyMeta(next)
  }

  const inFlight = useRef<Promise<AboutRichDraft | null> | null>(null)
  /**
   * Sends the languages that changed since the last save. One request at a
   * time; a call made meanwhile waits and then sends whatever is newer.
   * Resolves to the saved draft, or null (failed / conflict).
   */
  const persist = async (opts: { checkpoint?: boolean; overwrite?: boolean } = {}) => {
    while (inFlight.current) await inFlight.current
    const run = (async (): Promise<AboutRichDraft | null> => {
      const { editors: eds, baseline: base, revision } = latest.current
      const body: AboutRichDraftSave = { baseRevision: revision, ...opts }
      const sent: Partial<Record<RichLang, string>> = {}
      for (const l of LANGS) {
        const value = editorValue(eds[l])
        if (eds[l] && base[l] != null && value !== base[l]) sent[l] = value
      }
      if (sent.ckb != null) body.richBodyCkb = sent.ckb
      if (sent.ku != null) body.richBodyKmr = sent.ku
      if (!opts.checkpoint && sent.ckb == null && sent.ku == null) return null
      setSave({ state: "saving" })
      try {
        const res = await saveAboutRichDraft(aboutId, body)
        setBaseline((b) => ({ ...b, ...sent }))
        applyMeta(res)
        setSave({ state: "idle" })
        return res
      } catch (err) {
        const conflict = conflictOf(err)
        setSave(conflict ? { state: "conflict", ...conflict } : { state: "error" })
        // Autosave failures show in the status line and retry; an explicit save says so.
        if (!conflict && opts.checkpoint) toastApiError(err, S.designer.saveFailed)
        return null
      }
    })()
    inFlight.current = run
    try {
      return await run
    } finally {
      if (inFlight.current === run) inFlight.current = null
    }
  }
  const persistRef = useRef(persist)
  useEffect(() => {
    persistRef.current = persist
  })

  // Autosave: shortly after typing stops, and regularly while it goes on.
  const firstDirtyAt = useRef<number | null>(null)
  useEffect(() => {
    if (!dirty) {
      firstDirtyAt.current = null
      return
    }
    if (save.state === "conflict" || save.state === "saving") return
    const now = Date.now()
    firstDirtyAt.current ??= now
    const wait =
      save.state === "error"
        ? AUTOSAVE_RETRY_MS
        : Math.min(AUTOSAVE_IDLE_MS, Math.max(0, firstDirtyAt.current + AUTOSAVE_MAX_MS - now))
    const timer = window.setTimeout(() => {
      firstDirtyAt.current = null
      void persistRef.current()
    }, wait)
    return () => window.clearTimeout(timer)
  }, [dirty, tick, save.state])

  // ── Leaving with unsaved changes ───────────────────────────────────────────
  const requestClose = async () => {
    if (dirty && !(await persist()) && !window.confirm(S.designer.leaveConfirm)) return
    onClose()
  }

  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", beforeUnload)
    // Browser Back closes the designer first (and asks when there are edits).
    // Next's own history state is kept so the router treats it as a no-op.
    // A remount right after an unmount (React StrictMode in development) keeps
    // the entry instead of going back — that Back would close the designer.
    if (pendingHistoryBack != null) {
      window.clearTimeout(pendingHistoryBack)
      pendingHistoryBack = null
    } else {
      window.history.pushState({ ...(window.history.state ?? {}), rcDesigner: true }, "")
    }
    let closedByBack = false
    const onPop = () => {
      if (dirtyRef.current && !window.confirm(S.designer.leaveConfirm)) {
        window.history.pushState({ ...(window.history.state ?? {}), rcDesigner: true }, "")
        return
      }
      closedByBack = true
      onCloseRef.current()
    }
    window.addEventListener("popstate", onPop)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("beforeunload", beforeUnload)
      window.removeEventListener("popstate", onPop)
      document.body.style.overflow = prevOverflow
      if (!closedByBack && window.history.state?.rcDesigner) {
        pendingHistoryBack = window.setTimeout(() => {
          pendingHistoryBack = null
          window.history.back()
        }, 0)
      }
    }
  }, [])

  // ── Files: insert / replace / card image — via the media library ───────────
  const pickFile = (kind: "insert" | "replace" | "card", pos?: number) => {
    setFilePick(kind === "card" ? { kind, pos: pos ?? 0, at: 0 } : { kind, at: 0 })
    setMediaOpen(true)
  }

  /** Shared tail of onFile: put `media` (a stored URL + optional size) at the target. */
  const applyMedia = (
    target: typeof filePick,
    media: { src: string; naturalWidth: number | null; naturalHeight: number | null },
  ) => {
    const ed = editor
    if (!ed) return
    const { view } = ed
    if (target.kind === "card") {
      const node = view.state.doc.nodeAt(target.pos)
      if (node?.type.name !== "card") return
      // A new picture needs its own description.
      view.dispatch(view.state.tr.setNodeMarkup(target.pos, undefined, { ...node.attrs, ...media, alt: "" }))
      return
    }
    if (target.kind === "replace") {
      const sel = selectedImage(view.state)
      if (!sel) return
      const tr = view.state.tr.setNodeMarkup(sel.pos, undefined, { ...sel.node.attrs, ...media, alt: "" })
      view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, sel.pos)))
      return
    }
    const pos = view.state.selection.from
    const node = view.state.schema.nodes.pageImage.create(normalizeImageAttrs(media))
    const tr = view.state.tr.insert(pos, node)
    view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView())
    view.focus()
  }

  const onFile = async (file: File | undefined) => {
    const ed = editor
    if (!file || !ed) return
    if (!file.type.startsWith("image/")) {
      toast.error(S.image.uploadFailed)
      return
    }
    const target = filePick
    let res: Awaited<ReturnType<typeof uploadImage>>
    try {
      res = await uploadImage(file)
    } catch {
      return
    }
    applyMedia(target, { src: res.src, naturalWidth: res.width ?? null, naturalHeight: res.height ?? null })
  }

  // ── Save draft / publish / discard ─────────────────────────────────────────
  /** Publishing needs a description on every picture; selects the first one missing. */
  const altComplete = () => {
    for (const l of LANGS) {
      const ed = editors[l]
      if (!ed) continue
      const missing = findMissingAlt(ed)
      if (!missing.length) continue
      setLang(l)
      setMode("edit")
      toast.error(S.designer.altMissing(formatCkbDigits(missing.length)))
      const pos = missing[0]
      const node = ed.state.doc.nodeAt(pos)
      const sel =
        node?.type.name === "pageImage"
          ? NodeSelection.create(ed.state.doc, pos)
          : Selection.near(ed.state.doc.resolve(pos + 2))
      ed.view.dispatch(ed.state.tr.setSelection(sel).scrollIntoView())
      ed.view.focus()
      return false
    }
    return true
  }

  const saveDraft = async () => {
    const res = await persist({ checkpoint: true })
    if (res) toast(res.versionId != null ? S.designer.draftVersionSaved : S.designer.saved)
  }

  const publish = async () => {
    if (!altComplete() || !window.confirm(S.designer.publishConfirm)) return
    if (dirty && !(await persist())) {
      toast.error(S.designer.saveFailed)
      return
    }
    try {
      applyMeta(await publishMut.mutateAsync(latest.current.revision))
      toast(S.designer.published)
    } catch (err) {
      const conflict = conflictOf(err)
      if (conflict) setSave({ state: "conflict", ...conflict })
      else toastApiError(err, S.designer.publishFailed)
    }
  }

  const discard = async () => {
    if (!window.confirm(S.designer.discardConfirm)) return
    // Unsaved edits belong to the draft being discarded — save them so the history keeps them.
    if (dirty && !(await persist())) {
      toast.error(S.designer.saveFailed)
      return
    }
    try {
      reseed(await discardMut.mutateAsync(latest.current.revision))
      toast(S.designer.discarded)
    } catch (err) {
      const conflict = conflictOf(err)
      if (conflict) setSave({ state: "conflict", ...conflict })
      else toastApiError(err, S.designer.discardFailed)
    }
  }

  // ── Conflict: another tab / admin saved a newer draft ─────────────────────
  const loadLatest = async () => {
    if (dirty && !window.confirm(S.designer.conflictLoadConfirm)) return
    try {
      reseed(await getAboutRichDraft(aboutId))
      setSave({ state: "idle" })
    } catch (err) {
      toastApiError(err, S.designer.loadFailed)
    }
  }

  const keepMine = async () => {
    try {
      const fresh = await getAboutRichDraft(aboutId)
      latest.current.revision = fresh.revision
      // Only my changed languages are sent; the newer draft is kept as a version first.
      const res = await persist({ checkpoint: true, overwrite: true })
      if (!res) return
      // A language I did not touch now shows what the other side saved.
      reseed(res, LANGS.filter((l) => editorValue(editors[l]) !== draftOf(res, l) && !dirtyLangs.includes(l)))
      toast(S.designer.conflictKept)
    } catch (err) {
      toastApiError(err, S.designer.saveFailed)
    }
  }

  // ── Version restore: the restored snapshot is now the draft ───────────────
  const handleRestored = (next: AboutRichDraft) => {
    reseed(next)
    setVersionsOpen(false)
  }

  // Ctrl/⌘+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void saveDraft()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const busy = save.state === "saving" || publishMut.isPending || discardMut.isPending
  const hasUnpublished = meta.unpublishedChanges || dirty
  const statusText = uploading
    ? S.image.uploading
    : save.state === "saving"
      ? S.designer.saving
      : save.state === "error"
        ? S.designer.autosaveRetry
        : dirty
          ? S.designer.unsaved
          : meta.updatedAt
            ? S.designer.autosaved(formatServerClock(meta.updatedAt))
            : S.designer.allSaved

  return (
    <div
      className="bg-muted fixed inset-0 z-50 flex flex-col"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={S.designer.title}
    >
      <header className="bg-background flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5">
        <h1 className="text-base font-semibold">{S.designer.title}</h1>

        <div role="tablist" aria-label={S.designer.language} className="bg-muted inline-flex rounded-lg p-[3px]">
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={lang === l}
              onClick={() => setLang(l)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium",
                lang === l ? "bg-background shadow-sm" : "text-foreground/60 hover:text-foreground",
              )}
            >
              {l === "ckb" ? NS.lang.ckb : NS.lang.kmr}
              {dirtyLangs.includes(l) ? <span className="text-primary ms-1">•</span> : null}
            </button>
          ))}
        </div>

        <div role="radiogroup" aria-label={S.designer.device} className="bg-muted inline-flex rounded-lg p-[3px]">
          {DEVICES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={device === id}
              title={label}
              onClick={() => setDevice(id)}
              className={cn(
                "flex items-center gap-1 rounded-md px-2.5 py-1 text-xs",
                device === id ? "bg-background shadow-sm" : "text-foreground/60 hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              <span className="hidden md:inline">{label}</span>
            </button>
          ))}
        </div>

        <div className="bg-muted inline-flex rounded-lg p-[3px]">
          {(["edit", "preview"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "flex items-center gap-1 rounded-md px-2.5 py-1 text-xs",
                mode === m ? "bg-background shadow-sm" : "text-foreground/60 hover:text-foreground",
              )}
            >
              {m === "edit" ? <PencilSquareIcon className="size-4" /> : <EyeIcon className="size-4" />}
              {m === "edit" ? S.designer.edit : S.designer.preview}
            </button>
          ))}
        </div>

        <span
          className={cn(
            "text-xs",
            save.state === "error"
              ? "text-destructive"
              : dirty
                ? "text-amber-600 dark:text-amber-400"
                : "text-muted-foreground",
          )}
          aria-live="polite"
        >
          {statusText}
        </span>

        <div className="ms-auto flex items-center gap-2">
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px]",
              meta.richPublished
                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            {meta.richPublished ? S.published : S.notPublished}
          </span>
          {meta.richPublished ? (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px]",
                hasUnpublished ? "border-amber-500/40 text-amber-700 dark:text-amber-400" : "text-muted-foreground",
              )}
            >
              {hasUnpublished ? S.designer.unpublishedChanges : S.designer.sameAsSite}
            </span>
          ) : null}
          {editor ? <LinksPanel editor={editor} /> : null}
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={S.versions.open}
            title={S.versions.open}
            onClick={() => setVersionsOpen(true)}
          >
            <ClockIcon className="size-4" />
          </Button>
          {meta.unpublishedChanges && meta.richPublished ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void discard()}>
              <ArrowUturnLeftIcon className="size-4" />
              <span className="hidden lg:inline">{S.designer.discard}</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            title={S.designer.saveDraftTitle}
            onClick={() => void saveDraft()}
          >
            {save.state === "saving" ? S.designer.saving : S.designer.saveDraft}
          </Button>
          <Button
            type="button"
            disabled={busy || save.state === "conflict" || (meta.richPublished && !hasUnpublished)}
            onClick={() => void publish()}
          >
            {S.designer.publish}
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={S.designer.close} title={S.designer.close} onClick={() => void requestClose()}>
            <XMarkIcon className="size-5" />
          </Button>
        </div>
      </header>

      {save.state === "conflict" ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 border-b border-amber-500/40 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <span className="font-medium">{S.designer.conflict}</span>
          {save.by || save.at ? (
            <span className="text-xs opacity-80">
              {S.designer.conflictBy(save.by || S.versions.byUnknown, formatServerTime(save.at))}
            </span>
          ) : null}
          <div className="ms-auto flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void loadLatest()}>
              {S.designer.conflictLoad}
            </Button>
            <Button type="button" size="sm" onClick={() => void keepMine()}>
              {S.designer.conflictKeep}
            </Button>
          </div>
        </div>
      ) : null}

      {mode === "edit" && editor ? (
        <MainToolbar
          editor={editor}
          onInsertImage={() => pickFile("insert")}
          onOpenLink={() => setLinkOpen(true)}
          onOpenVideo={() => setVideoOpen(true)}
        />
      ) : (
        <p className="bg-background text-muted-foreground border-b px-4 py-2 text-xs">
          <InformationCircleIcon className="me-1 inline size-4" />
          {S.designer.previewHint} · {S.designer.heroNote}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ms-3 h-6 px-2 text-[11px]"
            onClick={() => setAnimReplay((k) => k + 1)}
          >
            {S.designer.playAnimations}
          </Button>
        </p>
      )}

      <div className="rc-stage min-h-0 flex-1 overflow-auto px-4 py-6">
        {mode === "preview" ? (
          <RichPagePreview html={editorValue(editor)} lang={lang} device={device} replay={animReplay} />
        ) : (
          <DeviceFrame
            device={device}
            className="rc-editor-frame"
            overlay={
              editor ? (
                <>
                  <ColumnsOverlay key={`${lang}-cols`} editor={editor} />
                  <ImageOverlay key={lang} editor={editor} />
                </>
              ) : null
            }
          >
            {LANGS.map((l) => (
              <div key={l} hidden={l !== lang}>
                {editors[l] ? <EditorContent editor={editors[l]} /> : null}
              </div>
            ))}
          </DeviceFrame>
        )}
      </div>

      {editor && mode === "edit" ? (
        <>
          <ImageToolbar
            editor={editor}
            onReplace={() => pickFile("replace")}
            onCrop={(src) => setCropSrc(src)}
          />
          <CardToolbar editor={editor} onPickImage={(pos) => hooks.pickCardImage(pos)} />
          <ColumnsToolbar editor={editor} />
          <TextBoxToolbar editor={editor} />
          <FreeItemToolbar editor={editor} />
          <AboutBlockToolbar editor={editor} onPickMedia={hooks.pickMedia} />
          <LinkDialog editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />
          <VideoDialog editor={editor} open={videoOpen} onOpenChange={setVideoOpen} />
        </>
      ) : null}

      {versionsOpen ? (
        <VersionsPanel
          aboutId={aboutId}
          lang={lang}
          currentHtml={editorValue(editor)}
          beforeRestore={async () => !dirty || (await persist()) != null}
          onClose={() => setVersionsOpen(false)}
          onRestored={handleRestored}
        />
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void onFile(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      {cropSrc ? (
        <CropDialog
          src={cropSrc}
          open={!!cropSrc}
          onOpenChange={(o) => !o && setCropSrc(null)}
          onDone={(file) => {
            setCropSrc(null)
            void (async () => {
              const res = await uploadImage(file)
              applyMedia(
                { kind: "replace", at: 0 },
                { src: res.src, naturalWidth: res.width ?? null, naturalHeight: res.height ?? null },
              )
            })()
          }}
        />
      ) : null}

      <MediaLibraryDialog
        open={mediaOpen}
        onOpenChange={(o) => {
          setMediaOpen(o)
          if (!o) setMediaCb(null)
        }}
        onUpload={() => {
          // Same target, but now the OS picker runs the upload path.
          setFilePick((p) => ({ ...p, at: Date.now() }))
          setMediaOpen(false)
        }}
        onPick={(url) => {
          const cb = mediaCb
          setMediaCb(null)
          setMediaOpen(false)
          if (cb) {
            cb(url)
          } else {
            applyMedia(filePick, { src: url, naturalWidth: null, naturalHeight: null })
          }
        }}
      />
    </div>
  )
}
