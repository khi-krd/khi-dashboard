"use client"

import { useMemo, useState, type ComponentType, type SVGProps } from "react"
import type { Editor } from "@tiptap/react"
import { TextSelection } from "@tiptap/pm/state"
import {
  DocumentArrowDownIcon,
  MusicalNoteIcon,
  PhoneIcon,
  QrCodeIcon,
  ArrowPathRoundedSquareIcon,
  ArrowsRightLeftIcon,
  ArrowsUpDownIcon,
  ChartBarIcon,
  FolderOpenIcon,
  Bars3BottomRightIcon,
  BookOpenIcon,
  ChatBubbleBottomCenterTextIcon,
  ChatBubbleLeftRightIcon,
  ChevronDownIcon,
  ClockIcon,
  CodeBracketIcon,
  CursorArrowRaysIcon,
  DocumentTextIcon,
  ExclamationCircleIcon,
  FilmIcon,
  GlobeAltIcon,
  HashtagIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  MinusIcon,
  NumberedListIcon,
  PencilSquareIcon,
  PhotoIcon,
  PlusIcon,
  QueueListIcon,
  QuestionMarkCircleIcon,
  RectangleGroupIcon,
  RectangleStackIcon,
  ShareIcon,
  Squares2X2Icon,
  StarIcon,
  SwatchIcon,
  TableCellsIcon,
  ViewColumnsIcon,
  PresentationChartBarIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { insertFloatingTextBox } from "@/components/about/rich-page/float"
import { insertColumns, insertSpacer } from "@/components/about/rich-page/layout-blocks"
import { ctxOf } from "@/components/about/rich-page/text-toolbar"
import { keepFocus } from "@/components/about/rich-page/text-ui"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  type BlockFormat,
  insertDefinitionList,
  insertDivider,
  patchListAttrs,
  setBlockFormat,
} from "@/lib/rich-page-text-commands"
import {
  DEFAULT_FREE_ITEM,
  DEFAULT_SECTION_ATTRS,
  freeBoxToString,
  type AboutBlockKind,
} from "@/lib/rich-page/schema"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const T = NS.richPage.insertPanel
type Icon = ComponentType<SVGProps<SVGSVGElement>>

export type InsertHooks = {
  onInsertImage: () => void
  onOpenVideo: () => void
  /** Arm "place a text box": click or drag anywhere on the page. */
  onPlaceTextBox?: () => void
}

type Item = {
  id: string
  label: string
  /** Extra words the search also matches (English + Sorani synonyms). */
  keywords: string
  icon: Icon
  run: (editor: Editor, hooks: InsertHooks) => void
}
type Group = { id: string; title: string; items: Item[] }

/** The section the selection is in: a new section goes right after it. */
function sectionEnd(editor: Editor): number {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name === "pageSection") return $from.after(d)
  }
  return editor.state.doc.content.size
}

/** A wide, centred opening section: an empty big heading and lead (placeholders only — never sample text). */
function insertHero(editor: Editor) {
  const { schema } = editor.state
  const at = sectionEnd(editor)
  const heading = schema.nodes.heading.create({ level: 2, look: 1, textAlign: "center" })
  const lead = schema.nodes.paragraph.create({ variant: "lead", textAlign: "center" })
  const section = schema.nodes.pageSection.create(
    { ...DEFAULT_SECTION_ATTRS, width: "wide", padTop: "xl", padBot: "xl", bg: "site", minH: 50 },
    [heading, lead],
  )
  const tr = editor.state.tr.insert(at, section)
  editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))).scrollIntoView())
  editor.view.focus()
}

/** A new section right after the one the caret is in (a free one starts with an empty item). */
export function insertSection(editor: Editor, kind: "text" | "free") {
  const { schema } = editor.state
  const at = sectionEnd(editor)
  let section
  if (kind === "free") {
    const item = schema.nodes.freeItem.create(
      { ...DEFAULT_FREE_ITEM, d: freeBoxToString({ x: 6, y: 6, w: 40, r: 0, z: 1, h: 0 }) },
      [schema.nodes.paragraph.create()],
    )
    section = schema.nodes.pageSection.create({ ...DEFAULT_SECTION_ATTRS, kind: "free" }, item)
  } else {
    section = schema.nodes.pageSection.create({ ...DEFAULT_SECTION_ATTRS }, schema.nodes.paragraph.create())
  }
  const tr = editor.state.tr.insert(at, section)
  editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))).scrollIntoView())
  editor.view.focus()
}

