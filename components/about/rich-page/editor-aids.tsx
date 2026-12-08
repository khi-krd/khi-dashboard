"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection, TextSelection } from "@tiptap/pm/state"
import {
  ChevronLeftIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { useEditorTick } from "@/components/about/rich-page/floating-toolbars"
import { type Device, measureOffscreen, previewMarkup, type RichLang } from "@/components/about/rich-page/frame"
import { snippetsOf } from "@/components/about/rich-page/snippet-store"
import { pageBackground, resolveColor } from "@/components/about/rich-page/text-ui"
import { type Issue, type IssueKind, runChecks, SEVERITY, summarize } from "@/lib/rich-page-checker"
import { formatUiDigits as formatCkbDigits } from "@/components/about/rich-page/ui-lang"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"
import { usePanelDismiss } from "@/components/about/rich-page/panel-dismiss"

/** Selects whatever sits at `pos` (text, an atom, or the start of a container) and scrolls to it. */
export function selectAt(editor: Editor, pos: number) {
  const { doc } = editor.state
  const safe = Math.max(0, Math.min(pos, doc.content.size))
  const node = doc.nodeAt(safe)
  let tr = editor.state.tr
  if (node?.isText) {
    tr = tr.setSelection(TextSelection.create(doc, safe, safe + node.nodeSize))
  } else if (node && (node.isAtom || node.type.name === "pageImage") && NodeSelection.isSelectable(node)) {
    tr = tr.setSelection(NodeSelection.create(doc, safe))
  } else {
    tr = tr.setSelection(TextSelection.near(doc.resolve(Math.min(safe + 1, doc.content.size))))
  }
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}

// ============================================================
// Breadcrumb: Section > Columns > Table > Cell
// ============================================================

const C = NS.richPage.crumbs
/** Wrapper nodes shown in the path (lists' items and bare text blocks are noise). */
const SKIP = new Set(["doc", "listItem", "definitionTerm", "definitionDesc", "cardTitle", "cardText", "tableRow"])

export function Breadcrumb({ editor }: { editor: Editor }) {
  useEditorTick(editor)
  const { $from } = editor.state.selection
  const crumbs: { depth: number; label: string }[] = []
  for (let d = 1; d <= $from.depth; d++) {
    const node = $from.node(d)
    const name = node.type.name
    if (SKIP.has(name)) continue
    let label = C.names[name] ?? name
    if (name === "heading") label = `${C.names.heading} ${formatCkbDigits(Number(node.attrs.level))}`
    if (name === "pageSection") label = `${C.names.pageSection} ${formatCkbDigits($from.index(0) + 1)}`
    crumbs.push({ depth: d, label })
  }
  return (
    <nav aria-label={C.label} className="bg-background text-muted-foreground flex min-h-7 flex-wrap items-center gap-1 border-b px-3 py-1 text-[11px]" dir={UI_DIR}>
      <button type="button" className="hover:text-foreground" onClick={() => editor.view.focus()}>
        {C.page}
      </button>
      {crumbs.map((c, i) => (
        <span key={c.depth} className="flex items-center gap-1">
          <ChevronLeftIcon className="size-3" aria-hidden />
          <button
            type="button"
            title={C.select}
            aria-current={i === crumbs.length - 1 ? "location" : undefined}
            className={cn("hover:text-foreground rounded px-1", i === crumbs.length - 1 && "text-foreground font-medium")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => selectAt(editor, $from.before(c.depth))}
          >
            {c.label}
          </button>
        </span>
      ))}
    </nav>
  )
}

// ============================================================
// Checker
// ============================================================

const K = NS.richPage.checker

export function issueMessage(i: Issue): string {
  const p = i.params
  const num = (v: unknown) => formatCkbDigits(Number(v))
  switch (i.kind) {
    case "manyH1":
      return K.issues.manyH1(num(p.count))
    case "skippedLevel":
      return K.issues.skippedLevel(`H${p.from}`, `H${p.to}`)
    case "lowContrast":
      return K.issues.lowContrast(String(p.ratio))
    case "badAnchor":
      return K.issues.badAnchor(String(p.name))
    case "bigImage":
      return K.issues.bigImage(num(p.px))
    case "emptyLines":
      return K.issues.emptyLines(num(p.count))
    case "floatCovers":
      return K.issues.floatCovers(String(p.devices))
    default:
      return (K.issues[i.kind as IssueKind] as string) ?? i.kind
  }
}

/**
 * Floating items (measured from the DOM, on the device being edited): two that overlap, and one that
 * sticks out past the end of its section or past the page's side edge.
 */
function overlapIssues(editor: Editor): Issue[] {
  const out: Issue[] = []
  const root = editor.view.dom
  const frame = root.closest(".rc-viewport")?.getBoundingClientRect()
  for (const sec of root.querySelectorAll<HTMLElement>(".rc-sec")) {
    const secRect = sec.getBoundingClientRect()
    for (const el of sec.querySelectorAll<HTMLElement>(".rc-free-item")) {
      const cs = getComputedStyle(el)
      // A phone item without its own layout is stacked in the flow: nothing floats, nothing can stick out.
      if (cs.display === "none" || cs.position !== "absolute") continue
      const r = el.getBoundingClientRect()
      const below = r.bottom > secRect.bottom + 4
      const aside = !!frame && (r.left < frame.left - 2 || r.right > frame.right + 2)
      if (!below && !aside) continue
      try {
        out.push({ kind: "floatOutside", severity: "warning", pos: editor.view.posAtDOM(el, 0), params: {} })
      } catch {
        // Not mapped to a position (being re-rendered) — skip it.
      }
    }
    const items = [...sec.querySelectorAll<HTMLElement>(".rc-free-item")].filter(
      (el) => el.textContent?.trim() && getComputedStyle(el).display !== "none" && getComputedStyle(el).position === "absolute",
    )
    const rects = items.map((el) => el.getBoundingClientRect())
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = rects[i]
        const b = rects[j]
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (w > 8 && h > 8) {
          try {
            out.push({ kind: "overlap", severity: "warning", pos: editor.view.posAtDOM(items[j], 0), params: {} })
          } catch {
            // Not mapped to a position (being re-rendered) — skip this pair.
          }
        }
      }
    }
  }
  return out
}

