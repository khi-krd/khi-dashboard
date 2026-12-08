"use client"

import { useState } from "react"
import type { Editor } from "@tiptap/react"
import { PlusIcon, TrashIcon, VariableIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { Btn } from "@/components/about/rich-page/floating-toolbars"
import { Field, fieldInput } from "@/components/about/rich-page/text-ui"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { MAX_SNIPPETS, SNIPPET_ID, SNIPPET_MAX, type Snippet } from "@/lib/rich-page/formats"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const T = NS.richPage.snippets

/** "Reusable text" button of the main toolbar: insert one of the page's snippets at the caret. */
export function SnippetButton({ editor, snippets }: { editor: Editor; snippets: readonly Snippet[] }) {
  const [open, setOpen] = useState(false)
  const lang = editor.view.dom.getAttribute("lang") === "ku" ? "ku" : "ckb"
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title={T.insert}
            aria-label={T.insert}
            onMouseDown={(e) => e.preventDefault()}
            className="hover:bg-accent hover:text-accent-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs transition-colors"
          />
        }
      >
        <VariableIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent dir={UI_DIR} align="end" className="w-72 p-2">
        {snippets.length === 0 ? (
          <p className="text-muted-foreground px-1 py-3 text-center text-xs leading-snug">{T.none}</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label={T.insert}>
            {snippets.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="hover:bg-accent w-full rounded-md px-2 py-1.5 text-start text-xs"
                  onClick={() => {
                    editor.chain().focus().insertSnippet(s.id).run()
                    setOpen(false)
                  }}
                >
                  <span className="block font-mono text-[10px] opacity-60" dir="ltr">
                    {s.id}
                  </span>
                  <span className="block truncate font-medium">{s[lang] || T.empty}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** The page settings tab where snippets are created, changed and removed. */
export function SnippetsEditor({
  snippets,
  onChange,
}: {
  snippets: readonly Snippet[]
  onChange: (next: Snippet[]) => void
}) {
  const [id, setId] = useState("")
  const clean = id.trim().toLowerCase()
  const valid = SNIPPET_ID.test(clean) && !snippets.some((s) => s.id === clean)
  const patch = (target: string, p: Partial<Snippet>) =>
    onChange(snippets.map((s) => (s.id === target ? { ...s, ...p } : s)))
  return (
    <>
      <p className="text-muted-foreground text-[11px] leading-snug">{T.hint}</p>
      <ul className="space-y-2">
        {snippets.map((s) => (
          <li key={s.id} className="space-y-1 rounded-lg border p-2">
            <div className="flex items-center gap-2">
              <code className="bg-muted rounded px-1.5 py-0.5 text-[11px]" dir="ltr">
                {s.id}
              </code>
              <button
                type="button"
                aria-label={`${T.remove} ${s.id}`}
                title={T.remove}
                className="text-muted-foreground hover:text-destructive ms-auto"
                onClick={() => window.confirm(T.removeConfirm(s.id)) && onChange(snippets.filter((x) => x.id !== s.id))}
              >
                <TrashIcon className="size-4" />
              </button>
            </div>
            {(["ckb", "ku"] as const).map((l) => (
              <label key={l} className="flex items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground w-14 shrink-0">{l === "ckb" ? NS.lang.ckb : NS.lang.kmr}</span>
                <input
                  className={cn(fieldInput, "h-8 flex-1")}
                  dir={l === "ckb" ? "rtl" : "ltr"}
                  maxLength={SNIPPET_MAX}
                  value={s[l]}
                  onChange={(e) => patch(s.id, { [l]: e.target.value })}
                />
              </label>
            ))}
          </li>
        ))}
      </ul>
      {snippets.length < MAX_SNIPPETS ? (
        <Field label={T.newId}>
          <div className="flex gap-1.5">
            <input
              className={cn(fieldInput, "h-8 flex-1", id && !valid && "border-destructive")}
              dir="ltr"
              placeholder="company-name"
              value={id}
              maxLength={24}
              onChange={(e) => setId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && valid) {
                  onChange([...snippets, { id: clean, ckb: "", ku: "" }])
                  setId("")
                }
              }}
            />
            <button
              type="button"
              disabled={!valid}
              className="bg-primary text-primary-foreground flex h-8 items-center gap-1 rounded-md px-2 text-xs disabled:opacity-40"
              onClick={() => {
                onChange([...snippets, { id: clean, ckb: "", ku: "" }])
                setId("")
              }}
            >
              <PlusIcon className="size-4" />
              {T.add}
            </button>
          </div>
          <p className="text-muted-foreground mt-1 text-[10px]">{T.idRule}</p>
        </Field>
      ) : null}
    </>
  )
}
