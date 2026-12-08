"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Editor } from "@tiptap/react"
import { NodeSelection } from "@tiptap/pm/state"
import type { Node as PMNode } from "@tiptap/pm/model"
import { toast } from "sonner"

import { NS } from "@/components/about/about-strings"
import { copiedStyle, copyStyle } from "@/components/about/rich-page/style-clipboard"
import { noteOf, setNote } from "@/components/about/rich-page/block-note"
import { confirmDelete } from "@/components/about/rich-page/delete"
import { floatableAt, floatBlock, unfloat } from "@/components/about/rich-page/float"
import { freeItemBox, currentDevice, setFreeItemBox } from "@/components/about/rich-page/free-items"
import { normalizeFreeItemAttrs } from "@/lib/rich-page/schema"
import { cn } from "@/lib/utils"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.context

/** Where a right-click landed: the nearest block that sits directly in a section, column, tab, cell … */
type Target = {
  pos: number
  node: PMNode
  parentPos: number
  parent: PMNode
  index: number
  /** The section around the block. */
  section: { pos: number; node: PMNode } | null
}

function sectionOf(editor: Editor, at: number): { pos: number; node: PMNode } | null {
  const $p = editor.state.doc.resolve(Math.min(at, editor.state.doc.content.size))
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === "pageSection") return { pos: $p.before(d), node: $p.node(d) }
  return null
}

const CONTAINERS = new Set([
  "pageSection",
  "column",
  "tabBody",
  "readMoreBody",
  "flipFront",
  "flipBack",
  "bentoCell",
  "faqA",
  "calloutBody",
  "textBox",
  "freeItem",
  "tableCell",
  "tableHeader",
])

function targetAt(editor: Editor, x: number, y: number): Target | null {
  const hit = editor.view.posAtCoords({ left: x, top: y })
  if (!hit) return null
  const $pos = editor.state.doc.resolve(hit.pos)
  // A free item is itself the thing to act on.
  for (let d = $pos.depth; d > 0; d--) {
    if ($pos.node(d).type.name === "freeItem") {
      const parent = $pos.node(d - 1)
      return { pos: $pos.before(d), node: $pos.node(d), parentPos: d - 1 === 0 ? 0 : $pos.before(d - 1), parent, index: $pos.index(d - 1), section: sectionOf(editor, hit.pos) }
    }
  }
  for (let d = $pos.depth; d > 0; d--) {
    const parent = $pos.node(d - 1)
    if (CONTAINERS.has(parent.type.name) && !CONTAINERS.has($pos.node(d).type.name)) {
      return { pos: $pos.before(d), node: $pos.node(d), parentPos: d - 1 === 0 ? 0 : $pos.before(d - 1), parent, index: $pos.index(d - 1), section: sectionOf(editor, hit.pos) }
    }
  }
  return null
}

/** Style that can move between two items of the same kind (never their content). */
const STYLE_SKIP: Record<string, string[]> = {
  pageSection: ["anchor", "note", "freeAr", "freeArT", "freeArM"],
  pageImage: ["src", "alt", "caption", "decorative", "naturalWidth", "naturalHeight", "x", "y"],
  freeItem: ["d", "t", "m", "name"],
}


type Item = { id: string; label: string; run: () => void; danger?: boolean; group: number }

/**
 * Right-click menu of the page designer (spec §16.10): the everyday actions on
 * the block under the pointer — copy, cut, paste, duplicate, delete, move, copy and
 * paste style, notes — plus layer / lock for free items and row / column actions
 * inside a table. Opens with the keyboard too (Shift+F10 / the Menu key).
 */
