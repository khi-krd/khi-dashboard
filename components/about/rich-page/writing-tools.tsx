"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import {
  ChevronDownIcon,
  ChevronUpIcon,
  FaceSmileIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { Btn, useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import {
  clearFind,
  getFindState,
  replaceAllMatches,
  replaceCurrent,
  setFind,
  stepFind,
} from "@/components/about/rich-page/text-extensions"
import { ctxOf } from "@/components/about/rich-page/text-toolbar"
import { fieldInput, keepFocus, Toggle } from "@/components/about/rich-page/text-ui"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { countText, insertText } from "@/lib/rich-page-text-commands"
import { formatUiDigits as formatCkbDigits } from "@/components/about/rich-page/ui-lang"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const T = NS.richPage.text.tools

// ============================================================
// Find and replace bar
// ============================================================

export function FindReplaceBar({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  useEditorTick(editor)
  // Start from the selected word, like every editor.
  const [query, setQuery] = useState(() => {
    const { from, to, empty } = editor.state.selection
    const picked = !empty && to - from < 80 ? editor.state.doc.textBetween(from, to, " ") : ""
    return picked.trim() ? picked : ""
  })
  const [replacement, setReplacement] = useState("")
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
    return () => {
      if (!editor.isDestroyed) clearFind(editor)
    }
  }, [editor])

  // Re-run the search when the query or an option changes (and on language switch).
  useEffect(() => {
    if (!editor.isDestroyed) setFind(editor, query, { matchCase, wholeWord })
  }, [editor, query, matchCase, wholeWord])

  const state = getFindState(editor)
  const total = state.matches.length

  return (
    <div role="search" aria-label={T.find} className="bg-background flex flex-wrap items-center gap-2 border-b px-3 py-1.5" dir={UI_DIR}>
      <input
        ref={inputRef}
        aria-label={T.findLabel}
        placeholder={T.findLabel}
        value={query}
        className={cn(fieldInput, "w-44")}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            stepFind(editor, e.shiftKey ? -1 : 1)
          } else if (e.key === "Escape") onClose()
        }}
      />
      <span className="text-muted-foreground min-w-14 text-xs tabular-nums" aria-live="polite">
        {query ? (total ? T.matches(state.active + 1, total) : T.noMatches) : ""}
      </span>
      <Btn label={T.previous} disabled={!total} onClick={() => stepFind(editor, -1)}>
        <ChevronUpIcon className="size-4" />
      </Btn>
      <Btn label={T.next} disabled={!total} onClick={() => stepFind(editor, 1)}>
        <ChevronDownIcon className="size-4" />
      </Btn>
      <input
        aria-label={T.replaceLabel}
        placeholder={T.replaceLabel}
        value={replacement}
        className={cn(fieldInput, "w-40")}
        onChange={(e) => setReplacement(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            replaceCurrent(editor, replacement)
          } else if (e.key === "Escape") onClose()
        }}
      />
      <button type="button" disabled={!total} onClick={() => replaceCurrent(editor, replacement)} className="hover:bg-accent rounded-md border px-2 py-1 text-xs disabled:opacity-40">
        {T.replace}
      </button>
      <button
        type="button"
        disabled={!total}
        onClick={() => {
          const n = replaceAllMatches(editor, replacement)
          if (n) toast(T.replacedAll(formatCkbDigits(n)))
        }}
        className="hover:bg-accent rounded-md border px-2 py-1 text-xs disabled:opacity-40"
      >
        {T.replaceAll}
      </button>
      <Toggle checked={matchCase} onChange={setMatchCase}>
        {T.matchCase}
      </Toggle>
      <Toggle checked={wholeWord} onChange={setWholeWord}>
        {T.wholeWord}
      </Toggle>
      <button type="button" aria-label={T.closeFind} title={T.closeFind} onClick={onClose} className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1">
        <XMarkIcon className="size-4" />
      </button>
    </div>
  )
}

// ============================================================
// Special characters and emoji
// ============================================================

