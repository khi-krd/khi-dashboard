"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { EditorContent, useEditor, type Editor } from "@tiptap/react"
import { NodeSelection, Selection } from "@tiptap/pm/state"
import {
  ClockIcon,
  ComputerDesktopIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  EyeIcon,
  InformationCircleIcon,
  PencilSquareIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import {
  createRichPageEditorExtensions,
  selectedImage,
  type RichPageEditorHooks,
} from "@/components/about/rich-page/editor-extensions"
import {
  CardToolbar,
  ImageToolbar,
} from "@/components/about/rich-page/floating-toolbars"
import {
  DeviceFrame,
  LANG_DIR,
  RichPagePreview,
  type Device,
  type RichLang,
} from "@/components/about/rich-page/frame"
import { ImageOverlay } from "@/components/about/rich-page/image-overlay"
import {
  LinkDialog,
  MainToolbar,
  VideoDialog,
} from "@/components/about/rich-page/main-toolbar"
import { VersionsPanel } from "@/components/about/rich-page/versions-panel"
import { Button } from "@/components/ui/button"
import { useUpdateAbout } from "@/hooks/useAbout"
import { aboutPatchToPayload } from "@/lib/about-page-data"
import { formatCkbDigits } from "@/lib/intl-ckb"
import { normalizeImageAttrs } from "@/lib/rich-page/schema"
import { wrapRichPageSections } from "@/lib/rich-page/text"
import { toastApiError } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { uploadMedia } from "@/services/mediaService"
import type { AboutDto } from "@/types/about"

const S = NS.richPage
const LANGS: RichLang[] = ["ckb", "ku"]
const DEVICES: { id: Device; label: string; Icon: typeof ComputerDesktopIcon }[] = [
  { id: "desktop", label: S.designer.desktop, Icon: ComputerDesktopIcon },
  { id: "tablet", label: S.designer.tablet, Icon: DeviceTabletIcon },
  { id: "mobile", label: S.designer.mobile, Icon: DevicePhoneMobileIcon },
]

/** Stored document → editor value ("" for none). */
const storedRich = (about: AboutDto, lang: RichLang) =>
  (lang === "ckb" ? about.ckbContent?.richBody : about.kmrContent?.richBody) ?? ""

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

export function RichPageDesigner({
  about,
  onClose,
  initialMode = "edit",
}: {
  about: AboutDto
  onClose: () => void
  initialMode?: "edit" | "preview"
}) {
  const [lang, setLang] = useState<RichLang>("ckb")
  const [device, setDevice] = useState<Device>("desktop")
  const [mode, setMode] = useState<"edit" | "preview">(initialMode)
  const [linkOpen, setLinkOpen] = useState(false)
  const [videoOpen, setVideoOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [, setVersion] = useState(0)
  /** Saved HTML per language — the "no unsaved changes" reference. */
  const [baseline, setBaseline] = useState<Record<RichLang, string | null>>({ ckb: null, ku: null })
  const updateMut = useUpdateAbout()
  const fileRef = useRef<HTMLInputElement>(null)
  /** What the hidden file input is for: insert, replace, or a card at pos. */
  const [filePick, setFilePick] = useState<
    ({ kind: "insert" } | { kind: "replace" } | { kind: "card"; pos: number }) & { at: number }
  >({ kind: "insert", at: 0 })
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
      pickCardImage: (pos) => setFilePick({ kind: "card", pos, at: Date.now() }),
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
    content: wrapRichPageSections(storedRich(about, l)),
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
  useEffect(() => {
    dirtyRef.current = dirty
    onCloseRef.current = onClose
  })

  // ── Leaving with unsaved changes ───────────────────────────────────────────
  const requestClose = () => {
    if (dirty && !window.confirm(S.designer.leaveConfirm)) return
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
    window.history.pushState({ ...(window.history.state ?? {}), rcDesigner: true }, "")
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
      if (!closedByBack && window.history.state?.rcDesigner) window.history.back()
    }
  }, [])

  // ── Files: insert / replace / card image ───────────────────────────────────
  const pickFile = (kind: "insert" | "replace") => setFilePick({ kind, at: Date.now() })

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
    const { view } = ed
    const media = { src: res.src, naturalWidth: res.width ?? null, naturalHeight: res.height ?? null }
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

  // ── Save / publish ─────────────────────────────────────────────────────────
  const save = async (publish?: boolean) => {
    if (!about.id) return
    for (const l of LANGS) {
      const ed = editors[l]
      if (!ed) continue
      const missing = findMissingAlt(ed)
      if (missing.length) {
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
        return
      }
    }
    const values = { ckb: editorValue(ckbEditor), ku: editorValue(kuEditor) }
    const base = aboutPatchToPayload(about, {})
    try {
      await updateMut.mutateAsync({
        id: about.id,
        payload: {
          ...base,
          ckbContent: { ...base.ckbContent, richBody: values.ckb },
          kmrContent: { ...base.kmrContent, richBody: values.ku },
          ...(publish ? { richPublished: true } : {}),
        },
      })
      setBaseline(values)
      toast(publish ? S.publishedToast : S.designer.saved)
    } catch (err) {
      toastApiError(err, S.designer.saveFailed)
    }
  }

  // ── Version restore: swap both documents for the restored snapshot ────────
  const handleRestored = (dto: AboutDto) => {
    for (const l of LANGS) {
      const ed = editors[l]
      if (!ed) continue
      ed.commands.setContent(wrapRichPageSections(storedRich(dto, l) || ""))
      // The restored HTML is the new truth — the undo trail to the old
      // document would restore pre-restore content and confuse the diff.
      ;(ed.commands as { clearHistory?: () => boolean }).clearHistory?.()
      setBaseline((b) => ({ ...b, [l]: editorValue(ed) }))
    }
    setVersionsOpen(false)
  }

  // Ctrl/⌘+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const saving = updateMut.isPending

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

        <span className={cn("text-xs", dirty ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")} aria-live="polite">
          {uploading ? S.image.uploading : dirty ? S.designer.unsaved : S.designer.allSaved}
        </span>

        <div className="ms-auto flex items-center gap-2">
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px]",
              about.richPublished
                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            {about.richPublished ? S.published : S.notPublished}
          </span>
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
          <Button type="button" variant="outline" disabled={saving} onClick={() => void save()}>
            {saving ? S.designer.saving : S.designer.save}
          </Button>
          {!about.richPublished ? (
            <Button
              type="button"
              disabled={saving}
              onClick={() => {
                if (window.confirm(S.publishConfirm)) void save(true)
              }}
            >
              {S.designer.saveAndPublish}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="icon" aria-label={S.designer.close} title={S.designer.close} onClick={requestClose}>
            <XMarkIcon className="size-5" />
          </Button>
        </div>
      </header>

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
        </p>
      )}

      <div className="rc-stage min-h-0 flex-1 overflow-auto px-4 py-6">
        {mode === "preview" ? (
          <RichPagePreview html={editorValue(editor)} lang={lang} device={device} />
        ) : (
          <DeviceFrame
            device={device}
            className="rc-editor-frame"
            overlay={editor ? <ImageOverlay key={lang} editor={editor} /> : null}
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
          <ImageToolbar editor={editor} onReplace={() => pickFile("replace")} />
          <CardToolbar editor={editor} onPickImage={(pos) => hooks.pickCardImage(pos)} />
          <LinkDialog editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />
          <VideoDialog editor={editor} open={videoOpen} onOpenChange={setVideoOpen} />
        </>
      ) : null}

      {versionsOpen ? (
        <VersionsPanel
          about={about}
          lang={lang}
          currentHtml={editorValue(editor)}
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
    </div>
  )
}
