"use client"

import { useState } from "react"
import type { Editor } from "@tiptap/react"
import {
  ArrowsUpDownIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  Bars3BottomLeftIcon,
  Bars3BottomRightIcon,
  Bars3Icon,
  Bars4Icon,
  BoldIcon,
  ChatBubbleBottomCenterTextIcon,
  CursorArrowRaysIcon,
  FilmIcon,
  ItalicIcon,
  LinkIcon,
  ListBulletIcon,
  MinusIcon,
  NumberedListIcon,
  PhotoIcon,
  RectangleGroupIcon,
  UnderlineIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { Btn, useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import { insertColumns, insertSpacer } from "@/components/about/rich-page/layout-blocks"
import { RichTableMenu } from "@/components/about/rich-page/table-menu"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { isSafeHref, parseVideoUrl } from "@/lib/rich-page/schema"

const S = NS.richPage

const Sep = () => <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />

const COLUMN_PRESETS = [
  { id: "2", label: S.layout.cols2, widths: [50, 50] },
  { id: "12", label: S.layout.cols12, widths: [33.3, 66.7] },
  { id: "21", label: S.layout.cols21, widths: [66.7, 33.3] },
  { id: "3", label: S.layout.cols3, widths: [33.3, 33.3, 33.4] },
  { id: "4", label: S.layout.cols4, widths: [25, 25, 25, 25] },
]

export function MainToolbar({
  editor,
  onInsertImage,
  onOpenLink,
  onOpenVideo,
}: {
  editor: Editor
  onInsertImage: () => void
  onOpenLink: () => void
  onOpenVideo: () => void
}) {
  useEditorTick(editor)
  const chain = () => editor.chain().focus()
  const blockType = editor.isActive("heading", { level: 2 })
    ? "h2"
    : editor.isActive("heading", { level: 3 })
      ? "h3"
      : "p"
  const inCards = editor.isActive("cardTitle") || editor.isActive("cardText")

  return (
    <div
      role="toolbar"
      aria-label={S.toolbar.label}
      className="bg-background flex flex-wrap items-center gap-0.5 border-b px-2 py-1.5"
      dir="rtl"
    >
      <Btn label={S.toolbar.undo} disabled={!editor.can().undo()} onClick={() => chain().undo().run()}>
        <ArrowUturnRightIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.redo} disabled={!editor.can().redo()} onClick={() => chain().redo().run()}>
        <ArrowUturnLeftIcon className="size-4" />
      </Btn>
      <Sep />
      <select
        aria-label={S.toolbar.blockType}
        title={S.toolbar.blockType}
        disabled={inCards}
        value={blockType}
        onChange={(e) => {
          const v = e.target.value
          if (v === "p") chain().setParagraph().run()
          else chain().setHeading({ level: v === "h2" ? 2 : 3 }).run()
        }}
        className="border-input bg-background h-7 rounded-md border px-2 text-xs"
      >
        <option value="p">{S.toolbar.paragraph}</option>
        <option value="h2">{S.toolbar.h2}</option>
        <option value="h3">{S.toolbar.h3}</option>
      </select>
      <Sep />
      <Btn label={S.toolbar.bold} pressed={editor.isActive("bold")} onClick={() => chain().toggleBold().run()}>
        <BoldIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.italic} pressed={editor.isActive("italic")} onClick={() => chain().toggleItalic().run()}>
        <ItalicIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.underline} pressed={editor.isActive("underline")} disabled={inCards} onClick={() => chain().toggleUnderline().run()}>
        <UnderlineIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.link} pressed={editor.isActive("link")} onClick={onOpenLink}>
        <LinkIcon className="size-4" />
      </Btn>
      <Sep />
      <Btn label={S.toolbar.bulletList} pressed={editor.isActive("bulletList")} disabled={inCards} onClick={() => chain().toggleBulletList().run()}>
        <ListBulletIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.orderedList} pressed={editor.isActive("orderedList")} disabled={inCards} onClick={() => chain().toggleOrderedList().run()}>
        <NumberedListIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.quote} pressed={editor.isActive("blockquote")} disabled={inCards} onClick={() => chain().toggleBlockquote().run()}>
        <ChatBubbleBottomCenterTextIcon className="size-4" />
      </Btn>
      <Sep />
      <Btn label={S.toolbar.alignLeft} pressed={editor.isActive({ textAlign: "left" })} disabled={inCards} onClick={() => chain().setTextAlign("left").run()}>
        <Bars3BottomLeftIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.alignCenter} pressed={editor.isActive({ textAlign: "center" })} disabled={inCards} onClick={() => chain().setTextAlign("center").run()}>
        <Bars3Icon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.alignRight} pressed={editor.isActive({ textAlign: "right" })} disabled={inCards} onClick={() => chain().setTextAlign("right").run()}>
        <Bars3BottomRightIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.alignJustify} pressed={editor.isActive({ textAlign: "justify" })} disabled={inCards} onClick={() => chain().setTextAlign("justify").run()}>
        <Bars4Icon className="size-4" />
      </Btn>
      <Sep />
      <Btn label={S.toolbar.divider} disabled={inCards} onClick={() => chain().setHorizontalRule().run()}>
        <MinusIcon className="size-4" />
      </Btn>
      <Btn wide label={S.toolbar.image} disabled={inCards} onClick={onInsertImage}>
        <PhotoIcon className="size-4" />
        <span className="ms-1">{S.toolbar.image}</span>
      </Btn>
      <Btn wide label={S.toolbar.video} disabled={inCards} onClick={onOpenVideo}>
        <FilmIcon className="size-4" />
        <span className="ms-1">{S.toolbar.videoShort}</span>
      </Btn>
      <RichTableMenu editor={editor} />
      <Btn wide label={S.buttons.insert} disabled={inCards} onClick={() => chain().insertButtonGroup().run()}>
        <CursorArrowRaysIcon className="size-4" />
        <span className="ms-1">{S.buttons.insert}</span>
      </Btn>
      <Btn wide label={S.toolbar.cards} disabled={inCards} onClick={() => chain().insertCardGroup().run()}>
        <RectangleGroupIcon className="size-4" />
        <span className="ms-1">{S.toolbar.cards}</span>
      </Btn>
      <Btn wide label={S.tbox.label} disabled={inCards} onClick={() => chain().insertTextBox().run()}>
        <ChatBubbleBottomCenterTextIcon className="size-4" />
        <span className="ms-1">{S.tbox.label}</span>
      </Btn>
      <select
        aria-label={S.layout.insertColumns}
        title={S.layout.insertColumns}
        disabled={inCards}
        value=""
        onChange={(e) => {
          const preset = COLUMN_PRESETS.find((p) => p.id === e.target.value)
          if (preset) insertColumns(editor, preset.widths.length, preset.widths)
        }}
        className="border-input bg-background h-7 rounded-md border px-2 text-xs"
      >
        <option value="">{S.layout.columns}…</option>
        {COLUMN_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <Btn wide label={S.layout.insertSpacer} disabled={inCards} onClick={() => insertSpacer(editor)}>
        <ArrowsUpDownIcon className="size-4" />
        <span className="ms-1">{S.layout.spacer}</span>
      </Btn>
      <select
        aria-label={S.blocks.insert}
        title={S.blocks.insert}
        disabled={inCards}
        value=""
        onChange={(e) => {
          const kind = e.target.value
          if (kind) chain().insertAboutBlock(kind as never).run()
        }}
        className="border-input bg-background h-7 rounded-md border px-2 text-xs"
      >
        <option value="">{S.blocks.insert}</option>
        {(
          [
            "timeline",
            "stats",
            "quote",
            "faq",
            "logos",
            "gallery",
            "map",
            "social",
            "icon",
            "shape",
            "toc",
          ] as const
        ).map((k) => (
          <option key={k} value={k}>
            {S.blocks.kinds[k]}
          </option>
        ))}
      </select>
      <Sep />
      <Btn label={S.toolbar.clear} onClick={() => chain().unsetAllMarks().unsetTextAlign().run()}>
        <XMarkIcon className="size-4" />
      </Btn>
    </div>
  )
}

