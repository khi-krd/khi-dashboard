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
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  QuestionMarkCircleIcon,
  ShieldCheckIcon,
  Squares2X2Icon,
  StrikethroughIcon,
  SwatchIcon,
  ItalicIcon,
  LinkIcon,
  UnderlineIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { Btn, useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import {
  ctxOf,
  FormatMenu,
  ListMenu,
  PainterButton,
  ParagraphMenu,
  TextMenu,
} from "@/components/about/rich-page/text-toolbar"
import { SpecialCharsMenu } from "@/components/about/rich-page/writing-tools"
import { CheckerButtonLabel } from "@/components/about/rich-page/editor-aids"
import { NoteButton } from "@/components/about/rich-page/block-note"
import { SnippetButton } from "@/components/about/rich-page/snippets"
import { InsertPanel } from "@/components/about/rich-page/insert-panel"
import { SectionMenu } from "@/components/about/rich-page/section-menu"
import { TemplatesMenu } from "@/components/about/rich-page/templates-menu"
import { toolKinds, toolsLabel } from "@/components/about/rich-page/tools-dock"
import type { Issue } from "@/lib/rich-page-checker"
import { clearFormatting, setAlign, toggleSimpleMark } from "@/lib/rich-page-text-commands"
import type { TextStyles } from "@/lib/rich-page/formats"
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
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage

const Sep = () => <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />

export function MainToolbar({
  editor,
  lang,
  styles,
  onInsertImage,
  onOpenLink,
  onOpenVideo,
  onSaveAsStyle,
  onToggleStyles,
  onStylesChange,
  onToggleFind,
  stylesOpen,
  findOpen,
  checker,
  onToggleChecker,
  checkerOpen,
  onToggleOutline,
  outlineOpen,
  outlines,
  onToggleOutlines,
  onShortcuts,
  focusMode,
  onToggleFocus,
  onPlaceTextBox,
  placingTextBox,
  toolsOpen,
  onToggleTools,
}: {
  editor: Editor
  lang: "ckb" | "ku"
  styles: TextStyles
  onInsertImage: () => void
  onOpenLink: () => void
  onOpenVideo: () => void
  onSaveAsStyle: () => void
  onToggleStyles: () => void
  onStylesChange: (next: TextStyles) => void
  onToggleFind: () => void
  stylesOpen: boolean
  findOpen: boolean
  checker: readonly Issue[]
  onToggleChecker: () => void
  checkerOpen: boolean
  onToggleOutline: () => void
  outlineOpen: boolean
  outlines: boolean
  onToggleOutlines: () => void
  onShortcuts: () => void
  focusMode: boolean
  onToggleFocus: () => void
  /** Arm "place a text box": the next click (or dragged rectangle) on the page creates it there. */
  onPlaceTextBox: () => void
  placingTextBox: boolean
  /** The docked tools row (Word's contextual tab) is open. */
  toolsOpen: boolean
  onToggleTools: () => void
}) {
  useEditorTick(editor)
  const chain = () => editor.chain().focus()
  // The Tools button is named after what is selected (this toolbar re-renders on every transaction).
  const kinds = toolKinds(editor.state)
  const toolsName = toolsLabel(kinds)
  const toolsAvailable = kinds.length > 0
  const inCards = editor.isActive("cardTitle") || editor.isActive("cardText")
  const V = NS.richPage.view

  return (
    <div
      role="toolbar"
      aria-label={S.toolbar.label}
      className="bg-background flex flex-wrap items-center gap-0.5 border-b px-2 py-1.5"
      dir={UI_DIR}
    >
      <Btn label={S.toolbar.undo} disabled={!editor.can().undo()} onClick={() => chain().undo().run()}>
        <ArrowUturnRightIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.redo} disabled={!editor.can().redo()} onClick={() => chain().redo().run()}>
        <ArrowUturnLeftIcon className="size-4" />
      </Btn>
      <Sep />
      <InsertPanel editor={editor} hooks={{ onInsertImage, onOpenVideo, onPlaceTextBox }} disabled={inCards} />
      <Btn label={NS.richPage.float.addTextBoxTitle} pressed={placingTextBox} wide onClick={onPlaceTextBox}>
        <PencilSquareIcon className="size-4" />
        <span className="ms-1">{NS.richPage.float.addTextBox}</span>
      </Btn>
      <SectionMenu editor={editor} />
      <TemplatesMenu editor={editor} styles={styles} onChange={onStylesChange} />
      <Btn label={toolsName} pressed={toolsOpen} wide onClick={onToggleTools}>
        <WrenchScrewdriverIcon className="size-4" />
        <span className="ms-1">{toolsName}</span>
        {toolsAvailable && !toolsOpen ? <span aria-hidden className="bg-primary ms-1.5 size-1.5 rounded-full" /> : null}
      </Btn>
      <Sep />
      <FormatMenu editor={editor} lang={lang} inCards={inCards} />
      <TextMenu editor={editor} lang={lang} styles={styles} onSaveAsStyle={onSaveAsStyle} />
      <PainterButton editor={editor} />
      <Btn label={S.toolbar.bold} pressed={editor.isActive("bold")} onClick={() => chain().toggleBold().run()}>
        <BoldIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.italic} pressed={editor.isActive("italic")} onClick={() => chain().toggleItalic().run()}>
        <ItalicIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.underline} pressed={editor.isActive("underline")} disabled={inCards} onClick={() => chain().toggleUnderline().run()}>
        <UnderlineIcon className="size-4" />
      </Btn>
      <Btn
        label={NS.richPage.text.inline.strike}
        pressed={editor.isActive("strike")}
        disabled={inCards}
        onClick={() => {
          toggleSimpleMark(ctxOf(editor), "strike")
          editor.view.focus()
        }}
      >
        <StrikethroughIcon className="size-4" />
      </Btn>
      <Btn label={S.toolbar.link} pressed={editor.isActive("link")} onClick={onOpenLink}>
        <LinkIcon className="size-4" />
      </Btn>
      <Sep />
      <ListMenu editor={editor} disabled={inCards} />
      <Btn label={S.toolbar.quote} pressed={editor.isActive("blockquote")} disabled={inCards} onClick={() => chain().toggleBlockquote().run()}>
        <ChatBubbleBottomCenterTextIcon className="size-4" />
      </Btn>
      <Sep />
      {(
        [
          ["start", NS.richPage.text.paragraph.alignStart, lang === "ckb" ? Bars3BottomRightIcon : Bars3BottomLeftIcon],
          ["center", NS.richPage.text.paragraph.alignCenter, Bars3Icon],
          ["end", NS.richPage.text.paragraph.alignEnd, lang === "ckb" ? Bars3BottomLeftIcon : Bars3BottomRightIcon],
          ["justify", NS.richPage.text.paragraph.alignJustify, Bars4Icon],
        ] as const
      ).map(([id, label, Icon]) => (
        <Btn
          key={id}
          label={label}
          pressed={editor.isActive({ textAlign: id }) || (id === "start" && editor.isActive({ textAlign: lang === "ckb" ? "right" : "left" }))}
          disabled={inCards}
          onClick={() => {
            setAlign(ctxOf(editor), id)
            editor.view.focus()
          }}
        >
          <Icon className="size-4" />
        </Btn>
      ))}
      <ParagraphMenu editor={editor} lang={lang} disabled={inCards} />
      <Sep />
      <RichTableMenu editor={editor} />
      <SpecialCharsMenu editor={editor} />
      <Btn
        label={S.toolbar.clear}
        onClick={() => {
          clearFormatting(ctxOf(editor), true)
          setAlign(ctxOf(editor), null)
          editor.view.focus()
        }}
      >
        <XMarkIcon className="size-4" />
      </Btn>
      <Sep />
      <Btn label={NS.richPage.text.tools.find} pressed={findOpen} onClick={onToggleFind}>
        <MagnifyingGlassIcon className="size-4" />
      </Btn>
      <Btn label={NS.richPage.text.styles.open} pressed={stylesOpen} wide onClick={onToggleStyles}>
        <SwatchIcon className="size-4" />
        <span className="ms-1">{NS.richPage.text.styles.open}</span>
      </Btn>
      <Btn label={NS.richPage.checker.title} pressed={checkerOpen} wide onClick={onToggleChecker}>
        <ShieldCheckIcon className="size-4" />
        <span className="ms-1">{NS.richPage.checker.open}</span>
        <CheckerButtonLabel issues={checker} />
      </Btn>
      <SnippetButton editor={editor} snippets={styles.snippets ?? []} />
      <NoteButton editor={editor} />
      <Btn label={V.outlineTitle} pressed={outlineOpen} onClick={onToggleOutline}>
        <ListBulletIcon className="size-4" />
      </Btn>
      <Btn label={V.outlines} pressed={outlines} onClick={onToggleOutlines}>
        <Squares2X2Icon className="size-4" />
      </Btn>
      <Btn label={focusMode ? V.exitFocus : V.focus} pressed={focusMode} onClick={onToggleFocus}>
        {focusMode ? <ArrowsPointingInIcon className="size-4" /> : <ArrowsPointingOutIcon className="size-4" />}
      </Btn>
      <Btn label={NS.richPage.shortcuts.open} onClick={onShortcuts}>
        <QuestionMarkCircleIcon className="size-4" />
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
      <DialogContent dir={UI_DIR} className="sm:max-w-md">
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
      <DialogContent dir={UI_DIR} className="sm:max-w-md">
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