const CHARS: Record<string, string[]> = {
  punctuation: ["«", "»", "‹", "›", "“", "”", "‘", "’", "„", "…", "–", "—", "•", "·", "§", "¶", "†", "‡", "※", "‰", "°", "′", "″", "©", "®", "™", "‎", "‏", "‌", "‍", "؟", "؛", "،", "٪", "٫", "٬", "ـ"],
  arrows: ["←", "→", "↑", "↓", "↔", "↕", "⇐", "⇒", "⇑", "⇓", "⇔", "↩", "↪", "➜", "➤", "▲", "▼", "◀", "▶", "✓", "✔", "✗", "✘", "★", "☆", "♥", "♦", "♣", "♠"],
  math: ["±", "×", "÷", "≈", "≠", "≤", "≥", "∞", "√", "∑", "∏", "∫", "∂", "∆", "π", "µ", "‰", "¼", "½", "¾", "⅓", "⅔", "²", "³", "¹", "⁰", "₀", "₁", "₂"],
  currency: ["$", "€", "£", "¥", "₹", "₺", "₽", "₩", "₪", "₫", "₴", "¢", "﷼", "د.ع", "ع.د"],
  kurdish: ["ێ", "ۆ", "ڕ", "ڵ", "ڤ", "ڕ", "ە", "ۊ", "ئ", "گ", "چ", "ژ", "پ", "ک", "ی", "ێ", "ê", "î", "û", "ç", "ş", "Ê", "Î", "Û", "Ç", "Ş", "ḧ", "x̌"],
  emoji: [
    "😀", "😃", "😄", "😁", "😊", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤩", "🤔", "😮", "😢", "😭", "😡", "🙏", "👍", "👎", "👏", "🙌", "🤝", "💪", "✌️", "👋",
    "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "💯", "✨", "🔥", "⭐", "🌟", "🎉", "🎊", "🎁", "🏆", "🥇", "📌", "📍", "📎", "📚", "📖", "📝", "✏️", "🎵", "🎶", "🎤", "🎬", "📷",
    "🏠", "🏛️", "🌍", "🌄", "🌙", "☀️", "🌸", "🌳", "🕊️", "🔔", "💡", "🔑", "⏰", "📞", "✉️", "🔗", "✅", "❌", "⚠️", "ℹ️", "❓", "❗", "➕", "➖",
  ],
}

export function SpecialCharsMenu({ editor }: { editor: Editor }) {
  const [tab, setTab] = useState<keyof typeof CHARS>("punctuation")
  const tabs = useMemo(() => Object.keys(CHARS), [])
  return (
    <Popover>
      <PopoverTrigger aria-label={T.special} title={T.special} onMouseDown={keepFocus} className="hover:bg-accent data-popup-open:bg-accent flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors">
        <FaceSmileIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-2 p-2.5" dir={UI_DIR}>
        <div role="tablist" aria-label={T.special} className="flex flex-wrap gap-1">
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onMouseDown={keepFocus}
              onClick={() => setTab(id)}
              className={cn("rounded-md px-2 py-0.5 text-[11px]", tab === id ? "bg-accent font-medium" : "text-foreground/65 hover:text-foreground")}
            >
              {T.specialTabs[id]}
            </button>
          ))}
        </div>
        <div role="group" aria-label={T.specialTabs[tab]} className="grid max-h-56 grid-cols-8 gap-0.5 overflow-auto">
          {CHARS[tab].map((c, i) => (
            <button
              key={`${c}-${i}`}
              type="button"
              onMouseDown={keepFocus}
              onClick={() => {
                insertText(ctxOf(editor), c)
                editor.view.focus()
              }}
              className="hover:bg-accent flex h-8 items-center justify-center rounded text-base"
            >
              {c}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ============================================================
// Word count, characters, reading time
// ============================================================

export function WritingStatus({ editor, lang }: { editor: Editor; lang: "ckb" | "ku" }) {
  useEditorTick(editor)
  const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, " ", " ")
  const c = useMemo(() => countText(text, lang === "ckb" ? "ckb" : "ku"), [text, lang])
  return (
    <p className="bg-background text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-0.5 border-t px-4 py-1 text-[11px]" aria-live="off" dir={UI_DIR}>
      <span>{T.words(formatCkbDigits(c.words))}</span>
      <span>{T.characters(formatCkbDigits(c.characters))}</span>
      <span>{T.readTime(formatCkbDigits(c.minutes))}</span>
      <span className="ms-auto flex items-center gap-1">
        <MagnifyingGlassIcon className="size-3" />
        {T.plainPaste}
      </span>
    </p>
  )
}
