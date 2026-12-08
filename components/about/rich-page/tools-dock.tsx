"use client"

import { useState, useSyncExternalStore } from "react"
import type { Editor } from "@tiptap/react"
import type { EditorState } from "@tiptap/pm/state"
import {
  ArrowsPointingOutIcon,
  CubeIcon,
  FilmIcon,
  PencilSquareIcon,
  PhotoIcon,
  RectangleGroupIcon,
  TableCellsIcon,
  TrashIcon,
  ViewColumnsIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { confirmDelete } from "@/components/about/rich-page/delete"
import { selectedImage, selectedVideo } from "@/components/about/rich-page/editor-extensions"
import {
  AboutBlockToolbarBody,
  aboutBlockContext,
  Btn,
  cardContext,
  CardToolbarBody,
  ColumnsToolbarBody,
  FreeItemToolbarBody,
  ImageToolbarBody,
  textBoxContext,
  TextBoxToolbarBody,
  useEditorTick,
  VideoToolbarBody,
} from "@/components/about/rich-page/floating-toolbars"
import { freeItemContext } from "@/components/about/rich-page/free-items"
import { columnsContext } from "@/components/about/rich-page/layout-blocks"
import { RichTableMenu } from "@/components/about/rich-page/table-menu"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { cn } from "@/lib/utils"

const T = NS.richPage.tools

export type ToolKind = "picture" | "video" | "cards" | "textbox" | "columns" | "table" | "block" | "item"

/** The caret is inside a table (its cells). */
export function inTable(state: EditorState): boolean {
  const $p = state.selection.$from
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === "table") return true
  return false
}

/** The tools that apply to the selection, the most specific first (a card inside a floating item: cards, then item). */
export function toolKinds(state: EditorState): ToolKind[] {
  const out: ToolKind[] = []
  if (selectedImage(state)) out.push("picture")
  if (selectedVideo(state)) out.push("video")
  if (cardContext(state)) out.push("cards")
  if (textBoxContext(state)) out.push("textbox")
  if (inTable(state)) out.push("table")
  if (columnsContext(state)) out.push("columns")
  if (aboutBlockContext(state)) out.push("block")
  if (freeItemContext(state)) out.push("item")
  return out
}

const KIND: Record<ToolKind, { label: () => string; icon: typeof PhotoIcon }> = {
  picture: { label: () => T.picture, icon: PhotoIcon },
  video: { label: () => T.video, icon: FilmIcon },
  cards: { label: () => T.cards, icon: RectangleGroupIcon },
  textbox: { label: () => T.textbox, icon: PencilSquareIcon },
  columns: { label: () => T.columns, icon: ViewColumnsIcon },
  table: { label: () => T.table, icon: TableCellsIcon },
  block: { label: () => T.block, icon: CubeIcon },
  item: { label: () => T.item, icon: ArrowsPointingOutIcon },
}

/** The name of the Tools tab: what the selection is, or just "Tools". */
export function toolsLabel(kinds: readonly ToolKind[]): string {
  return kinds.length ? KIND[kinds[0]].label() : T.label
}

const STORAGE = "rc-tools-dock"
const listeners = new Set<() => void>()
let remembered: boolean | null = null
const readOpen = () => {
  if (remembered == null) {
    try {
      remembered = window.localStorage.getItem(STORAGE) === "1"
    } catch {
      remembered = false // private window: starts closed
    }
  }
  return remembered
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Whether the Tools tab is the open one — remembered between visits (the Home tab until the owner opens it). */
export function useToolsOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(subscribe, readOpen, () => false)
  const set = (next: boolean) => {
    if (remembered === next) return
    remembered = next
    try {
      window.localStorage.setItem(STORAGE, next ? "1" : "0")
    } catch {
      // Not remembered, still works.
    }
    for (const fn of listeners) fn()
  }
  return [open, set]
}

export type ToolsDockHooks = {
  onReplaceImage: () => void
  onCrop: (src: string) => void
  onHotspots: (pos: number) => void
  onPickCardImage: (cardPos: number) => void
  onPickMedia?: (cb: (url: string) => void) => void
  onUploadFile?: (file: File) => Promise<string>
  /** Open the video dialog on the selected player. */
  onEditVideo: () => void
}