const fmt = (editor: Editor, f: BlockFormat) => {
  setBlockFormat(ctxOf(editor), f)
  editor.view.focus()
}

/** Starter tables (§5.1): an empty structure only — never sample text. */
function insertStarterTable(editor: Editor, kind: "simple" | "comparison" | "hours" | "specs") {
  const spec = {
    simple: { rows: 3, cols: 3, style: "grid" },
    comparison: { rows: 5, cols: 4, style: "comparison" },
    hours: { rows: 8, cols: 2, style: "striped" },
    specs: { rows: 6, cols: 2, style: "minimal" },
  }[kind]
  const chain = editor.chain().focus()
  chain.insertPageTable({ rows: spec.rows, cols: spec.cols, withHeaderRow: true }).run()
  editor.chain().focus().setTableStyle(spec.style as never).run()
}

function listItem(editor: Editor, ordered: boolean, style?: string) {
  const chain = editor.chain().focus()
  ;(ordered ? chain.toggleOrderedList() : chain.toggleBulletList()).run()
  if (style) patchListAttrs(ctxOf(editor), { style: style as never })
}

function buildCatalog(): Group[] {
  const kinds = NS.richPage.blocks.kinds
  const about = (kind: AboutBlockKind) => (editor: Editor) => editor.chain().focus().insertAboutBlock(kind).run()
  return [
    {
      id: "text",
      title: T.groups.text,
      items: [
        { id: "p", label: T.items.p, keywords: "paragraph text body", icon: DocumentTextIcon, run: (e) => fmt(e, { kind: "paragraph", variant: null }) },
        { id: "lead", label: T.items.lead, keywords: "lead intro large", icon: Bars3BottomRightIcon, run: (e) => fmt(e, { kind: "paragraph", variant: "lead" }) },
        { id: "h2", label: T.items.h2, keywords: "heading title h2", icon: HashtagIcon, run: (e) => fmt(e, { kind: "heading", level: 2 }) },
        { id: "h3", label: T.items.h3, keywords: "heading subtitle h3", icon: HashtagIcon, run: (e) => fmt(e, { kind: "heading", level: 3 }) },
        { id: "quote", label: T.items.quote, keywords: "quote blockquote", icon: ChatBubbleBottomCenterTextIcon, run: (e) => fmt(e, { kind: "quote", variant: "line" }) },
        { id: "pull", label: T.items.pull, keywords: "pull quote big", icon: ChatBubbleBottomCenterTextIcon, run: (e) => fmt(e, { kind: "quote", variant: "pull" }) },
        { id: "callout", label: T.items.callout, keywords: "callout box note info warning", icon: ExclamationCircleIcon, run: (e) => fmt(e, { kind: "callout", tone: "info" }) },
        { id: "code", label: T.items.code, keywords: "code block pre", icon: CodeBracketIcon, run: (e) => fmt(e, { kind: "code", variant: "code" }) },
        { id: "footnote", label: NS.richPage.blocks.footnote.title, keywords: "footnote note reference source citation", icon: HashtagIcon, run: (e) => e.chain().focus().insertFootnote().run() },
        { id: "divider", label: T.items.divider, keywords: "divider line hr separator", icon: MinusIcon, run: (e) => { insertDivider(ctxOf(e), "line"); e.view.focus() } },
        { id: "bullets", label: T.items.bullets, keywords: "list bullet ul", icon: ListBulletIcon, run: (e) => listItem(e, false) },
        { id: "numbers", label: T.items.numbers, keywords: "list numbered ol", icon: NumberedListIcon, run: (e) => listItem(e, true) },
        { id: "checklist", label: T.items.checklist, keywords: "checklist check tick list", icon: CheckCircleIcon, run: (e) => listItem(e, false, "checklist") },
        { id: "definition", label: T.items.definition, keywords: "definition glossary term dl", icon: BookOpenIcon, run: (e) => { insertDefinitionList(ctxOf(e)); e.view.focus() } },
      ],
    },
    {
      id: "tables",
      title: T.groups.tables,
      items: [
        { id: "t-simple", label: T.items.tableSimple, keywords: "table simple grid", icon: TableCellsIcon, run: (e) => insertStarterTable(e, "simple") },
        { id: "t-compare", label: T.items.tableCompare, keywords: "table comparison compare", icon: TableCellsIcon, run: (e) => insertStarterTable(e, "comparison") },
        { id: "t-hours", label: T.items.tableHours, keywords: "table working hours schedule", icon: ClockIcon, run: (e) => insertStarterTable(e, "hours") },
        { id: "t-specs", label: T.items.tableSpecs, keywords: "table specifications specs", icon: QueueListIcon, run: (e) => insertStarterTable(e, "specs") },
      ],
    },
    {
      id: "media",
      title: T.groups.media,
      items: [
        { id: "image", label: NS.richPage.toolbar.image, keywords: "image picture photo upload drop", icon: PhotoIcon, run: (_e, h) => h.onInsertImage() },
        { id: "video", label: NS.richPage.toolbar.videoShort, keywords: "video youtube vimeo film mp4 file upload player link", icon: FilmIcon, run: (_e, h) => h.onOpenVideo() },
        { id: "beforeafter", label: kinds.beforeAfter, keywords: "before after compare slider restoration", icon: ArrowsRightLeftIcon, run: about("beforeAfter") },
        { id: "audio", label: kinds.audio, keywords: "audio sound mp3 message voice player", icon: MusicalNoteIcon, run: about("audio") },
        { id: "pdf", label: kinds.pdf, keywords: "pdf document file download profile", icon: DocumentArrowDownIcon, run: about("pdf") },
        { id: "gallery", label: kinds.gallery, keywords: "gallery images lightbox", icon: Squares2X2Icon, run: about("gallery") },
        { id: "logos", label: kinds.logos, keywords: "logos partners clients strip", icon: RectangleStackIcon, run: about("logos") },
      ],
    },
    {
      id: "layout",
      title: T.groups.layout,
      items: [
        { id: "sec-text", label: T.items.sectionText, keywords: "section text new page", icon: DocumentTextIcon, run: (e) => insertSection(e, "text") },
        { id: "hero", label: kinds.hero, keywords: "hero banner intro opening big heading", icon: PresentationChartBarIcon, run: (e) => insertHero(e) },
        { id: "tabs", label: kinds.tabs, keywords: "tabs mission vision values accordion", icon: FolderOpenIcon, run: about("tabs") },
        { id: "readmore", label: kinds.readMore, keywords: "read more collapsible expand details", icon: ChevronDownIcon, run: about("readMore") },
        { id: "bento", label: kinds.bento, keywords: "bento grid cells sizes", icon: Squares2X2Icon, run: about("bento") },
        { id: "flips", label: kinds.flips, keywords: "flip cards front back", icon: ArrowPathRoundedSquareIcon, run: about("flips") },
        { id: "marquee", label: kinds.marquee, keywords: "marquee ticker scrolling ribbon", icon: ArrowsRightLeftIcon, run: about("marquee") },
        { id: "sec-free", label: T.items.sectionFree, keywords: "section free layout canvas drag anywhere", icon: PresentationChartBarIcon, run: (e) => insertSection(e, "free") },
        { id: "cols2", label: T.items.cols(2), keywords: "columns 2 two", icon: ViewColumnsIcon, run: (e) => insertColumns(e, 2) },
        { id: "cols3", label: T.items.cols(3), keywords: "columns 3 three", icon: ViewColumnsIcon, run: (e) => insertColumns(e, 3) },
        { id: "cols4", label: T.items.cols(4), keywords: "columns 4 four", icon: ViewColumnsIcon, run: (e) => insertColumns(e, 4) },
        { id: "spacer", label: NS.richPage.layout.spacer, keywords: "spacer space gap height", icon: ArrowsUpDownIcon, run: (e) => insertSpacer(e) },
        { id: "tbox-free", label: NS.richPage.float.textBox, keywords: "text box floating free anywhere frame word move position", icon: PencilSquareIcon, run: (e, h) => (h.onPlaceTextBox ? h.onPlaceTextBox() : insertFloatingTextBox(e.view)) },
        { id: "tbox", label: NS.richPage.tbox.label, keywords: "text box card box", icon: ChatBubbleLeftRightIcon, run: (e) => e.chain().focus().insertTextBox().run() },
        { id: "cards", label: NS.richPage.toolbar.cards, keywords: "cards team feature group", icon: RectangleGroupIcon, run: (e) => e.chain().focus().insertCardGroup().run() },
        { id: "buttons", label: NS.richPage.buttons.insert, keywords: "button cta action link", icon: CursorArrowRaysIcon, run: (e) => e.chain().focus().insertButtonGroup().run() },
      ],
    },
    {
      id: "about",
      title: T.groups.about,
      items: [
        { id: "timeline", label: kinds.timeline, keywords: "timeline history years", icon: ClockIcon, run: about("timeline") },
        { id: "stats", label: kinds.stats, keywords: "stats numbers counters figures", icon: PresentationChartBarIcon, run: about("stats") },
        { id: "aquote", label: kinds.quote, keywords: "testimonial quote person", icon: ChatBubbleBottomCenterTextIcon, run: about("quote") },
        { id: "faq", label: kinds.faq, keywords: "faq questions answers accordion", icon: QuestionMarkCircleIcon, run: about("faq") },
        { id: "icon", label: kinds.icon, keywords: "icon symbol", icon: StarIcon, run: about("icon") },
        { id: "shape", label: kinds.shape, keywords: "shape rectangle circle line decoration", icon: SwatchIcon, run: about("shape") },
        { id: "steps", label: kinds.steps, keywords: "process steps numbered how we work", icon: ListBulletIcon, run: about("steps") },
        { id: "bars", label: kinds.bars, keywords: "progress bars skills percentage", icon: ChartBarIcon, run: about("bars") },
        { id: "toc", label: kinds.toc, keywords: "table of contents toc outline", icon: QueueListIcon, run: about("toc") },
      ],
    },
    {
      id: "contact",
      title: T.groups.contact,
      items: [
        { id: "contact", label: kinds.contact, keywords: "contact address phone email hours whatsapp open now", icon: PhoneIcon, run: about("contact") },
        { id: "cform", label: kinds.contactForm, keywords: "contact form message email send write us", icon: ChatBubbleLeftRightIcon, run: about("contactForm") },
        { id: "qr", label: kinds.qr, keywords: "qr code scan whatsapp link location", icon: QrCodeIcon, run: about("qr") },
        { id: "map", label: kinds.map, keywords: "map location address google openstreetmap", icon: MapPinIcon, run: about("map") },
        { id: "social", label: kinds.social, keywords: "social links facebook instagram twitter", icon: ShareIcon, run: about("social") },
        { id: "cbuttons", label: T.items.contactButtons, keywords: "whatsapp phone email contact button", icon: GlobeAltIcon, run: (e) => e.chain().focus().insertButtonGroup().run() },
      ],
    },
  ]
}

