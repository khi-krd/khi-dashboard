"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection } from "@tiptap/pm/state"
import { toast } from "sonner"
import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ArrowsUpDownIcon,
  Bars3BottomLeftIcon,
  Bars3BottomRightIcon,
  Bars3Icon,
  Bars4Icon,
  BoldIcon,
  ChatBubbleBottomCenterTextIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CursorArrowRaysIcon,
  FilmIcon,
  ItalicIcon,
  LinkIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PencilSquareIcon,
  PhotoIcon,
  QuestionMarkCircleIcon,
  RectangleGroupIcon,
  ShieldCheckIcon,
  Squares2X2Icon,
  StrikethroughIcon,
  SwatchIcon,
  UnderlineIcon,
  ViewColumnsIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { Btn, useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import { selectedVideo } from "@/components/about/rich-page/editor-extensions"
import { dropFiles } from "@/components/about/rich-page/file-drop"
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
import { insertColumns, insertSpacer } from "@/components/about/rich-page/layout-blocks"
import { SectionMenu } from "@/components/about/rich-page/section-menu"
import { TemplatesMenu } from "@/components/about/rich-page/templates-menu"
import { toolKinds, ToolsDock, toolsLabel, type ToolsDockHooks } from "@/components/about/rich-page/tools-dock"
import { replaceWithPlayer } from "@/components/about/rich-page/video-links"
import type { Issue } from "@/lib/rich-page-checker"
import { clearFormatting, insertDivider, setAlign, toggleSimpleMark } from "@/lib/rich-page-text-commands"
import { videoAttrsFor } from "@/lib/rich-page-video-links"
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
import { isSafeHref, normalizeVideoEmbed, videoPageUrl } from "@/lib/rich-page/schema"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { cn } from "@/lib/utils"

const S = NS.richPage
const R = NS.richPage.ribbon

const Sep = () => <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />

/** One labelled cluster of the ribbon (Word's "group"): the tools, and their name under them. */
function Group({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="rc-ribbon-group" role="group" aria-label={caption}>
      <div className="rc-ribbon-items">{children}</div>
      <span className="rc-ribbon-cap" aria-hidden>
        {caption}
      </span>
    </div>
  )
}

type Tab = "home" | "insert" | "design" | "review"
const TABS: readonly Tab[] = ["home", "insert", "design", "review"]
const TAB_KEY = "rc-ribbon-tab"
const readTab = (): Tab => {
  try {
    const v = window.localStorage.getItem(TAB_KEY)
    return (TABS as readonly string[]).includes(v ?? "") ? (v as Tab) : "home"
  } catch {
    return "home"
  }
}

/**
 * The designer's ribbon — Word's model: a strip of tabs (Home / Insert / Design / Review, plus the
 * Tools tab that is named after what is selected), and under it ONE row of grouped tools with the
 * group's name under each cluster, so everything has a fixed, findable place. Undo / redo stay in
 * the tab strip. The row can be folded away (the chevron); a tab click brings it back.
 */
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
  onToolsOpenChange,
  toolsHooks,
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
  /** The Tools tab (Word's contextual tab) is the open one. */
  toolsOpen: boolean
  onToolsOpenChange: (open: boolean) => void
  toolsHooks: ToolsDockHooks
}) {
  useEditorTick(editor)
  const chain = () => editor.chain().focus()
  const kinds = toolKinds(editor.state)
  const toolsName = toolsLabel(kinds)
  const inCards = editor.isActive("cardTitle") || editor.isActive("cardText")
  const V = S.view
  const [tab, setTabState] = useState<Tab>(readTab)
  const [collapsed, setCollapsed] = useState(false)
  const active: Tab | "tools" = toolsOpen ? "tools" : tab
  const openTab = (t: Tab | "tools") => {
    setCollapsed(false)
    if (t === "tools") {
      onToolsOpenChange(true)
      return
    }
    onToolsOpenChange(false)
    setTabState(t)
    try {
      window.localStorage.setItem(TAB_KEY, t)
    } catch {
      // not remembered, still works
    }
  }

  // Esc on the Tools tab goes back to the last ordinary tab (a dialog or menu that is open takes the Esc first; so does text-box placing).
  const toolsOpenRef = useRef(toolsOpen)
  useEffect(() => {
    toolsOpenRef.current = toolsOpen
  }, [toolsOpen])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // (Not `defaultPrevented`: the editor itself marks every Escape as handled.)
      if (e.key !== "Escape" || !toolsOpenRef.current) return
      if (document.querySelector('[data-slot="dialog-content"]:not([data-closed]), [data-slot="popover-content"]:not([data-closed])')) return
      if (document.documentElement.classList.contains("rc-placing")) return
      onToolsOpenChange(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onToolsOpenChange])

  const keep = (e: { preventDefault: () => void }) => e.preventDefault()
  const tabBtn = (id: Tab | "tools", label: string, extra?: ReactNode) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={active === id}
      aria-controls="rc-ribbon-panel"
      data-rc-tab={id}
      onMouseDown={keep}
      onClick={() => openTab(id)}
      className={cn(
        "rc-ribbon-tab flex items-center gap-1 transition-colors",
        active === id ? "text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent/60",
        id === "tools" && kinds.length > 0 && "font-semibold",
      )}
    >
      {label}
      {extra}
    </button>
  )

  const alignIcons = [
    ["start", S.text.paragraph.alignStart, lang === "ckb" ? Bars3BottomRightIcon : Bars3BottomLeftIcon],
    ["center", S.text.paragraph.alignCenter, Bars3Icon],
    ["end", S.text.paragraph.alignEnd, lang === "ckb" ? Bars3BottomLeftIcon : Bars3BottomRightIcon],
    ["justify", S.text.paragraph.alignJustify, Bars4Icon],
  ] as const

  return (
    <div className="bg-background border-b" dir={UI_DIR} data-rc-ribbon>
      <div role="tablist" aria-label={R.label} className="flex items-center gap-0.5 px-2 pt-1">
        {TABS.map((t) => tabBtn(t, R[t]))}
        {tabBtn(
          "tools",
          toolsName,
          kinds.length && !toolsOpen ? <span aria-hidden className="bg-primary size-1.5 rounded-full" /> : null,
        )}
        <span className="flex-1" />
        <Btn label={S.toolbar.undo} disabled={!editor.can().undo()} onClick={() => chain().undo().run()}>
          <ArrowUturnRightIcon className="size-4" />
        </Btn>
        <Btn label={S.toolbar.redo} disabled={!editor.can().redo()} onClick={() => chain().redo().run()}>
          <ArrowUturnLeftIcon className="size-4" />
        </Btn>
        <Sep />
        <Btn label={collapsed ? R.expand : R.collapse} pressed={collapsed} onClick={() => setCollapsed((c) => !c)}>
          {collapsed ? <ChevronDownIcon className="size-4" /> : <ChevronUpIcon className="size-4" />}
        </Btn>
      </div>

      {collapsed ? null : (
        <div id="rc-ribbon-panel" role="tabpanel" className="flex flex-wrap items-stretch px-1.5 pt-1 pb-1" data-rc-ribbon-panel={active}>
          {active === "home" ? (
            <>
              <Group caption={R.groups.style}>
                <FormatMenu editor={editor} lang={lang} inCards={inCards} />
                <TextMenu editor={editor} lang={lang} styles={styles} onSaveAsStyle={onSaveAsStyle} />
                <PainterButton editor={editor} />
              </Group>
              <Group caption={R.groups.font}>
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
                  label={S.text.inline.strike}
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
              </Group>
              <Group caption={R.groups.paragraph}>
                <ListMenu editor={editor} disabled={inCards} />
                <Btn label={S.toolbar.quote} pressed={editor.isActive("blockquote")} disabled={inCards} onClick={() => chain().toggleBlockquote().run()}>
                  <ChatBubbleBottomCenterTextIcon className="size-4" />
                </Btn>
                {alignIcons.map(([id, label, Icon]) => (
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
              </Group>
              <Group caption={R.groups.styles}>
                <Btn label={S.text.styles.open} pressed={stylesOpen} wide onClick={onToggleStyles}>
                  <SwatchIcon className="size-4" />
                  <span className="ms-1">{R.styles}</span>
                </Btn>
              </Group>
              <Group caption={R.groups.editing}>
                <Btn label={S.text.tools.find} pressed={findOpen} wide onClick={onToggleFind}>
                  <MagnifyingGlassIcon className="size-4" />
                  <span className="ms-1">{R.find}</span>
                </Btn>
                <SpecialCharsMenu editor={editor} />
              </Group>
            </>
          ) : null}

          {active === "insert" ? (
            <>
              <Group caption={R.groups.blocks}>
                <InsertPanel editor={editor} hooks={{ onInsertImage, onOpenVideo, onPlaceTextBox }} disabled={inCards} />
              </Group>
              <Group caption={R.groups.media}>
                <Btn label={S.toolbar.image} wide disabled={inCards} onClick={onInsertImage}>
                  <PhotoIcon className="size-4" />
                  <span className="ms-1">{R.picture}</span>
                </Btn>
                <Btn label={S.toolbar.video} wide disabled={inCards} onClick={onOpenVideo}>
                  <FilmIcon className="size-4" />
                  <span className="ms-1">{R.video}</span>
                </Btn>
              </Group>
              <Group caption={R.groups.boxes}>
                <Btn label={S.float.addTextBoxTitle} pressed={placingTextBox} wide onClick={onPlaceTextBox}>
                  <PencilSquareIcon className="size-4" />
                  <span className="ms-1">{R.textBox}</span>
                </Btn>
                <Btn label={S.toolbar.cards} wide disabled={inCards} onClick={() => chain().insertCardGroup().run()}>
                  <RectangleGroupIcon className="size-4" />
                  <span className="ms-1">{R.cards}</span>
                </Btn>
                <Btn label={S.buttons.insert} wide disabled={inCards} onClick={() => chain().insertButtonGroup().run()}>
                  <CursorArrowRaysIcon className="size-4" />
                  <span className="ms-1">{R.buttons}</span>
                </Btn>
                <RichTableMenu editor={editor} />
              </Group>
              <Group caption={R.groups.structure}>
                <SectionMenu editor={editor} />
                <Btn label={S.layout.cols2} wide disabled={inCards} onClick={() => insertColumns(editor, 2)}>
                  <ViewColumnsIcon className="size-4" />
                  <span className="ms-1">2</span>
                </Btn>
                <Btn label={S.layout.cols3} wide disabled={inCards} onClick={() => insertColumns(editor, 3)}>
                  <ViewColumnsIcon className="size-4" />
                  <span className="ms-1">3</span>
                </Btn>
                <Btn label={S.layout.spacer} disabled={inCards} onClick={() => insertSpacer(editor)}>
                  <ArrowsUpDownIcon className="size-4" />
                </Btn>
                <Btn
                  label={R.divider}
                  disabled={inCards}
                  onClick={() => {
                    insertDivider(ctxOf(editor), "line")
                    editor.view.focus()
                  }}
                >
                  <MinusIcon className="size-4" />
                </Btn>
              </Group>
              <Group caption={R.groups.text}>
                <SnippetButton editor={editor} snippets={styles.snippets ?? []} />
                <NoteButton editor={editor} />
                <SpecialCharsMenu editor={editor} />
              </Group>
            </>
          ) : null}

          {active === "design" ? (
            <>
              <Group caption={R.groups.sections}>
                <SectionMenu editor={editor} />
                <TemplatesMenu editor={editor} styles={styles} onChange={onStylesChange} />
              </Group>
              <Group caption={R.groups.styles}>
                <Btn label={S.text.styles.open} pressed={stylesOpen} wide onClick={onToggleStyles}>
                  <SwatchIcon className="size-4" />
                  <span className="ms-1">{R.styles}</span>
                </Btn>
                <PainterButton editor={editor} />
              </Group>
              <Group caption={R.groups.view}>
                <Btn label={V.outlines} pressed={outlines} wide onClick={onToggleOutlines}>
                  <Squares2X2Icon className="size-4" />
                  <span className="ms-1">{R.outlines}</span>
                </Btn>
                <Btn label={focusMode ? V.exitFocus : V.focus} pressed={focusMode} onClick={onToggleFocus}>
                  {focusMode ? <ArrowsPointingInIcon className="size-4" /> : <ArrowsPointingOutIcon className="size-4" />}
                </Btn>
              </Group>
            </>
          ) : null}

          {active === "review" ? (
            <>
              <Group caption={R.groups.check}>
                <Btn label={S.checker.title} pressed={checkerOpen} wide onClick={onToggleChecker}>
                  <ShieldCheckIcon className="size-4" />
                  <span className="ms-1">{R.checker}</span>
                  <CheckerButtonLabel issues={checker} />
                </Btn>
                <Btn label={V.outlineTitle} pressed={outlineOpen} wide onClick={onToggleOutline}>
                  <ListBulletIcon className="size-4" />
                  <span className="ms-1">{R.outline}</span>
                </Btn>
              </Group>
              <Group caption={R.groups.notes}>
                <NoteButton editor={editor} />
              </Group>
              <Group caption={R.groups.editing}>
                <Btn label={S.text.tools.find} pressed={findOpen} wide onClick={onToggleFind}>
                  <MagnifyingGlassIcon className="size-4" />
                  <span className="ms-1">{R.find}</span>
                </Btn>
              </Group>
              <Group caption={R.groups.help}>
                <Btn label={S.shortcuts.open} wide onClick={onShortcuts}>
                  <QuestionMarkCircleIcon className="size-4" />
                  <span className="ms-1">{R.shortcuts}</span>
                </Btn>
              </Group>
            </>
          ) : null}

          {active === "tools" ? (
            <>
              <ToolsDock editor={editor} hooks={toolsHooks} />
              <button
                type="button"
                title={`${S.tools.close} (Esc)`}
                aria-label={`${S.tools.close} (Esc)`}
                onMouseDown={keep}
                onClick={() => onToolsOpenChange(false)}
                className="text-muted-foreground hover:bg-destructive mt-1 grid size-7 shrink-0 place-items-center rounded-md hover:text-white"
              >
                <XMarkIcon className="size-4" />
              </button>
            </>
          ) : null}
        </div>
      )}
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

  // A video address: the link can become the player instead (the whole link text goes, the player takes its line).
  const video = type === "url" ? videoAttrsFor(build()) : null
  const toPlayer = () => {
    if (!video) return
    editor.chain().focus().extendMarkRange("link").run()
    const { from, to } = editor.state.selection
    if (from === to) editor.chain().focus().insertContent({ type: "videoEmbed", attrs: video }).run()
    else replaceWithPlayer(editor.view, from, to, video)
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
        {video ? (
          <Button type="button" variant="outline" size="sm" className="mt-1" onClick={toPlayer}>
            <FilmIcon className="size-4" />
            {S.video.showPlayer}
          </Button>
        ) : null}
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
// Video dialog — YouTube / Vimeo / a video file, as a player or as a link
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
  const editing = open && !!selectedVideo(editor.state)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={UI_DIR} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? S.video.changeTitle : S.video.title}</DialogTitle>
        </DialogHeader>
        {open ? <VideoForm editor={editor} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function VideoForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  // A selected player is being changed; otherwise a new one is inserted at the caret.
  const [existing] = useState(() => selectedVideo(editor.state))
  const current = existing ? normalizeVideoEmbed(existing.node.attrs) : null
  const [url, setUrl] = useState(current ? (videoPageUrl(current) ?? "") : "")
  const [title, setTitle] = useState(current?.title ?? "")
  const [as, setAs] = useState<"player" | "link">("player")
  const [error, setError] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const submit = () => {
    const parsed = videoAttrsFor(url)
    if (!parsed) {
      setError(true)
      return
    }
    const link = url.trim()
    if (existing && current) {
      // A new address, the same size / side / autoplay / poster.
      const next = normalizeVideoEmbed({ ...current, ...parsed, title: title.trim() || parsed.title || current.title })
      const tr = editor.state.tr.setNodeMarkup(existing.pos, undefined, next)
      editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, existing.pos)))
      editor.view.focus()
    } else if (as === "link") {
      editor
        .chain()
        .focus()
        .insertContent({ type: "text", text: link, marks: [{ type: "link", attrs: { href: link } }] })
        .run()
    } else {
      editor
        .chain()
        .focus()
        .insertContent({ type: "videoEmbed", attrs: { ...parsed, title: title.trim() || parsed.title } })
        .run()
    }
    onDone()
  }

  const onFile = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith("video/")) {
      toast.error(S.video.invalid)
      return
    }
    // The same fast path as a drop: on the page at once, uploading behind it.
    dropFiles(editor.view, [file], null)
    onDone()
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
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
      {!existing ? (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">{S.video.insertAs}</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="rc-video-as" value="player" checked={as === "player"} onChange={() => setAs("player")} />
              {S.video.asPlayer}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="rc-video-as" value="link" checked={as === "link"} onChange={() => setAs("link")} />
              {S.video.asLink}
            </label>
          </div>
          {as === "link" ? <p className="text-muted-foreground text-xs">{S.video.asLinkHint}</p> : null}
        </fieldset>
      ) : null}
      {!existing ? (
        <div className="space-y-1">
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            {S.video.uploadFile}
          </Button>
          <p className="text-muted-foreground text-xs">{S.video.uploadHint}</p>
          <input
            ref={fileRef}
            type="file"
            accept="video/*"
            hidden
            onChange={(e) => {
              onFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </div>
      ) : null}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {S.video.cancel}
        </Button>
        <Button type="submit">{existing ? S.video.save : S.video.insert}</Button>
      </DialogFooter>
    </form>
  )
}
