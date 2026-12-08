"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import type { Editor } from "@tiptap/react"
import type { EditorState } from "@tiptap/pm/state"
import {
  ArrowsPointingOutIcon,
  CubeIcon,
  PencilSquareIcon,
  PhotoIcon,
  RectangleGroupIcon,
  ViewColumnsIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { selectedImage } from "@/components/about/rich-page/editor-extensions"
import {
  AboutBlockToolbarBody,
  aboutBlockContext,
  cardContext,
  CardToolbarBody,
  ColumnsToolbarBody,
  FreeItemToolbarBody,
  ImageToolbarBody,
  textBoxContext,
  TextBoxToolbarBody,
  useEditorTick,
} from "@/components/about/rich-page/floating-toolbars"
import { freeItemContext } from "@/components/about/rich-page/free-items"
import { columnsContext } from "@/components/about/rich-page/layout-blocks"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { cn } from "@/lib/utils"

const T = NS.richPage.tools

export type ToolKind = "picture" | "cards" | "textbox" | "columns" | "block" | "item"

/** The tools that apply to the selection, the most specific first (a card inside a floating item: cards, then item). */
export function toolKinds(state: EditorState): ToolKind[] {
  const out: ToolKind[] = []
  if (selectedImage(state)) out.push("picture")
  if (cardContext(state)) out.push("cards")
  if (textBoxContext(state)) out.push("textbox")
  if (columnsContext(state)) out.push("columns")
  if (aboutBlockContext(state)) out.push("block")
  if (freeItemContext(state)) out.push("item")
  return out
}

const KIND: Record<ToolKind, { label: () => string; icon: typeof PhotoIcon }> = {
  picture: { label: () => T.picture, icon: PhotoIcon },
  cards: { label: () => T.cards, icon: RectangleGroupIcon },
  textbox: { label: () => T.textbox, icon: PencilSquareIcon },
  columns: { label: () => T.columns, icon: ViewColumnsIcon },
  block: { label: () => T.block, icon: CubeIcon },
  item: { label: () => T.item, icon: ArrowsPointingOutIcon },
}

/** The name of the tools button in the main toolbar: what the selection is, or just "Tools". */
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

/** Whether the tools row is open — remembered between visits (closed until the owner opens it). */
export function useToolsOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(subscribe, readOpen, () => false)
  const set = (next: boolean) => {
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
}

/**
 * The tools row — Word's contextual ribbon tab: docked under the main toolbar, never over the page.
 * It opens and closes only from its buttons (the Tools button in the toolbar, its ✕, or Esc), and
 * shows the tools of what is selected: a picture, a card, a text box, columns, a block, a floating
 * item. When two apply (a card inside a floating item) they are tabs.
 */
export function ToolsDock({ editor, open, onClose, hooks }: { editor: Editor; open: boolean; onClose: () => void; hooks: ToolsDockHooks }) {
  useEditorTick(editor)
  const kinds = toolKinds(editor.state)
  const [picked, setPicked] = useState<ToolKind | null>(null)
  const active: ToolKind | null = picked && kinds.includes(picked) ? picked : (kinds[0] ?? null)

  // Esc puts the tools away (a dialog or menu that is open takes the Esc first; so does text-box placing).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // (Not `defaultPrevented`: the editor itself marks every Escape as handled.)
      if (e.key !== "Escape") return
      if (document.querySelector('[data-slot="dialog-content"]:not([data-closed]), [data-slot="popover-content"]:not([data-closed])')) return
      if (document.documentElement.classList.contains("rc-placing")) return
      onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null
  const keep = (e: { preventDefault: () => void }) => e.preventDefault()

  return (
    <div className="bg-muted/40 flex items-start gap-2 border-b px-2 py-1" dir={UI_DIR} data-rc-tools-dock>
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
        {active === "cards" ? <CardToolbarBody editor={editor} onPickImage={hooks.onPickCardImage} /> : null}
        {active === "textbox" ? <TextBoxToolbarBody editor={editor} /> : null}
        {active === "columns" ? <ColumnsToolbarBody editor={editor} /> : null}
        {active === "block" ? <AboutBlockToolbarBody editor={editor} onPickMedia={hooks.onPickMedia} onUploadFile={hooks.onUploadFile} /> : null}
        {active === "item" ? <FreeItemToolbarBody editor={editor} /> : null}
        {active == null ? <p className="text-muted-foreground px-1 py-1.5 text-xs">{T.hint}</p> : null}
      </div>
      <button
        type="button"
        title={`${T.close} (Esc)`}
        aria-label={`${T.close} (Esc)`}
        onMouseDown={keep}
        onClick={onClose}
        className="text-muted-foreground hover:bg-destructive mt-1 grid size-7 shrink-0 place-items-center rounded-md hover:text-white"
      >
        <XMarkIcon className="size-4" />
      </button>
    </div>
  )
}
