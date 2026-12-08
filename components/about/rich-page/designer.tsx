"use client"

// First: puts the English dictionary in place (when chosen) before any other designer module reads its labels.
import "@/components/about/rich-page/lang-boot"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { EditorContent, useEditor, type Editor } from "@tiptap/react"
import { NodeSelection, Selection } from "@tiptap/pm/state"
import {
  ArrowUturnLeftIcon,
  ClockIcon,
  ClipboardDocumentIcon,
  ComputerDesktopIcon,
  Cog6ToothIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  EyeIcon,
  InformationCircleIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  PencilSquareIcon,
  Squares2X2Icon,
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
import { ToolsDock, useToolsOpen } from "@/components/about/rich-page/tools-dock"
import {
  DeviceFrame,
  LANG_DIR,
  RichPagePreview,
  type Device,
  type RichLang,
} from "@/components/about/rich-page/frame"
import { ColumnsOverlay } from "@/components/about/rich-page/columns-overlay"
import { ImageOverlay } from "@/components/about/rich-page/image-overlay"
import { PageRuler } from "@/components/about/rich-page/page-ruler"
import { applyUiLanguage, restoreUiLanguage } from "@/components/about/rich-page/apply-ui-lang"
import { UI_DIR, UI_LANG, switchUiLang } from "@/components/about/rich-page/ui-lang"
import { EditorContextMenu } from "@/components/about/rich-page/context-menu"
import { HotspotsDialog } from "@/components/about/rich-page/hotspots-dialog"
import { TextBoxPlacer } from "@/components/about/rich-page/text-box-tool"
import { dragHasFiles, dropFiles } from "@/components/about/rich-page/file-drop"
import { HoverLabel } from "@/components/about/rich-page/hover-label"
import { LockBanner, useEditLock } from "@/components/about/rich-page/edit-lock"
import { setSnippets } from "@/components/about/rich-page/snippet-store"
import { PublishDialog } from "@/components/about/rich-page/publish-dialog"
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
import { TextStylesPanel } from "@/components/about/rich-page/text-styles-panel"
import {
  Breadcrumb,
  CheckerPanel,
  OutlinePanel,
  selectAt,
  ShortcutsPanel,
  useChecker,
} from "@/components/about/rich-page/editor-aids"
import { setBlockOutlines } from "@/components/about/rich-page/text-extensions"
import { downloadText, ImportDialog, PageIoMenu, stamp } from "@/components/about/rich-page/page-io"
import { PageSettingsPanel } from "@/components/about/rich-page/page-settings-panel"
import { SavedColorsContext } from "@/components/about/rich-page/text-ui"
import { buildExport, type PageExport } from "@/lib/rich-page-export"
import { runChecks, SEVERITY } from "@/lib/rich-page-checker"
import { ctxOf, SelectionBar } from "@/components/about/rich-page/text-toolbar"
import { FindReplaceBar, WritingStatus } from "@/components/about/rich-page/writing-tools"
import { CropDialog } from "@/components/about/rich-page/crop-dialog"
import { Button } from "@/components/ui/button"
import {
  useAboutRichDraft,
  useDiscardAboutRichDraft,
  usePublishAboutRichDraft,
} from "@/hooks/useAbout"
import { aboutKeys } from "@/lib/about-query-keys"
import { formatUiDigits as formatCkbDigits } from "@/components/about/rich-page/ui-lang"
import {
  clearFormatting,
  countCustomStyleUses,
  newCustomStyleId,
  setCustomStyle,
  stylePropsFromSelection,
} from "@/lib/rich-page-text-commands"
import { MAX_CUSTOM_STYLES, normalizeTextStyles, type TextStyles } from "@/lib/rich-page/formats"
import { normalizeImageAttrs } from "@/lib/rich-page/schema"
import { wrapRichPageSections } from "@/lib/rich-page/text"
import { toastApiError } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { formatSiteTime } from "@/lib/site-time"
import {
  cancelAboutPreviewLink,
  createAboutPreviewLink,
  getAboutRichDraft,
  saveAboutRichDraft,
  scheduleAboutRich,
} from "@/services/aboutService"
import { uploadMedia } from "@/services/mediaService"
import type { AboutDto, AboutRichDraft, AboutRichDraftSave } from "@/types/about"

const S = NS.richPage
const Z = S.zoom

/** Canvas zoom stops (spec §10: 50%–200%). */
const ZOOM_STEPS = [50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200]
const stepZoom = (z: number, dir: 1 | -1) => {
  const i = dir === 1 ? ZOOM_STEPS.findIndex((v) => v > z) : ZOOM_STEPS.findLastIndex((v) => v < z)
  return i < 0 ? z : ZOOM_STEPS[i]
}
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

/** Unsaved edits are mirrored here so a crashed tab or a closed laptop loses nothing (§16.9). */
type Recovery = { savedAt: number; ckb: string; ku: string; styles: TextStyles }
const recoveryKey = (aboutId: number) => `khi-about-recovery-${aboutId}`
const readRecovery = (aboutId: number, saved: AboutRichDraft): Recovery | null => {
  try {
    const raw = window.localStorage.getItem(recoveryKey(aboutId))
    if (!raw) return null
    const r = JSON.parse(raw) as Recovery
    if (typeof r.ckb !== "string" || typeof r.ku !== "string") return null
    const same = r.ckb === saved.richBodyCkb && r.ku === saved.richBodyKmr && JSON.stringify(r.styles) === JSON.stringify(saved.settings)
    return same ? null : { ...r, styles: normalizeTextStyles(r.styles) }
  } catch {
    return null
  }
}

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

/** A 409 because another admin holds the editing lock (details.holder), not because of a newer revision. */
function lockedBy(err: unknown): string | null {
  if (!isAxiosError(err) || err.response?.status !== 409) return null
  const details = (err.response.data as { details?: Record<string, unknown> } | undefined)?.details ?? {}
  return typeof details.holder === "string" ? details.holder : null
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
  // The admin page behind the designer stays Sorani: hand its text back when the designer closes
  // (and take the English back on every open — the first one was applied by lang-boot).
  useState(() => applyUiLanguage())
  useLayoutEffect(() => {
    // Also here, so React's dev-mode unmount/remount (which runs the cleanup below) leaves English in place.
    applyUiLanguage()
    return restoreUiLanguage
  }, [])
  const draft = useAboutRichDraft(props.about.id ?? 0)
  // Seed once: later refetches (after publish / discard) must not remount the editors.
  const [initial, setInitial] = useState<AboutRichDraft | null>(null)
  if (draft.data && !initial) setInitial(draft.data)

  if (initial) return <DraftDesigner {...props} initialDraft={initial} />
  return (
    <div className="bg-muted fixed inset-0 z-50 grid place-items-center" dir={UI_DIR} role="dialog" aria-modal="true" aria-label={S.designer.title}>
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
  /** The page's text styles (spec §4.5) and what was last saved. */
  const [styles, setStyles] = useState<TextStyles>(initialDraft.settings)
  const [baselineStyles, setBaselineStyles] = useState(JSON.stringify(initialDraft.settings))
  const [stylesOpen, setStylesOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  /** One side panel at a time: text styles / checker / outline. */
  const [panel, setPanel] = useState<null | "checker" | "outline" | "settings">(null)
  const [outlines, setOutlines] = useState(false)
  /** Canvas zoom in percent (spec §10: 50–200%) and the free-layout grid. */
  const [zoomPct, setZoomPct] = useState(100)
  const [grid, setGrid] = useState(true)
  /** Files are being dragged over the page: show the drop hint. */
  const [fileDrag, setFileDrag] = useState(false)
  /** "Add text box" is armed: the next click or dragged rectangle on the page creates it there. */
  const [placing, setPlacing] = useState(false)
  /** The picture whose hotspots are being edited (document position), if the dialog is open. */
  const [hotspotPos, setHotspotPos] = useState<number | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [importing, setImporting] = useState<PageExport | null>(null)
  const [recovery, setRecovery] = useState<Recovery | null>(() => readRecovery(about.id ?? 0, initialDraft))
  /** Server-side draft state: revision, publish status, who saved last. */
  const [meta, setMeta] = useState<AboutRichDraft>(initialDraft)
  const [save, setSave] = useState<SaveState>({ state: "idle" })
  const queryClient = useQueryClient()
  const publishMut = usePublishAboutRichDraft(aboutId)
  const discardMut = useDiscardAboutRichDraft(aboutId)
  const [publishOpen, setPublishOpen] = useState(false)
  /** One admin edits at a time (§16.8): this window asks for the lock and may go read-only. */
  const lock = useEditLock(aboutId)
  const lockRef = useRef(lock)
  useEffect(() => {
    lockRef.current = lock
  })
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

  /** Audio and PDF files go through the same upload service as pictures. */
  const uploadAnyFile = useCallback(async (file: File) => {
    try {
      return (await uploadMedia(file, "about")).fileUrl
    } catch (err) {
      toastApiError(err, S.blocks.media.uploadFailed)
      throw err
    }
  }, [])

  const hooks = useMemo<RichPageEditorHooks>(
    () => ({
      uploadImage,
      pickCardImage: (pos) => pickFile("card", pos),
      uploadFile: uploadAnyFile,
      pickMedia: (cb) => {
        setMediaCb(() => cb)
        setMediaOpen(true)
      },
      openLinkDialog: () => setLinkOpen(true),
    }),
    [uploadImage, uploadAnyFile],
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
  // Esc closes the floating bars (every bar also has its own ✕); a click on the page brings them back.
  const [toolsOpen, setToolsOpen] = useToolsOpen()
  const { issues, rescan } = useChecker(editor)

  const dirtyLangs = LANGS.filter(
    (l) => editors[l] && baseline[l] != null && editorValue(editors[l]) !== baseline[l],
  )
  const stylesJson = JSON.stringify(styles)
  // The editors' snippet chips show the page's current texts and follow every change.
  useEffect(() => {
    setSnippets(styles.snippets)
  }, [styles.snippets])
  const stylesDirty = stylesJson !== baselineStyles
  const dirty = dirtyLangs.length > 0 || stylesDirty
  // Read by window listeners, which outlive a render.
  const dirtyRef = useRef(dirty)
  const onCloseRef = useRef(onClose)
  /** The newest values for async saves, which outlive the render that started them. */
  const latest = useRef({ editors, baseline, revision: meta.revision, styles, baselineStyles, meta })
  useEffect(() => {
    dirtyRef.current = dirty
    onCloseRef.current = onClose
    latest.current = { editors, baseline, revision: meta.revision, styles, baselineStyles, meta }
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
    setStyles(next.settings)
    setBaselineStyles(JSON.stringify(next.settings))
    latest.current.styles = next.settings
    latest.current.baselineStyles = JSON.stringify(next.settings)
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
      const { editors: eds, baseline: base, revision, styles: st, baselineStyles: bs } = latest.current
      // Read-only (another admin is editing): nothing is sent, nothing can be overwritten.
      if (lockRef.current.readOnly) return null
      const body: AboutRichDraftSave = { baseRevision: revision, lockSession: lockRef.current.session, ...opts }
      const sentStyles = JSON.stringify(st)
      const stylesChanged = sentStyles !== bs
      if (stylesChanged) body.settings = st
      const sent: Partial<Record<RichLang, string>> = {}
      for (const l of LANGS) {
        const value = editorValue(eds[l])
        if (eds[l] && base[l] != null && value !== base[l]) sent[l] = value
      }
      if (sent.ckb != null) body.richBodyCkb = sent.ckb
      if (sent.ku != null) body.richBodyKmr = sent.ku
      if (!opts.checkpoint && sent.ckb == null && sent.ku == null && !stylesChanged) return null
      setSave({ state: "saving" })
      try {
        const res = await saveAboutRichDraft(aboutId, body)
        setBaseline((b) => ({ ...b, ...sent }))
        if (stylesChanged) {
          setBaselineStyles(sentStyles)
          latest.current.baselineStyles = sentStyles
        }
        applyMeta(res)
        setSave({ state: "idle" })
        return res
      } catch (err) {
        const holder = lockedBy(err)
        if (holder) {
          // Another admin took the lock: this window becomes read-only, its text stays on screen.
          lockRef.current.loseTo(holder)
          setSave({ state: "idle" })
          return null
        }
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
    if (save.state === "conflict" || save.state === "saving" || lock.readOnly) return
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
  }, [dirty, tick, save.state, stylesJson, lock.readOnly])

  // Read-only while another admin holds the lock: typing is switched off in both editors.
  useEffect(() => {
    for (const l of LANGS) {
      const ed = editors[l]
      if (ed && !ed.isDestroyed) ed.setEditable(!lock.readOnly)
    }
  }, [lock.readOnly, ckbEditor, kuEditor]) // eslint-disable-line react-hooks/exhaustive-deps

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

  /**
   * Publishes the draft (the dialog has already confirmed): saves unsaved
   * edits first, then copies the stored draft to the site. True when it went live.
   */
  const publishCore = async (): Promise<boolean> => {
    if (!altComplete()) {
      setPublishOpen(false)
      return false
    }
    if (dirty && !(await persist())) {
      toast.error(S.designer.saveFailed)
      return false
    }
    try {
      applyMeta(await publishMut.mutateAsync({ baseRevision: latest.current.revision, lockSession: lock.session }))
      toast(S.designer.published)
      return true
    } catch (err) {
      const holder = lockedBy(err)
      const conflict = conflictOf(err)
      if (holder) lock.loseTo(holder)
      else if (conflict) setSave({ state: "conflict", ...conflict })
      else toastApiError(err, S.designer.publishFailed)
      return false
    }
  }

  /** Schedule (iso) or cancel (null) — the stored draft at that moment goes live. */
  const scheduleCore = async (iso: string | null) => {
    if (dirty && !(await persist())) throw new Error("save failed")
    applyMeta(await scheduleAboutRich(aboutId, iso))
  }

  const createLinkCore = async (hours: number) => {
    // The link shows what is saved, so unsaved edits are saved first.
    if (dirty && !(await persist())) throw new Error("save failed")
    const link = await createAboutPreviewLink(aboutId, hours)
    applyMeta({ ...latest.current.meta, previewActive: true, previewExpiresAt: link.expiresAt, previewBy: link.createdBy })
    return link
  }

  const cancelLinkCore = async () => {
    applyMeta(await cancelAboutPreviewLink(aboutId))
  }

  const jumpTo = (l: RichLang, pos: number) => {
    setPublishOpen(false)
    setMode("edit")
    setLang(l)
    window.setTimeout(() => {
      const ed = latest.current.editors[l]
      if (ed && !ed.isDestroyed) selectAt(ed, pos)
    }, 60)
  }

  const discard = async () => {
    if (!window.confirm(S.designer.discardConfirm)) return
    // Unsaved edits belong to the draft being discarded — save them so the history keeps them.
    if (dirty && !(await persist())) {
      toast.error(S.designer.saveFailed)
      return
    }
    try {
      reseed(await discardMut.mutateAsync({ baseRevision: latest.current.revision, lockSession: lock.session }))
      toast(S.designer.discarded)
    } catch (err) {
      const holder = lockedBy(err)
      const conflict = conflictOf(err)
      if (holder) lock.loseTo(holder)
      else if (conflict) setSave({ state: "conflict", ...conflict })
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
      } else if (e.key === "?" && !(e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))) {
        e.preventDefault()
        setShortcutsOpen(true)
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f" && mode === "edit") {
        // The browser's own find can't see inside the designer's two editors.
        e.preventDefault()
        setFindOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  // Block outlines are a view setting of both editors.
  useEffect(() => {
    for (const l of LANGS) {
      const ed = editors[l]
      if (ed && !ed.isDestroyed) setBlockOutlines(ed, outlines)
    }
  }, [outlines, ckbEditor, kuEditor]) // eslint-disable-line react-hooks/exhaustive-deps

  // Focus mode also asks the browser for full screen (best effort).
  useEffect(() => {
    if (focusMode) void document.documentElement.requestFullscreen?.().catch(() => {})
    else if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {})
  }, [focusMode])
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setFocusMode(false)
    }
    document.addEventListener("fullscreenchange", onFs)
    return () => document.removeEventListener("fullscreenchange", onFs)
  }, [])

  // Mirror unsaved edits to the browser; drop the mirror once everything is saved.
  useEffect(() => {
    if (recovery) return // the offer is still open — don't overwrite what it would restore
    const key = recoveryKey(aboutId)
    if (!dirty) {
      try {
        window.localStorage.removeItem(key)
      } catch {
        // Storage blocked — recovery just isn't available.
      }
      return
    }
    const timer = window.setTimeout(() => {
      try {
        const snap: Recovery = { savedAt: Date.now(), ckb: editorValue(ckbEditor), ku: editorValue(kuEditor), styles }
        window.localStorage.setItem(key, JSON.stringify(snap))
      } catch {
        // Quota or blocked storage: skip.
      }
    }, 1200)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, tick, stylesJson, recovery])

  const restoreRecovery = () => {
    if (!recovery) return
    ckbEditor?.commands.setContent(wrapRichPageSections(recovery.ckb))
    kuEditor?.commands.setContent(wrapRichPageSections(recovery.ku))
    setStyles(recovery.styles)
    setRecovery(null)
    toast(S.recovery.restored)
  }
  const discardRecovery = () => {
    try {
      window.localStorage.removeItem(recoveryKey(aboutId))
    } catch {
      // ignore
    }
    setRecovery(null)
  }

  // ── Whole-page export / import (§16.9) ─────────────────────────────────────
  const exportPage = () => {
    const data = buildExport({ ckb: editorValue(ckbEditor), ku: editorValue(kuEditor), settings: styles })
    downloadText(`about-page-${stamp()}.json`, JSON.stringify(data, null, 2))
    toast(S.pageIo.exportDone)
  }
  const confirmImport = async () => {
    const data = importing
    if (!data || !ckbEditor || !kuEditor) return
    // The page as it is now goes into the history first; old versions are never touched. Always —
    // a draft that is saved but newer than the last version (autosaves leave one only every few
    // minutes) would otherwise be replaced without a version of its own.
    if (!(await persist({ checkpoint: true }))) {
      toast.error(S.designer.saveFailed)
      setImporting(null)
      return
    }
    ckbEditor.commands.setContent(wrapRichPageSections(data.ckb))
    kuEditor.commands.setContent(wrapRichPageSections(data.ku))
    setStyles(data.settings)
    setImporting(null)
    // Wait one frame so the save sees the imported documents, then record the new version.
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    await new Promise((r) => setTimeout(r, 0))
    const saved = await persistRef.current({ checkpoint: true })
    if (saved) toast(S.pageIo.imported)
  }

  /** "Copy layout from the other language": replaces this language's page after confirming. */
  const copyLayout = () => {
    const other: RichLang = lang === "ckb" ? "ku" : "ckb"
    const from = editors[other]
    const to = editors[lang]
    if (!from || !to) return
    if (from.isEmpty) {
      toast.error(S.copyLayout.sameEmpty)
      return
    }
    const name = (l: RichLang) => (l === "ckb" ? S.copyLayout.ckb : S.copyLayout.ku)
    if (!window.confirm(S.copyLayout.confirm(name(other), name(lang)))) return
    // One transaction, so Ctrl+Z brings the old page back.
    to.commands.setContent(from.getHTML())
    toast(S.copyLayout.done, { action: { label: S.deletes.undo, onClick: () => to.commands.undo() } })
  }

  /** "Save as a named style": the selection's look becomes a reusable custom style. */
  const saveAsStyle = () => {
    if (!editor) return
    if (styles.custom.length >= MAX_CUSTOM_STYLES) {
      toast.error(S.text.inline.tooManyStyles)
      return
    }
    const name = window.prompt(S.text.inline.saveAsStylePrompt, S.text.inline.saveAsStyleDefault)?.trim()
    if (!name) return
    const id = newCustomStyleId(styles.custom.map((c) => c.id))
    const props = stylePropsFromSelection(editor.state)
    setStyles(normalizeTextStyles({ ...styles, custom: [...styles.custom, { id, name: name.slice(0, 60), props }] }))
    // The new style now carries that look: swap the manual formatting for it.
    clearFormatting(ctxOf(editor), true)
    setCustomStyle(ctxOf(editor), id)
    toast(S.text.inline.savedAsStyle)
  }
  const customUses = useMemo(() => {
    const total: Record<string, number> = {}
    for (const l of LANGS) {
      const ed = editors[l]
      if (!ed) continue
      for (const [id, n] of Object.entries(countCustomStyleUses(ed.state.doc))) total[id] = (total[id] ?? 0) + n
    }
    return total
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ckbEditor, kuEditor])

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

  const savedColors = {
    saved: styles.saved,
    saveColor: (c: string) => {
      const cur = styles.saved ?? { colors: [], gradients: [] }
      setStyles(normalizeTextStyles({ ...styles, saved: { ...cur, colors: [...cur.colors, c] } }))
    },
    saveGradient: (g: string) => {
      const cur = styles.saved ?? { colors: [], gradients: [] }
      setStyles(normalizeTextStyles({ ...styles, saved: { ...cur, gradients: [...cur.gradients, g] } }))
    },
  }

  return (
    <SavedColorsContext.Provider value={savedColors}>
    <div
      className="bg-muted fixed inset-0 z-50 flex flex-col"
      dir={UI_DIR}
      role="dialog"
      aria-modal="true"
      aria-label={S.designer.title}
    >
      <header className={cn("bg-background flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5", focusMode && "hidden")}>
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

        <button
          type="button"
          title="Designer language · زمانی دیزاینەر"
          aria-label="Designer language · زمانی دیزاینەر"
          dir="ltr"
          onClick={async () => {
            // Save first: switching reloads the page (so every label is read fresh).
            if (dirty) {
              try {
                await persist()
              } catch {
                // the browser keeps a recovery copy of unsaved edits
              }
            }
            switchUiLang(UI_LANG === "en" ? "ckb" : "en")
          }}
          className="bg-muted text-foreground/80 hover:text-foreground rounded-lg px-2.5 py-1 text-xs font-medium"
        >
          {UI_LANG === "en" ? "کوردی" : "English"}
        </button>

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

        {mode === "edit" ? (
          <div role="group" aria-label={Z.group} className="bg-muted inline-flex items-center rounded-lg p-[3px]">
            <button
              type="button"
              title={Z.out}
              aria-label={Z.out}
              disabled={zoomPct <= ZOOM_STEPS[0]}
              onClick={() => setZoomPct((z) => stepZoom(z, -1))}
              className="text-foreground/70 hover:text-foreground rounded-md px-1.5 py-1 disabled:opacity-30"
            >
              <MagnifyingGlassMinusIcon className="size-4" />
            </button>
            <button
              type="button"
              title={Z.reset}
              onClick={() => setZoomPct(100)}
              className="min-w-11 rounded-md px-1 py-1 text-center text-xs tabular-nums"
              dir="ltr"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              title={Z.in}
              aria-label={Z.in}
              disabled={zoomPct >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              onClick={() => setZoomPct((z) => stepZoom(z, 1))}
              className="text-foreground/70 hover:text-foreground rounded-md px-1.5 py-1 disabled:opacity-30"
            >
              <MagnifyingGlassPlusIcon className="size-4" />
            </button>
            <button
              type="button"
              title={grid ? Z.gridOn : Z.gridOff}
              aria-label={Z.grid}
              aria-pressed={grid}
              onClick={() => setGrid((g) => !g)}
              className={cn(
                "ms-0.5 rounded-md px-1.5 py-1",
                grid ? "bg-background shadow-sm" : "text-foreground/60 hover:text-foreground",
              )}
            >
              <Squares2X2Icon className="size-4" />
            </button>
          </div>
        ) : null}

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
            aria-label={S.pageSettings.open}
            title={S.pageSettings.open}
            aria-pressed={panel === "settings"}
            onClick={() => {
              setPanel((p) => (p === "settings" ? null : "settings"))
              setStylesOpen(false)
            }}
          >
            <Cog6ToothIcon className="size-4" />
          </Button>
          <PageIoMenu onExport={exportPage} onPicked={setImporting} />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={S.copyLayout.action(lang === "ckb" ? S.copyLayout.ku : S.copyLayout.ckb)}
            title={S.copyLayout.action(lang === "ckb" ? S.copyLayout.ku : S.copyLayout.ckb)}
            onClick={copyLayout}
          >
            <ClipboardDocumentIcon className="size-4" />
          </Button>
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
          {meta.scheduledAt ? (
            <span className="rounded-full border border-sky-500/40 px-2 py-0.5 text-[11px] text-sky-700 dark:text-sky-400" title={S.publishDialog.scheduled(formatSiteTime(meta.scheduledAt))}>
              {formatSiteTime(meta.scheduledAt)}
            </span>
          ) : null}
          <Button
            type="button"
            disabled={busy || save.state === "conflict" || lock.readOnly}
            title={S.publishDialog.open}
            onClick={() => setPublishOpen(true)}
          >
            {S.designer.publish}
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={S.designer.close} title={S.designer.close} onClick={() => void requestClose()}>
            <XMarkIcon className="size-5" />
          </Button>
        </div>
      </header>

      <LockBanner
        lock={lock}
        onRetry={() => {
          void lock.retry().then((mine) => {
            if (mine) void loadLatest()
            else toast(S.lock.stillBusy)
          })
        }}
        onTakeOver={() => {
          if (!window.confirm(S.lock.takeOverConfirm(lock.holder ?? "—"))) return
          void lock.takeOver().then(() => {
            toast(S.lock.taken)
            // The other admin's saves are the truth now: show them.
            void loadLatest()
          })
        }}
      />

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

      {recovery ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-sky-500/40 bg-sky-50 px-4 py-2 text-sm text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          <span>{S.recovery.found(new Date(recovery.savedAt).toLocaleString())}</span>
          <div className="ms-auto flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={discardRecovery}>
              {S.recovery.discard}
            </Button>
            <Button type="button" size="sm" onClick={restoreRecovery}>
              {S.recovery.restore}
            </Button>
          </div>
        </div>
      ) : null}

      {importing ? (
        <ImportDialog
          data={importing}
          current={{ ckb: editorValue(ckbEditor), ku: editorValue(kuEditor) }}
          onConfirm={() => void confirmImport()}
          onClose={() => setImporting(null)}
        />
      ) : null}

      {mode === "edit" && editor ? (
        <div inert={lock.readOnly} className={cn(lock.readOnly && "opacity-60")}>
          <MainToolbar
            editor={editor}
            lang={lang}
            styles={styles}
            onInsertImage={() => pickFile("insert")}
            onOpenLink={() => setLinkOpen(true)}
            onOpenVideo={() => setVideoOpen(true)}
            onSaveAsStyle={saveAsStyle}
            onStylesChange={setStyles}
            onToggleStyles={() => {
              setStylesOpen((o) => !o)
              setPanel(null)
            }}
            onToggleFind={() => setFindOpen((o) => !o)}
            stylesOpen={stylesOpen}
            findOpen={findOpen}
            checker={issues}
            onToggleChecker={() => {
              rescan()
              setPanel((p) => (p === "checker" ? null : "checker"))
              setStylesOpen(false)
            }}
            checkerOpen={panel === "checker"}
            onToggleOutline={() => {
              setPanel((p) => (p === "outline" ? null : "outline"))
              setStylesOpen(false)
            }}
            outlineOpen={panel === "outline"}
            outlines={outlines}
            onToggleOutlines={() => setOutlines((o) => !o)}
            onShortcuts={() => setShortcutsOpen(true)}
            focusMode={focusMode}
            onToggleFocus={() => setFocusMode((f) => !f)}
            onPlaceTextBox={() => setPlacing((p) => !p)}
            placingTextBox={placing}
            toolsOpen={toolsOpen}
            onToggleTools={() => setToolsOpen(!toolsOpen)}
          />
          <ToolsDock
            editor={editor}
            open={toolsOpen && !lock.readOnly}
            onClose={() => setToolsOpen(false)}
            hooks={{
              onReplaceImage: () => pickFile("replace"),
              onCrop: (src) => setCropSrc(src),
              onHotspots: (pos) => setHotspotPos(pos),
              onPickCardImage: (pos) => hooks.pickCardImage(pos),
              onPickMedia: hooks.pickMedia,
              onUploadFile: uploadAnyFile,
            }}
          />
          <Breadcrumb editor={editor} />
          {findOpen ? <FindReplaceBar key={lang} editor={editor} onClose={() => setFindOpen(false)} /> : null}
        </div>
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

      <div
        className={cn("rc-stage relative min-h-0 flex-1 overflow-auto px-4 pb-6", mode === "preview" && "pt-6")}
        onDragEnter={(e) => {
          if (mode === "edit" && dragHasFiles(e)) setFileDrag(true)
        }}
        onDragOver={(e) => {
          // Without this the browser would open a dropped file instead of handing it to the page.
          if (mode === "edit" && dragHasFiles(e)) {
            e.preventDefault()
            e.dataTransfer.dropEffect = "copy"
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileDrag(false)
        }}
        onDrop={(e) => {
          setFileDrag(false)
          // Inside the page the editor already took it (and said so with preventDefault).
          if (e.defaultPrevented || mode !== "edit" || !editor || !dragHasFiles(e)) return
          e.preventDefault()
          dropFiles(editor.view, Array.from(e.dataTransfer.files), { clientX: e.clientX, clientY: e.clientY, alt: e.altKey })
        }}
      >
        {fileDrag ? (
          <div
            aria-hidden
            className="border-primary bg-primary/5 pointer-events-none fixed inset-x-6 bottom-6 top-40 z-[40] grid place-items-center rounded-2xl border-2 border-dashed"
          >
            <div className="bg-background/95 rounded-xl border px-5 py-3 text-center shadow-lg">
              <p className="text-sm font-semibold">{S.float.dropHere}</p>
              <p className="text-muted-foreground mt-0.5 text-xs">{S.float.dropHint}</p>
            </div>
          </div>
        ) : null}
        {mode === "preview" ? (
          <RichPagePreview html={editorValue(editor)} lang={lang} device={device} replay={animReplay} textStyles={styles} />
        ) : (
          <div
            data-zoom={zoomPct / 100}
            // `width` keeps the page's own layout width: zooming scales the page like a sheet of paper
            // instead of re-flowing it into a wider or narrower column.
            style={{
              zoom: zoomPct / 100,
              width: zoomPct === 100 ? undefined : `${zoomPct}%`,
              marginInline: "auto",
              ["--rc-zoom" as string]: zoomPct / 100,
            }}
          >
          {editor ? (
            <PageRuler key={lang} editor={editor} lang={lang} device={device} onNotify={(m) => toast.success(m)} />
          ) : null}
          <DeviceFrame
            device={device}
            className="rc-editor-frame mt-4"
            textStyles={styles}
            grid={grid}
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
          </div>
        )}
      </div>

      {editor && mode === "edit" ? <WritingStatus editor={editor} lang={lang} /> : null}

      {panel === "checker" && editor ? <CheckerPanel editor={editor} issues={issues} rescan={rescan} onClose={() => setPanel(null)} /> : null}
      {panel === "outline" && editor ? <OutlinePanel editor={editor} onClose={() => setPanel(null)} /> : null}
      {panel === "settings" ? (
        <PageSettingsPanel
          styles={styles}
          onChange={setStyles}
          lang={lang}
          defaults={{
            title: (lang === "ckb" ? about.ckbContent?.title : about.kmrContent?.title) ?? S.designer.title,
            description: (editor?.getText() ?? "").replace(/\s+/g, " ").trim().slice(0, 155),
          }}
          onPickImage={(done) => hooks.pickMedia(done)}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {shortcutsOpen ? <ShortcutsPanel onClose={() => setShortcutsOpen(false)} /> : null}
      {publishOpen ? (
        <PublishDialog
          meta={meta}
          editors={editors}
          dirty={dirty}
          upToDate={meta.richPublished && !hasUnpublished}
          busy={busy}
          onClose={() => setPublishOpen(false)}
          onPublish={publishCore}
          onSchedule={scheduleCore}
          onCreateLink={createLinkCore}
          onCancelLink={cancelLinkCore}
          onJump={jumpTo}
        />
      ) : null}

      {stylesOpen ? (
        <TextStylesPanel
          styles={styles}
          onChange={setStyles}
          lang={lang}
          customUses={customUses}
          onApplyCustom={(id) => {
            if (editor) {
              setCustomStyle(ctxOf(editor), id)
              editor.view.focus()
            }
          }}
          onClose={() => setStylesOpen(false)}
        />
      ) : null}

      {editor && mode === "edit" ? (
        <>
          {hotspotPos != null ? <HotspotsDialog editor={editor} pos={hotspotPos} onClose={() => setHotspotPos(null)} /> : null}
          <SelectionBar editor={editor} lang={lang} onOpenLink={() => setLinkOpen(true)} />
          <EditorContextMenu key={lang} editor={editor} disabled={lock.readOnly} />
          {placing && mode === "edit" && !lock.readOnly ? <TextBoxPlacer editor={editor} onDone={() => setPlacing(false)} /> : null}
          <HoverLabel key={`h-${lang}`} root={editor.view.dom as HTMLElement} />
          <LinkDialog editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />
          <VideoDialog editor={editor} open={videoOpen} onOpenChange={setVideoOpen} />
        </>
      ) : null}

      {versionsOpen ? (
        <VersionsPanel
          aboutId={aboutId}
          lang={lang}
          currentHtml={editorValue(editor)}
          currentStyles={styles}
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
    </SavedColorsContext.Provider>
  )
}