/** The widths a floating item is checked at: a common desktop, the tablet and the phone frame. */
const COVER_CHECK: readonly [Device, number][] = [
  ["desktop", 1280],
  ["tablet", 768],
  ["mobile", 390],
]

/**
 * Floating items in TEXT sections that land on their section's own text or cards, on any device. An
 * item is placed in % of its section, so when the lines wrap differently (a tablet, a phone layout,
 * a later text edit) it can end up over a paragraph or a card row on one device only — while the
 * admin designs on another. Measured on hidden copies of the page at each width.
 */
function coverIssues(editor: Editor): Issue[] {
  const items: number[] = []
  let inText = false
  editor.state.doc.descendants((node, pos, parent) => {
    if (node.type.name !== "freeItem") return true
    items.push(pos)
    if (parent?.type.name === "pageSection" && parent.attrs.kind !== "free") inText = true
    return false
  })
  if (!inText || typeof document === "undefined") return []
  const lang: RichLang = editor.view.dom.getAttribute("lang") === "ku" ? "ku" : "ckb"
  // Embedded players and media would load on every check: their boxes keep the size without them.
  const markup = previewMarkup(editor.getHTML(), lang, snippetsOf(lang))
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, "")
    .replace(/<(video|audio|source)\b([^>]*?)\ssrc=/gi, "<$1$2 data-src=")
  const covered = new Map<number, Device[]>()
  for (const [device, width] of COVER_CHECK) {
    for (const i of measureOffscreen(markup, lang, width, coveringItems)) covered.set(i, [...(covered.get(i) ?? []), device])
  }
  const D = NS.richPage.designer
  const label: Record<Device, string> = { desktop: D.desktop, tablet: D.tablet, mobile: D.mobile }
  return [...covered]
    .filter(([i]) => items[i] !== undefined)
    .map(([i, devices]) => ({
      kind: "floatCovers" as const,
      severity: SEVERITY.floatCovers,
      pos: items[i],
      params: { devices: devices.map((d) => label[d]).join(" / ") },
    }))
}

