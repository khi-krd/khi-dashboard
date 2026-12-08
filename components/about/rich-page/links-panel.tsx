"use client"

import { useMemo, useState } from "react"
import type { Editor } from "@tiptap/core"
import { TextSelection } from "@tiptap/pm/state"
import { LinkIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { isSafeHref } from "@/lib/rich-page/schema"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.links

type Issue = { from: number; to: number; label: string; reason: string }

export function LinksPanel({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const issues = useMemo<Issue[]>(() => {
    if (!open) return []
    const anchors = new Set<string>()
    editor.state.doc.descendants((n) => {
      if (n.type.name === "pageSection" && typeof n.attrs.anchor === "string" && n.attrs.anchor) {
        anchors.add(n.attrs.anchor)
      }
      return true
    })
    const out: Issue[] = []
    const linkType = editor.state.schema.marks.link
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText) return true
      const mark = node.marks.find((m) => m.type === linkType)
      if (!mark) return true
      const href = (mark.attrs.href as string | undefined) ?? ""
      const text = node.text ?? ""
      if (!href || !isSafeHref(href)) {
        out.push({ from: pos, to: pos + node.nodeSize, label: text, reason: S.emptyHref })
      } else if (href.startsWith("#") && !anchors.has(href.slice(1))) {
        out.push({ from: pos, to: pos + node.nodeSize, label: text, reason: `${S.badAnchor}: ${href}` })
      } else if (!/^(https?:|mailto:|tel:|\/|#)/i.test(href)) {
        out.push({ from: pos, to: pos + node.nodeSize, label: text, reason: `${S.badPath}: ${href}` })
      }
      return true
    })
    return out
  }, [open, editor])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={S.check}
            title={S.check}
          />
        }
      >
        <LinkIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent dir={UI_DIR} align="end" className="w-72 p-2">
        {issues.length === 0 ? (
          <p className="text-muted-foreground px-1 py-2 text-center text-xs">{S.ok}</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {issues.map((i, idx) => (
              <li key={`${i.from}-${idx}`}>
                <button
                  type="button"
                  className="hover:bg-accent w-full rounded-md px-2 py-1.5 text-start text-xs"
                  onClick={() => {
                    editor
                      .chain()
                      .focus()
                      .command(({ tr }) => {
                        tr.setSelection(TextSelection.create(tr.doc, i.from, i.to))
                        return true
                      })
                      .scrollIntoView()
                      .run()
                    setOpen(false)
                  }}
                >
                  <span className="block truncate font-medium">{i.label}</span>
                  <span className="text-destructive block truncate">{i.reason}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
