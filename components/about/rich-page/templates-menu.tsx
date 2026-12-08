"use client"

import { useState } from "react"
import type { Editor } from "@tiptap/react"
import { DOMSerializer, type Node as PMNode } from "@tiptap/pm/model"
import { BookmarkSquareIcon, TrashIcon } from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { fieldInput, keepFocus } from "@/components/about/rich-page/text-ui"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { newCustomStyleId } from "@/lib/rich-page-text-commands"
import {
  MAX_TEMPLATE_HTML,
  MAX_TEMPLATES,
  normalizeTextStyles,
  type PageTemplate,
  type TemplateKind,
  type TextStyles,
} from "@/lib/rich-page/formats"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const T = NS.richPage.templates

/** Blocks worth saving as a unit (a paragraph on its own is not a design). */
const BLOCKS = new Set([
  "cardGroup",
  "columns",
  "textBox",
  "buttonGroup",
  "timeline",
  "aboutStats",
  "aboutFaq",
  "aboutGallery",
  "aboutLogos",
  "aboutQuote",
  "aboutSocial",
  "aboutMap",
  "aboutToc",
  "callout",
  "blockquote",
  "videoEmbed",
  "freeItem",
])

type Savable = { kind: TemplateKind; node: PMNode }

/** What "save as template" would save for the cursor's place: its table, block, or section. */
function savablesAt(editor: Editor): Savable[] {
  const { $from } = editor.state.selection
  const out: Savable[] = []
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === "table") out.push({ kind: "table", node })
    else if (BLOCKS.has(node.type.name) && !out.some((o) => o.kind === "block")) out.push({ kind: "block", node })
    else if (node.type.name === "pageSection") out.push({ kind: "section", node })
  }
  return out
}

function htmlOf(editor: Editor, node: PMNode): string {
  const wrap = document.createElement("div")
  wrap.appendChild(DOMSerializer.fromSchema(editor.state.schema).serializeNode(node))
  return wrap.innerHTML
}

function sectionEnd(editor: Editor): number {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "pageSection") return $from.after(d)
  return editor.state.doc.content.size
}

export function TemplatesMenu({
  editor,
  styles,
  onChange,
}: {
  editor: Editor
  styles: TextStyles
  onChange: (next: TextStyles) => void
}) {
  const [name, setName] = useState("")
  const [pick, setPick] = useState<TemplateKind | null>(null)
  const templates = styles.templates ?? []

  // The options depend on where the cursor is — computed when the menu is open.
  const savables = savablesAt(editor)
  const chosen = savables.find((s) => s.kind === pick) ?? savables[0]

  const save = () => {
    const label = name.trim()
    if (!chosen || !label) return
    if (templates.length >= MAX_TEMPLATES) {
      toast.error(T.tooMany)
      return
    }
    const html = htmlOf(editor, chosen.node)
    if (html.length > MAX_TEMPLATE_HTML) {
      toast.error(T.tooBig)
      return
    }
    const entry: PageTemplate = { id: newCustomStyleId(templates.map((t) => t.id)), name: label.slice(0, 60), kind: chosen.kind, html }
    onChange(normalizeTextStyles({ ...styles, templates: [...templates, entry] }))
    setName("")
    toast(T.saved)
  }

  const insert = (t: PageTemplate) => {
    const chain = editor.chain().focus()
    if (t.kind === "section") chain.insertContentAt(sectionEnd(editor), t.html).run()
    else chain.insertContent(t.html).run()
    toast(T.inserted)
  }

  const remove = (id: string) => {
    if (!window.confirm(T.removeConfirm)) return
    onChange(normalizeTextStyles({ ...styles, templates: templates.filter((t) => t.id !== id) }))
  }

  const kindLabel = (k: TemplateKind) => (k === "section" ? T.whatSection : k === "table" ? T.whatTable : T.whatBlock)

  return (
    <Popover>
      <PopoverTrigger
        aria-label={T.title}
        title={T.title}
        onMouseDown={keepFocus}
        className="hover:bg-accent data-popup-open:bg-accent flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs"
      >
        <BookmarkSquareIcon className="size-4" />
        {T.open}
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(34rem,80vh)] w-[22rem] gap-3 overflow-auto p-3" dir={UI_DIR}>
        <section aria-label={T.saveTitle} className="space-y-2">
          <h3 className="text-xs font-semibold">{T.saveTitle}</h3>
          {savables.length ? (
            <>
              <div role="radiogroup" aria-label={T.what} className="flex flex-wrap gap-1">
                {savables.map((s) => (
                  <button
                    key={s.kind}
                    type="button"
                    role="radio"
                    aria-checked={chosen?.kind === s.kind}
                    onMouseDown={keepFocus}
                    onClick={() => setPick(s.kind)}
                    className={cn("rounded-md border px-2 py-0.5 text-xs", chosen?.kind === s.kind && "bg-accent ring-ring/40 ring-1")}
                  >
                    {kindLabel(s.kind)}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <input
                  aria-label={T.name}
                  placeholder={T.namePlaceholder}
                  value={name}
                  maxLength={60}
                  className={cn(fieldInput, "flex-1")}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), save())}
                />
                <button type="button" disabled={!name.trim()} onClick={save} className="bg-primary text-primary-foreground rounded-md px-2 text-xs disabled:opacity-40">
                  {T.save}
                </button>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-[11px]">{T.nothing}</p>
          )}
        </section>
        <section aria-label={T.list} className="space-y-1 border-t pt-2">
          <h3 className="text-xs font-semibold">{T.list}</h3>
          {templates.length === 0 ? (
            <p className="text-muted-foreground text-[11px]">{T.empty}</p>
          ) : (
            <ul className="space-y-1">
              {templates.map((t) => (
                <li key={t.id} className="flex items-center gap-1">
                  <button type="button" onMouseDown={keepFocus} onClick={() => insert(t)} title={T.insert} className="hover:bg-accent flex min-w-0 flex-1 items-center gap-2 rounded-md border px-2 py-1 text-start text-xs">
                    <span className="bg-muted rounded px-1 text-[10px]">{T.kinds[t.kind]}</span>
                    <span className="truncate">{t.name}</span>
                  </button>
                  <button type="button" onClick={() => remove(t.id)} aria-label={T.remove} title={T.remove} className="text-destructive hover:bg-destructive/10 rounded-md p-1">
                    <TrashIcon className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </PopoverContent>
    </Popover>
  )
}