/** Indexes (in page order) of the floating items that sit on the text or cards of their own text section. */
function coveringItems(doc: HTMLElement): number[] {
  const all = [...doc.querySelectorAll<HTMLElement>(".rc-free-item")]
  const out: number[] = []
  for (const body of doc.querySelectorAll<HTMLElement>('.rc-sec:not([data-kind="free"]) > .rc-sec-body')) {
    const placed = [...body.querySelectorAll<HTMLElement>(":scope > .rc-free-item")].filter((el) => {
      const cs = getComputedStyle(el)
      // Hidden here, or stacked in the flow (a phone without its own layout): nothing to cover.
      return cs.display !== "none" && cs.position === "absolute"
    })
    if (!placed.length) continue
    const targets = flowTargets(body)
    for (const el of placed) {
      const r = el.getBoundingClientRect()
      const hit = targets.some(
        (t) => Math.min(r.right, t.right) - Math.max(r.left, t.left) > 8 && Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top) > 6,
      )
      if (hit) out.push(all.indexOf(el))
    }
  }
  return out
}

/** What a floating item must not sit on: every card, and every line of text, of the section's flow. */
function flowTargets(body: HTMLElement): DOMRect[] {
  const rects: DOMRect[] = []
  for (const block of body.children) {
    if (!(block instanceof HTMLElement) || block.classList.contains("rc-free-item")) continue
    for (const card of block.querySelectorAll<HTMLElement>(".rc-card")) rects.push(card.getBoundingClientRect())
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim() || n.parentElement?.closest(".rc-card")) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const line of range.getClientRects()) if (line.width > 2 && line.height > 2) rects.push(line)
    }
  }
  return rects
}

/** Every finding of one editor's page (the same ones the panel and its badge show). */
export function collectIssues(editor: Editor): Issue[] {
  const found = runChecks(editor.state.doc, { pageBackground: pageBackground(), resolveColor })
  return [...found, ...overlapIssues(editor), ...coverIssues(editor)].sort((a, b) => a.pos - b.pos)
}

