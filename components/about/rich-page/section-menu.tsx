"use client"

import { useState } from "react"
import type { Editor } from "@tiptap/react"
import { Cog6ToothIcon, DocumentDuplicateIcon, DocumentTextIcon, RectangleStackIcon, Squares2X2Icon, TrashIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { deleteSection, duplicateSection, openSectionSettings } from "@/components/about/rich-page/editor-extensions"
import { insertSection } from "@/components/about/rich-page/insert-panel"
import { activeSection } from "@/components/about/rich-page/page-ruler"
import { keepFocus } from "@/components/about/rich-page/text-ui"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { applySectionPreset, presetOf, SECTION_PRESETS } from "@/lib/rich-page-section-presets"
import { cn } from "@/lib/utils"

const S = NS.richPage.section
const V = NS.richPage.view

/**
 * The toolbar's Section menu: the page is a stack of sections, and this is where you add one,
 * give the current one a style in one click, open its settings, duplicate or delete it. (The same
 * actions sit on the bar that appears over a hovered section.)
 */
export function SectionMenu({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const active = activeSection(editor)
  const index = active ? sectionIndex(editor, active.pos) : -1
  const current = active ? presetOf(active.attrs) : null

  /** An action closes the menu (the page is what changed); a style keeps it open to try another. */
  const run = (fn: () => void, keepOpen = false) => () => {
    fn()
    if (!keepOpen) setOpen(false)
    editor.view.focus()
  }
  const style = (id: (typeof SECTION_PRESETS)[number]["id"]) =>
    run(() => {
      if (!active) return
      const next = applySectionPreset(active.attrs, id)
      editor.view.dispatch(editor.state.tr.setNodeMarkup(active.pos, undefined, next as unknown as Record<string, unknown>))
    }, true)

  const item = "hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs disabled:opacity-40"

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={S.label}
        title={S.label}
        onMouseDown={keepFocus}
        className="hover:bg-accent data-popup-open:bg-accent flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs"
      >
        <RectangleStackIcon className="size-4" />
        {S.label}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[21rem] gap-2 p-2" dir={UI_DIR}>
        <div className="space-y-0.5">
          <button type="button" onMouseDown={keepFocus} onClick={run(() => insertSection(editor, "text"))} className={item}>
            <DocumentTextIcon className="size-4 shrink-0" />
            {S.newText}
          </button>
          <button type="button" onMouseDown={keepFocus} onClick={run(() => insertSection(editor, "free"))} className={item}>
            <Squares2X2Icon className="size-4 shrink-0" />
            {S.newFree}
          </button>
          <p className="text-muted-foreground px-2 pb-1 text-[11px]">{S.newHint}</p>
        </div>
        <div className="space-y-1 border-t pt-2">
          <h3 className="px-2 text-xs font-semibold">
            {S.style}
            {index >= 0 ? <span className="text-muted-foreground ms-1 font-normal">· {V.section(String(index + 1))}</span> : null}
          </h3>
          {active ? (
            <div role="radiogroup" aria-label={S.style} className="grid grid-cols-2 gap-1 px-1">
              {SECTION_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={current === p.id}
                  title={S.presets[p.id]}
                  onMouseDown={keepFocus}
                  onClick={style(p.id)}
                  className={cn(
                    "flex min-w-0 items-center gap-1.5 rounded-md border px-1.5 py-1 text-start text-[11px]",
                    current === p.id ? "border-primary bg-accent" : "hover:bg-accent",
                  )}
                >
                  <i aria-hidden className="h-3 w-4 shrink-0 rounded-sm border border-black/10" style={{ background: p.swatch }} />
                  <span className="truncate">{S.presets[p.id]}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground px-2 text-[11px]">{S.noSection}</p>
          )}
          <p className="text-muted-foreground px-2 text-[11px]">{S.styleHint}</p>
        </div>
        <div className="space-y-0.5 border-t pt-2">
          <button type="button" disabled={!active} onMouseDown={keepFocus} onClick={run(() => active && openSectionSettings(editor.view, active.pos))} className={item}>
            <Cog6ToothIcon className="size-4 shrink-0" />
            {S.settings}
          </button>
          <button type="button" disabled={!active} onMouseDown={keepFocus} onClick={run(() => active && duplicateSection(editor.view, active.pos))} className={item}>
            <DocumentDuplicateIcon className="size-4 shrink-0" />
            {S.duplicate}
          </button>
          <button type="button" disabled={!active} onMouseDown={keepFocus} onClick={run(() => active && deleteSection(editor.view, active.pos))} className={cn(item, "text-destructive")}>
            <TrashIcon className="size-4 shrink-0" />
            {S.deleteSec}
          </button>
          <p className="text-muted-foreground px-2 pt-1 text-[11px]">{S.fitNote}</p>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Which top-level section (0-based) starts at `pos`. */
function sectionIndex(editor: Editor, pos: number): number {
  let i = -1
  let found = -1
  editor.state.doc.forEach((node, offset) => {
    i++
    if (offset === pos) found = i
  })
  return found
}