// ============================================================
// Link dialog — URL + "open in new tab"
// ============================================================

export function LinkDialog({
  editor,
  open,
  onOpenChange,
}: {
  editor: Editor
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{S.toolbar.link}</DialogTitle>
        </DialogHeader>
        {/* Mounted per opening, so it starts from the link under the caret. */}
        {open ? <LinkForm editor={editor} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

type LinkType = "url" | "anchor" | "email" | "phone" | "whatsapp"

const LINK_TYPES: LinkType[] = ["url", "anchor", "email", "phone", "whatsapp"]

function detectLinkType(href: string): { type: LinkType; value: string; msg: string } {
  if (href.startsWith("#")) return { type: "anchor", value: href.slice(1), msg: "" }
  if (href.startsWith("mailto:")) return { type: "email", value: href.slice(7), msg: "" }
  if (href.startsWith("tel:")) return { type: "phone", value: href.slice(4), msg: "" }
  const wa = /^https?:\/\/wa\.me\/(\d+)(?:\?text=(.*))?$/.exec(href)
  if (wa) {
    return { type: "whatsapp", value: wa[1], msg: wa[2] ? decodeURIComponent(wa[2]) : "" }
  }
  return { type: "url", value: href, msg: "" }
}

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const attrs = editor.getAttributes("link")
  const detected = detectLinkType((attrs.href as string | undefined) ?? "")
  const [type, setType] = useState<LinkType>(detected.type)
  const [value, setValue] = useState(detected.value)
  const [waMsg, setWaMsg] = useState(detected.msg)
  const [title, setTitle] = useState((attrs.title as string | undefined) ?? "")
  const [newTab, setNewTab] = useState(attrs.target === "_blank")
  const [nofollow, setNofollow] = useState(attrs.nofollow === true)
  const [error, setError] = useState(false)

  // Section anchors of this page, for the anchor picker.
  const [anchors] = useState<string[]>(() => {
    const list: string[] = []
    editor.state.doc.descendants((n) => {
      if (n.type.name === "pageSection" && typeof n.attrs.anchor === "string" && n.attrs.anchor) {
        list.push(n.attrs.anchor)
      }
      return true
    })
    return list
  })

  const build = (): string => {
    const v = value.trim()
    switch (type) {
      case "anchor":
        return v ? `#${v.replace(/^#/, "")}` : ""
      case "email":
        return v ? `mailto:${v}` : ""
      case "phone":
        return v ? `tel:${v.replace(/[^\d+]/g, "")}` : ""
      case "whatsapp": {
        const num = v.replace(/\D/g, "")
        if (!num) return ""
        const msg = waMsg.trim()
        return `https://wa.me/${num}${msg ? `?text=${encodeURIComponent(msg)}` : ""}`
      }
      default: {
        let url = v
        if (url && !/^(?:[a-z]+:|\/|#)/i.test(url)) url = `https://${url}`
        return url
      }
    }
  }

  const apply = () => {
    const url = build()
    if (!url) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run()
      onDone()
      return
    }
    if (!isSafeHref(url)) {
      setError(true)
      return
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: url, target: newTab ? "_blank" : null })
      .updateAttributes("link", {
        title: title.trim() || null,
        nofollow: nofollow || null,
      })
      .run()
    onDone()
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        apply()
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="rc-link-type">{S.link.type}</Label>
        <select
          id="rc-link-type"
          value={type}
          onChange={(e) => {
            setType(e.target.value as LinkType)
            setError(false)
          }}
          className="border-input bg-background h-8 w-full rounded-md border px-2 text-sm"
        >
          {LINK_TYPES.map((t) => (
            <option key={t} value={t}>
              {S.link.typeLabels[t]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-link-url">{S.link.valueLabels[type]}</Label>
        {type === "anchor" && anchors.length ? (
          <select
            id="rc-link-url"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="border-input bg-background h-8 w-full rounded-md border px-2 text-sm"
            dir="ltr"
          >
            <option value="">—</option>
            {anchors.map((a) => (
              <option key={a} value={a}>
                #{a}
              </option>
            ))}
          </select>
        ) : (
          <Input
            id="rc-link-url"
            dir="ltr"
            autoFocus
            value={value}
            placeholder={S.link.valuePlaceholders[type]}
            aria-invalid={error || undefined}
            onChange={(e) => {
              setValue(e.target.value)
              setError(false)
            }}
          />
        )}
        {error ? <p className="text-destructive text-xs">{S.link.invalid}</p> : null}
      </div>
      {type === "whatsapp" ? (
        <div className="space-y-1.5">
          <Label htmlFor="rc-link-wamsg">{S.link.waMsg}</Label>
          <Input id="rc-link-wamsg" value={waMsg} onChange={(e) => setWaMsg(e.target.value)} />
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="rc-link-title">{S.link.title}</Label>
        <Input
          id="rc-link-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={S.link.titlePlaceholder}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={newTab} onChange={(e) => setNewTab(e.target.checked)} />
        {S.link.newTab}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={nofollow} onChange={(e) => setNofollow(e.target.checked)} />
        {S.link.nofollow}
      </label>
      <DialogFooter className="gap-2">
        {editor.isActive("link") ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run()
              onDone()
            }}
          >
            {S.link.remove}
          </Button>
        ) : null}
        <Button type="submit">{S.link.apply}</Button>
      </DialogFooter>
    </form>
  )
}

// ============================================================
// Video dialog — YouTube / Vimeo only
// ============================================================

export function VideoDialog({
  editor,
  open,
  onOpenChange,
}: {
  editor: Editor
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{S.video.title}</DialogTitle>
        </DialogHeader>
        {open ? <VideoForm editor={editor} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function VideoForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [url, setUrl] = useState("")
  const [title, setTitle] = useState("")
  const [error, setError] = useState(false)

  const insert = () => {
    const parsed = parseVideoUrl(url)
    if (!parsed) {
      setError(true)
      return
    }
    editor.chain().focus().insertVideoEmbed({ ...parsed, title: title.trim() }).run()
    onDone()
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        insert()
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="rc-video-url">{S.video.url}</Label>
        <Input
          id="rc-video-url"
          dir="ltr"
          autoFocus
          value={url}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-invalid={error || undefined}
          onChange={(e) => {
            setUrl(e.target.value)
            setError(false)
          }}
        />
        {error ? <p className="text-destructive text-xs">{S.video.invalid}</p> : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-video-title">{S.video.titleLabel}</Label>
        <Input id="rc-video-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {S.video.cancel}
        </Button>
        <Button type="submit">{S.video.insert}</Button>
      </DialogFooter>
    </form>
  )
}