/** The table tools: the common row / column operations as buttons, the rest (design, widths, CSV…) in the table menu. */
function TableToolbarBody({ editor }: { editor: Editor }) {
  const S = NS.richPage.tables
  const run = (fn: (c: ReturnType<Editor["chain"]>) => { run: () => boolean }) => () => fn(editor.chain().focus()).run()
  return (
    <div className="text-foreground relative flex max-w-full flex-col gap-1.5 py-1" dir={UI_DIR} data-rc-toolbar="table">
      <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label={T.table}>
        <Btn wide label={S.rowAbove} onClick={run((c) => c.addRowBefore())}>{S.rowAbove}</Btn>
        <Btn wide label={S.rowBelow} onClick={run((c) => c.addRowAfter())}>{S.rowBelow}</Btn>
        <Btn wide label={S.deleteRow} onClick={run((c) => c.deleteRow())}>{S.deleteRow}</Btn>
        <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />
        <Btn wide label={S.colBefore} onClick={run((c) => c.addColumnBefore())}>{S.colBefore}</Btn>
        <Btn wide label={S.colAfter} onClick={run((c) => c.addColumnAfter())}>{S.colAfter}</Btn>
        <Btn wide label={S.deleteCol} onClick={run((c) => c.deleteColumn())}>{S.deleteCol}</Btn>
        <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />
        <Btn wide label={S.merge} disabled={!editor.can().mergeCells()} onClick={run((c) => c.mergeCells())}>{S.merge}</Btn>
        <Btn wide label={S.split} disabled={!editor.can().splitCell()} onClick={run((c) => c.splitCell())}>{S.split}</Btn>
        <Btn wide label={S.headerRow} onClick={run((c) => c.toggleHeaderRow())}>{S.headerRow}</Btn>
        <span className="bg-border mx-1 h-5 w-px shrink-0" aria-hidden />
        <span className="text-muted-foreground px-1 text-[11px]">{S.design}</span>
        <RichTableMenu editor={editor} />
        <Btn label={S.deleteTable} onClick={() => confirmDelete(editor.view, S.deleteTable, () => editor.chain().focus().deleteTable().run())}>
          <TrashIcon className="size-4" />
        </Btn>
      </div>
    </div>
  )
}

/**
 * The Tools tab's body — Word's contextual ribbon tab, docked under the tab strip, never over the
 * page. It shows the tools of what is selected: a picture, a video, a card, a text box, a table,
 * columns, a block, a floating item. When two apply (a card inside a floating item) they are tabs.
 */
export function ToolsDock({ editor, hooks }: { editor: Editor; hooks: ToolsDockHooks }) {
  useEditorTick(editor)
  const kinds = toolKinds(editor.state)
  const [picked, setPicked] = useState<ToolKind | null>(null)
  const active: ToolKind | null = picked && kinds.includes(picked) ? picked : (kinds[0] ?? null)
  const keep = (e: { preventDefault: () => void }) => e.preventDefault()

  return (
    <div className="flex min-w-0 flex-1 items-start gap-2" dir={UI_DIR} data-rc-tools-dock>
      {kinds.length > 1 ? (
        <div role="tablist" aria-label={T.label} className="flex shrink-0 flex-col gap-0.5 border-e pe-2 pt-1">
          {kinds.map((k) => {
            const Icon = KIND[k].icon
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active === k}
                onMouseDown={keep}
                onClick={() => setPicked(k)}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap",
                  active === k ? "bg-background text-primary shadow-sm ring-1 ring-ring/30" : "text-muted-foreground hover:bg-accent",
                )}
              >
                <Icon className="size-4" />
                {KIND[k].label()}
              </button>
            )
          })}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        {active === "picture" ? <ImageToolbarBody editor={editor} onReplace={hooks.onReplaceImage} onCrop={hooks.onCrop} onHotspots={hooks.onHotspots} /> : null}
        {active === "video" ? <VideoToolbarBody editor={editor} onChange={hooks.onEditVideo} onPickMedia={hooks.onPickMedia} /> : null}
        {active === "cards" ? <CardToolbarBody editor={editor} onPickImage={hooks.onPickCardImage} /> : null}
        {active === "textbox" ? <TextBoxToolbarBody editor={editor} /> : null}
        {active === "table" ? <TableToolbarBody editor={editor} /> : null}
        {active === "columns" ? <ColumnsToolbarBody editor={editor} /> : null}
        {active === "block" ? <AboutBlockToolbarBody editor={editor} onPickMedia={hooks.onPickMedia} onUploadFile={hooks.onUploadFile} /> : null}
        {active === "item" ? <FreeItemToolbarBody editor={editor} /> : null}
        {active == null ? <p className="text-muted-foreground px-1 py-1.5 text-xs">{T.hint}</p> : null}
      </div>
    </div>
  )
}
