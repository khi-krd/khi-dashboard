"use client"

import { useState } from "react"
import type { Editor } from "@tiptap/react"
import type { Node as PMNode } from "@tiptap/pm/model"
import { ChatBubbleBottomCenterTextIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { DEFAULT_BLOCK_SETTINGS, normalizeBlockSettings, normalizeNote, NOTE_MAX } from "@/lib/rich-page/formats"
import { normalizeSectionAttrs } from "@/lib/rich-page/schema"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.note

type Target = { pos: number; node: PMNode; kind: "block" | "section" }

/** The paragraph / heading holding the caret, else its section. */
export function noteTarget(editor: Editor): Target | null {
  const { $from } = editor.state.selection
  let section: Target | null = null
  for (let d = $from.depth; d >= 0; d--) {
    const node = $from.node(d)
    const name = node.type.name
    if (name === "paragraph" || name === "heading") return { pos: $from.before(d), node, kind: "block" }
    if (name === "pageSection" && !section) section = { pos: $from.before(d), node, kind: "section" }
  }
  return section
}

export function noteOf(target: Target | null): string {
  if (!target) return ""
  if (target.kind === "section") return normalizeSectionAttrs(target.node.attrs).note
  return normalizeBlockSettings((target.node.attrs.block ?? {}) as Record<string, unknown>).note ?? ""
}

/** Writes (or clears) the private note of a block or section. */
export function setNote(editor: Editor, target: Target, raw: string) {
  const note = normalizeNote(raw)
  const { tr } = editor.state
  if (target.kind === "section") {
    const next = normalizeSectionAttrs({ ...target.node.attrs, note })
    editor.view.dispatch(tr.setNodeMarkup(target.pos, undefined, next as unknown as Record<string, unknown>))
    return
  }
  const settings = normalizeBlockSettings({ ...DEFAULT_BLOCK_SETTINGS, ...((target.node.attrs.block ?? {}) as object), note })
  const isDefault = JSON.stringify(settings) === JSON.stringify(DEFAULT_BLOCK_SETTINGS)
  editor.view.dispatch(tr.setNodeMarkup(target.pos, undefined, { ...target.node.attrs, block: isDefault ? null : settings }))
}

/**
 * Private admin note (spec §16.8) on the block at the caret. Saved with the
 * draft and its versions; never shown on the website, never in the public data.
 */
export function NoteButton({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const [open, setOpen] = useState(false)
  const target = noteTarget(editor)
  const current = noteOf(target)
  const [text, setText] = useState("")
  // Opening reads the note of the block under the caret at that moment.
  const openChange = (next: boolean) => {
    if (next) setText(noteOf(noteTarget(editor)))
    setOpen(next)
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title={S.title}
            aria-label={S.title}
            aria-pressed={!!current}
            onMouseDown={(e) => e.preventDefault()}
            className={cn(
              "hover:bg-accent hover:text-accent-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs transition-colors disabled:opacity-40",
              current && "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
            )}
            disabled={!target}
          />
        }
      >
        <ChatBubbleBottomCenterTextIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent dir={UI_DIR} align="end" className="w-80 space-y-2 p-3">
        <p className="text-xs font-semibold">{target?.kind === "section" ? S.forSection : S.forBlock}</p>
        <p className="text-muted-foreground text-[11px] leading-snug">{S.hint}</p>
        <textarea
          value={text}
          maxLength={NOTE_MAX}
          rows={4}
          onChange={(e) => setText(e.target.value)}
          aria-label={S.title}
          placeholder={S.placeholder}
          className="bg-background w-full resize-y rounded-md border px-2 py-1.5 text-sm"
        />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const t = noteTarget(editor)
              if (t) setNote(editor, t, text)
              setOpen(false)
              editor.view.focus()
            }}
          >
            {S.save}
          </Button>
          {current ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                const t = noteTarget(editor)
                if (t) setNote(editor, t, "")
                setOpen(false)
                editor.view.focus()
              }}
            >
              {S.remove}
            </Button>
          ) : null}
          <span className="text-muted-foreground ms-auto text-[10px] tabular-nums">
            {text.length}/{NOTE_MAX}
          </span>
        </div>
      </PopoverContent>
    </Popover>
  )
}