/** The issues of one editor, recomputed shortly after edits (the badge always shows). */
export function useChecker(editor: Editor | null): { issues: Issue[]; rescan: () => void } {
  const [issues, setIssues] = useState<Issue[]>([])
  const timer = useRef<number | null>(null)

  const scan = useMemo(
    () => () => {
      if (!editor || editor.isDestroyed) return
      setIssues(collectIssues(editor))
    },
    [editor],
  )

  useEffect(() => {
    if (!editor) return
    const later = () => {
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(scan, 700)
    }
    later()
    editor.on("update", later)
    return () => {
      editor.off("update", later)
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [editor, scan])

  return { issues, rescan: scan }
}

export const SEV_ICON = {
  error: <XCircleIcon className="size-4 shrink-0 text-red-600" />,
  warning: <ExclamationTriangleIcon className="size-4 shrink-0 text-amber-600" />,
  info: <InformationCircleIcon className="size-4 shrink-0 text-sky-600" />,
}

export function CheckerButtonLabel({ issues }: { issues: readonly Issue[] }) {
  const s = summarize(issues)
  const n = s.error + s.warning + s.info
  if (!n) return null
  return (
    <span
      className={cn(
        "ms-1 rounded-full px-1.5 text-[10px] font-semibold text-white",
        s.error ? "bg-red-600" : s.warning ? "bg-amber-600" : "bg-sky-600",
      )}
    >
      {formatCkbDigits(n)}
    </span>
  )
}

export function CheckerPanel({
  editor,
  issues,
  rescan,
  onClose,
}: {
  editor: Editor
  issues: readonly Issue[]
  rescan: () => void
  onClose: () => void
}) {
  const panelRef = usePanelDismiss<HTMLElement>(onClose)
  return (
    <aside ref={panelRef} className="bg-background fixed inset-y-0 end-0 z-[55] flex w-full max-w-sm flex-col border-s shadow-xl" dir={UI_DIR} aria-label={K.title}>
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="text-sm font-semibold">{K.title}</h2>
        <button type="button" onClick={rescan} className="text-primary ms-2 text-xs underline">
          {K.rescan}
        </button>
        <button type="button" onClick={onClose} aria-label={K.close} title={K.close} className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1">
          <XMarkIcon className="size-5" />
        </button>
      </header>
      <p className="text-muted-foreground border-b px-4 py-2 text-[11px] leading-snug">{K.hint}</p>
      <ul className="min-h-0 flex-1 overflow-auto p-2">
        {issues.length === 0 ? (
          <li className="px-3 py-8 text-center text-sm text-emerald-700 dark:text-emerald-400">{K.allGood}</li>
        ) : (
          issues.map((i, idx) => (
            <li key={`${i.kind}-${i.pos}-${idx}`}>
              <button
                type="button"
                onClick={() => selectAt(editor, i.pos)}
                title={K.go}
                className="hover:bg-accent flex w-full items-start gap-2 rounded-md px-2 py-2 text-start text-xs"
              >
                {SEV_ICON[i.severity]}
                <span className="flex-1 leading-snug">{issueMessage(i)}</span>
                <span className="text-muted-foreground text-[10px]">{K.severity[i.severity]}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </aside>
  )
}

// ============================================================
// Shortcuts panel (press "?")
// ============================================================

const SH = NS.richPage.shortcuts

export function ShortcutsPanel({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={SH.title} dir={UI_DIR} onClick={onClose}>
      <div className="bg-background max-h-[85vh] w-full max-w-3xl overflow-auto rounded-xl border p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="mb-3 flex items-center">
          <h2 className="text-base font-semibold">{SH.title}</h2>
          <span className="text-muted-foreground ms-3 text-xs">{SH.mod}</span>
          <button type="button" onClick={onClose} aria-label={SH.close} className="hover:bg-muted ms-auto rounded-md p-1">
            <XMarkIcon className="size-5" />
          </button>
        </header>
        <div className="grid gap-5 md:grid-cols-2">
          {Object.entries(SH.rows).map(([group, rows]) => (
            <section key={group}>
              <h3 className="text-muted-foreground mb-1 text-[11px] font-semibold">{SH.groups[group as keyof typeof SH.groups]}</h3>
              <dl className="space-y-1">
                {rows.map(([keys, what]) => (
                  <div key={keys + what} className="flex items-center justify-between gap-3 text-xs">
                    <dd className="text-foreground/80">{what}</dd>
                    <dt>
                      <kbd className="bg-muted rounded border px-1.5 py-0.5 text-[10px] whitespace-nowrap" dir="ltr">
                        {keys}
                      </kbd>
                    </dt>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

// ============================================================
// Outline panel: sections and headings, click to jump
// ============================================================

const O = NS.richPage.view

export function OutlinePanel({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  useEditorTick(editor)
  const panelRef = usePanelDismiss<HTMLElement>(onClose)
  const rows: { pos: number; level: number; label: string; kind: "section" | "heading" }[] = []
  let sectionNo = 0
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "pageSection") {
      sectionNo++
      const free = node.attrs.kind === "free"
      rows.push({ pos, level: 0, kind: "section", label: `${O.section(formatCkbDigits(sectionNo))}${free ? ` · ${O.free}` : ""}` })
    } else if (node.type.name === "heading") {
      rows.push({ pos, level: Number(node.attrs.level), kind: "heading", label: node.textContent.trim() || "…" })
    }
    return node.type.name === "pageSection" || node.type.name === "columns" || node.type.name === "column"
  })
  return (
    <aside ref={panelRef} className="bg-background fixed inset-y-0 end-0 z-[55] flex w-full max-w-xs flex-col border-s shadow-xl" dir={UI_DIR} aria-label={O.outlineTitle}>
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="text-sm font-semibold">{O.outlineTitle}</h2>
        <button type="button" onClick={onClose} aria-label={NS.richPage.checker.close} className="text-muted-foreground hover:bg-muted ms-auto rounded-md p-1">
          <XMarkIcon className="size-5" />
        </button>
      </header>
      <p className="text-muted-foreground border-b px-4 py-2 text-[11px]">{O.outlineHint}</p>
      <ul className="min-h-0 flex-1 overflow-auto p-2">
        {rows.length === 0 ? (
          <li className="text-muted-foreground px-3 py-8 text-center text-sm">{O.outlineEmpty}</li>
        ) : (
          rows.map((r) => (
            <li key={`${r.kind}-${r.pos}`}>
              <button
                type="button"
                onClick={() => selectAt(editor, r.pos)}
                style={{ paddingInlineStart: `${0.5 + Math.max(0, r.level - 1) * 0.75}rem` }}
                className={cn("hover:bg-accent w-full truncate rounded-md py-1 pe-2 text-start text-xs", r.kind === "section" ? "text-muted-foreground mt-1.5 font-semibold" : r.level <= 2 && "font-medium")}
              >
                {r.kind === "heading" ? <span className="text-muted-foreground me-1.5 text-[10px]">H{r.level}</span> : null}
                {r.label}
              </button>
            </li>
          ))
        )}
      </ul>
    </aside>
  )
}