export function EditorContextMenu({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  const [menu, setMenu] = useState<{ x: number; y: number; target: Target | null } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setMenu(null), [])

  useEffect(() => {
    if (disabled) return
    const dom = editor.view.dom
    const onContext = (e: MouseEvent) => {
      if (e.shiftKey) return // Shift + right-click keeps the browser's own menu (spell check …)
      e.preventDefault()
      const target = targetAt(editor, e.clientX, e.clientY)
      if (target) {
        // Select what the menu is about, so copy / cut / delete act on it.
        const sel = editor.state.selection
        if (sel.empty || sel.from > target.pos + target.node.nodeSize || sel.to < target.pos) {
          const tr = editor.state.tr
          try {
            tr.setSelection(NodeSelection.create(tr.doc, target.pos))
            editor.view.dispatch(tr)
          } catch {
            // Not selectable (text block): the caret stays where it is.
          }
        }
      }
      setMenu({ x: e.clientX, y: e.clientY, target })
    }
    const onKey = (e: KeyboardEvent) => {
      if (!(e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) return
      e.preventDefault()
      const { from } = editor.state.selection
      const c = editor.view.coordsAtPos(from)
      const rect = editor.view.dom.getBoundingClientRect()
      const x = Math.min(Math.max(c.left, rect.left), rect.right)
      const y = c.bottom
      setMenu({ x, y, target: targetAt(editor, x, y - 2) })
    }
    dom.addEventListener("contextmenu", onContext)
    dom.addEventListener("keydown", onKey)
    return () => {
      dom.removeEventListener("contextmenu", onContext)
      dom.removeEventListener("keydown", onKey)
    }
  }, [editor, disabled])

  useEffect(() => {
    if (!menu) return
    const onDown = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close()
        editor.view.focus()
      }
    }
    window.addEventListener("pointerdown", onDown, true)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("scroll", close, true)
    window.addEventListener("resize", close)
    ref.current?.querySelector<HTMLElement>("button")?.focus()
    return () => {
      window.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("scroll", close, true)
      window.removeEventListener("resize", close)
    }
  }, [menu, close, editor])

  if (!menu) return null
  const { target } = menu
  const view = editor.view
  const done = (fn: () => void) => () => {
    close()
    fn()
    view.focus()
  }

  const items: Item[] = []
  const hasText = !editor.state.selection.empty && !(editor.state.selection instanceof NodeSelection)
  const execCopy = (cmd: "copy" | "cut") => () => {
    view.focus()
    document.execCommand(cmd)
  }
  items.push({ id: "cut", label: S.cut, group: 0, run: done(execCopy("cut")) })
  items.push({ id: "copy", label: S.copy, group: 0, run: done(execCopy("copy")) })
  items.push({
    id: "paste",
    label: S.paste,
    group: 0,
    run: done(() => {
      void navigator.clipboard
        .readText()
        .then((t) => t && editor.chain().focus().insertContent(t.replace(/\r/g, "")).run())
        .catch(() => {})
    }),
  })

  if (target) {
    const { node, pos, parent, index, parentPos } = target
    const type = node.type.name
    items.push({
      id: "dup",
      label: S.duplicate,
      group: 1,
      run: done(() => view.dispatch(view.state.tr.insert(pos + node.nodeSize, node.copy(node.content)))),
    })
    if (index > 0) {
      items.push({
        id: "up",
        label: S.moveUp,
        group: 1,
        run: done(() => {
          const prev = parent.child(index - 1)
          const tr = view.state.tr.delete(pos, pos + node.nodeSize).insert(pos - prev.nodeSize, node)
          view.dispatch(tr.scrollIntoView())
        }),
      })
    }
    if (index < parent.childCount - 1) {
      items.push({
        id: "down",
        label: S.moveDown,
        group: 1,
        run: done(() => {
          const next = parent.child(index + 1)
          const tr = view.state.tr.delete(pos, pos + node.nodeSize).insert(pos + next.nodeSize, node)
          view.dispatch(tr.scrollIntoView())
        }),
      })
    }

    // Word's "fixed position": lift a block out of the text flow so it can sit anywhere, or put it back.
    if (type === "freeItem") {
      items.push({ id: "unfloat", label: NS.richPage.float.unfloat, group: 2, run: done(() => void unfloat(view, pos)) })
    } else {
      // Any block can float — also one in a column, a tab or a table (then the block around it does).
      const at = floatableAt(view.state.doc, pos)
      if (at != null) items.push({ id: "float", label: NS.richPage.float.float, group: 2, run: done(() => void floatBlock(view, at)) })
    }

    // Free items: layers and lock.
    if (type === "freeItem") {
      const dev = currentDevice(view.nodeDOM(pos) as HTMLElement)
      const zs: number[] = []
      parent.forEach((c) => {
        if (c.type.name === "freeItem") zs.push(freeItemBox(normalizeFree(c), dev).z)
      })
      const box = freeItemBox(normalizeFree(node), dev)
      items.push({
        id: "front",
        label: S.front,
        group: 2,
        run: done(() => setFreeItemBox(view, pos, node, dev, { ...box, z: Math.min(99, Math.max(...zs) + 1) })),
      })
      items.push({
        id: "back",
        label: S.back,
        group: 2,
        run: done(() => setFreeItemBox(view, pos, node, dev, { ...box, z: Math.max(0, Math.min(...zs) - 1) })),
      })
      const locked = node.attrs.lock === true
      items.push({
        id: "lock",
        label: locked ? S.unlock : S.lock,
        group: 2,
        run: done(() => view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, lock: !locked }))),
      })
    }

    // Style: copy from one item, paste onto another of the same kind.
    items.push({
      id: "copystyle",
      label: S.copyStyle,
      group: 3,
      run: done(() => {
        const skip = STYLE_SKIP[type] ?? []
        copyStyle({
          type,
          attrs: Object.fromEntries(Object.entries(node.attrs).filter(([k]) => !skip.includes(k))),
        })
        toast(S.styleCopied)
      }),
    })
    const copiedBlock = copiedStyle()
    if (copiedBlock && copiedBlock.type === type) {
      const saved = copiedBlock
      items.push({
        id: "pastestyle",
        label: S.pasteStyle,
        group: 3,
        run: done(() => view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...saved.attrs }))),
      })
    }

    // The section around it: its look can be copied to another section.
    if (target.section && type !== "freeItem") {
      const section = target.section
      items.push({
        id: "copysection",
        label: S.copySection,
        group: 3,
        run: done(() => {
          const skip = STYLE_SKIP.pageSection
          copyStyle({
            type: "pageSection",
            attrs: Object.fromEntries(Object.entries(section.node.attrs).filter(([k]) => !skip.includes(k))),
          })
          toast(S.styleCopied)
        }),
      })
      const copiedSection = copiedStyle()
      if (copiedSection && copiedSection.type === "pageSection") {
        const saved = copiedSection
        items.push({
          id: "pastesection",
          label: S.pasteSection,
          group: 3,
          run: done(() =>
            view.dispatch(view.state.tr.setNodeMarkup(section.pos, undefined, { ...section.node.attrs, ...saved.attrs })),
          ),
        })
      }
    }

    items.push({
      id: "note",
      label: S.note,
      group: 3,
      run: done(() => {
        const kind = type === "pageSection" ? "section" : "block"
        const t = { pos, node, kind: kind as "section" | "block" }
        const text = window.prompt(S.notePrompt, noteOf(t))
        if (text !== null) setNote(editor, t, text)
      }),
    })

    // Inside a table.
    if (editor.isActive("table") || editor.isActive("pageTable")) {
      const cmds: Array<[string, string, () => boolean]> = [
        ["rowBefore", S.rowBefore, () => editor.chain().focus().addRowBefore().run()],
        ["rowAfter", S.rowAfter, () => editor.chain().focus().addRowAfter().run()],
        ["colBefore", S.colBefore, () => editor.chain().focus().addColumnBefore().run()],
        ["colAfter", S.colAfter, () => editor.chain().focus().addColumnAfter().run()],
        ["delRow", S.delRow, () => editor.chain().focus().deleteRow().run()],
        ["delCol", S.delCol, () => editor.chain().focus().deleteColumn().run()],
      ]
      for (const [id, label, run] of cmds) items.push({ id, label, group: 4, run: done(() => void run()), danger: id.startsWith("del") })
    }

    items.push({
      id: "delete",
      label: S.delete,
      group: 5,
      danger: true,
      run: done(() => {
        confirmDelete(view, S.deleteConfirm, () => view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)))
      }),
    })
    void parentPos
    void hasText
  }

  const onMenuKey = (e: React.KeyboardEvent) => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = buttons.indexOf(document.activeElement as HTMLElement)
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const next = (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
      buttons[next]?.focus()
    }
  }

  // Keep the menu on screen.
  const width = 224
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8))
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 40 - items.length * 30))

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={S.menu}
      dir={UI_DIR}
      onKeyDown={onMenuKey}
      className="bg-popover text-popover-foreground fixed z-[90] w-56 overflow-hidden rounded-lg border p-1 text-xs shadow-xl"
      style={{ left, top }}
    >
      {items.map((it, i) => (
        <div key={it.id}>
          {i > 0 && items[i - 1].group !== it.group ? <div role="separator" className="bg-border my-1 h-px" /> : null}
          <button
            type="button"
            role="menuitem"
            onClick={it.run}
            className={cn(
              "hover:bg-accent focus-visible:bg-accent flex w-full items-center rounded-md px-2 py-1.5 text-start outline-none",
              it.danger && "text-destructive",
            )}
          >
            {it.label}
          </button>
        </div>
      ))}
    </div>
  )
}

function normalizeFree(node: PMNode) {
  return normalizeFreeItemAttrs(node.attrs)
}
