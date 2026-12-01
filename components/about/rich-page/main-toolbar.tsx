"use client"

import { useState } from "react"
import type { Editor } from "@tiptap/react"
import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  Bars3BottomLeftIcon,
  Bars3BottomRightIcon,
  Bars3Icon,
  Bars4Icon,
  BoldIcon,
  ChatBubbleBottomCenterTextIcon,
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
      <Btn wide label={S.toolbar.cards} disabled={inCards} onClick={() => chain().insertCardGroup().run()}>
        <RectangleGroupIcon className="size-4" />
        <span className="ms-1">{S.toolbar.cards}</span>
      </Btn>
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

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [href, setHref] = useState(() => (editor.getAttributes("link").href as string | undefined) ?? "")
  const [newTab, setNewTab] = useState(() => editor.getAttributes("link").target === "_blank")
  const [error, setError] = useState(false)

  const apply = () => {
    let url = href.trim()
    if (!url) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run()
      onDone()
      return
    }
    // "khi.krd" → "https://khi.krd"; paths, anchors and schemes stay as typed.
    if (!/^(?:[a-z]+:|\/|#)/i.test(url)) url = `https://${url}`
    if (!isSafeHref(url)) {
      setError(true)
      return
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: url, target: newTab ? "_blank" : null })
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
        <Label htmlFor="rc-link-url">{S.link.url}</Label>
        <Input
          id="rc-link-url"
          dir="ltr"
          autoFocus
          value={href}
          placeholder={S.link.urlPlaceholder}
          aria-invalid={error || undefined}
          onChange={(e) => {
            setHref(e.target.value)
            setError(false)
          }}
        />
        {error ? <p className="text-destructive text-xs">{S.link.invalid}</p> : null}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={newTab} onChange={(e) => setNewTab(e.target.checked)} />
        {S.link.newTab}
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