const CATALOG = buildCatalog()

/** The + panel (§13): every block, grouped, searchable in Sorani and English. */
export function InsertPanel({ editor, hooks, disabled }: { editor: Editor; hooks: InsertHooks; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const groups = useMemo(
    () =>
      CATALOG.map((g) => ({
        ...g,
        items: q ? g.items.filter((i) => `${i.label} ${i.keywords} ${g.title}`.toLowerCase().includes(q)) : g.items,
      })).filter((g) => g.items.length),
    [q],
  )

  const run = (item: Item) => {
    setOpen(false)
    setQuery("")
    // Let the popover release focus first so the editor receives the insert.
    requestAnimationFrame(() => item.run(editor, hooks))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={T.open}
        title={T.open}
        onMouseDown={keepFocus}
        className="bg-primary text-primary-foreground hover:bg-primary/90 flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium disabled:opacity-40"
      >
        <PlusIcon className="size-4" />
        {T.open}
        <ChevronDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(36rem,82vh)] w-[26rem] gap-2 overflow-hidden p-0" dir={UI_DIR}>
        <div className="border-b p-2">
          <label className="relative block">
            <MagnifyingGlassIcon className="text-muted-foreground pointer-events-none absolute inset-y-0 start-2 my-auto size-4" />
            <input
              autoFocus
              type="search"
              aria-label={T.search}
              placeholder={T.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="border-input bg-background h-8 w-full rounded-md border ps-8 pe-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          </label>
        </div>
        <div className="max-h-[30rem] overflow-auto p-2">
          {groups.length ? (
            groups.map((g) => (
              <div key={g.id} role="group" aria-label={g.title} className="mb-2">
                <p className="text-muted-foreground px-1 pb-1 text-[10px] font-semibold">{g.title}</p>
                <div className="grid grid-cols-2 gap-1">
                  {g.items.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={keepFocus}
                        onClick={() => run(item)}
                        className={cn("hover:bg-accent flex items-center gap-2 rounded-md border px-2 py-1.5 text-start text-xs")}
                      >
                        <Icon className="text-muted-foreground size-4 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground px-2 py-6 text-center text-sm">{T.none}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
