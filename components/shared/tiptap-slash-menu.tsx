"use client"

import { Extension, type Editor, type Range } from "@tiptap/core"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { toast } from "sonner"

import { TIPTAP_NS } from "@/components/shared/tiptap-strings"
import { fileNameFromUrl } from "@/lib/tiptap-media"
import { toastApiError } from "@/lib/toast"
import { uploadMedia } from "@/services/mediaService"

type SlashItem = {
  title: string
  hint: string
  keywords: string
  run: (args: { editor: Editor; range: Range }) => void
}

type SlashState = {
  active: boolean
  /** The "/query" token Escape dismissed; closed only while it persists. */
  dismissedFor: string | null
}
const CLOSED: SlashState = { active: false, dismissedFor: null }

const pluginKey = new PluginKey<SlashState>("tiptapSlashMenu")

/** ي/ی + ك/ک fold so Sorani and Latin-script queries both match. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim()
}

function pickFiles(accept: string, multiple = false): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    input.multiple = multiple
    input.onchange = () =>
      resolve(input.files?.length ? Array.from(input.files) : null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/**
 * Upload flow shared by every media item: drop the "/query" text, pick file(s),
 * upload to the entity's R2 folder, insert the block at the caret.
 */
function uploadItem(
  entity: string | undefined,
  accept: string,
  multiple: boolean,
  toNode: (urls: string[]) => Record<string, unknown>,
) {
  return async ({ editor, range }: { editor: Editor; range: Range }) => {
    editor.chain().focus().deleteRange(range).run()
    const files = await pickFiles(accept, multiple)
    if (!files?.length) return
    const pending = toast.loading("بار دەکرێت…")
    try {
      const urls: string[] = []
      for (const file of files) {
        const result = await uploadMedia(file, entity ?? "document")
        urls.push(result.fileUrl)
      }
      editor.chain().focus().insertContent(toNode(urls)).run()
    } catch (err) {
      toastApiError(err, TIPTAP_NS.error.uploadFailed)
    } finally {
      toast.dismiss(pending)
    }
  }
}

function buildItems(entity?: string): SlashItem[] {
  const cut = ({ editor, range }: { editor: Editor; range: Range }) =>
    editor.chain().focus().deleteRange(range)
  const T = TIPTAP_NS.toolbar
  return [
    {
      title: T.paragraph,
      hint: "text",
      keywords: "p text paragraph دەق پەراگراف",
      run: (a) => void cut(a).setParagraph().run(),
    },
    {
      title: T.h1,
      hint: "h1",
      keywords: "h1 heading title سەرناون سەرنووسە",
      run: (a) => void cut(a).toggleHeading({ level: 1 }).run(),
    },
    {
      title: T.h2,
      hint: "h2",
      keywords: "h2 heading title سەرناون سەرنووسە",
      run: (a) => void cut(a).toggleHeading({ level: 2 }).run(),
    },
    {
      title: T.h3,
      hint: "h3",
      keywords: "h3 heading title سەرناون سەرنووسە",
      run: (a) => void cut(a).toggleHeading({ level: 3 }).run(),
    },
    {
      title: T.bulletList,
      hint: "•••",
      keywords: "ul bullet list لیست لیستەی خاڵدار",
      run: (a) => void cut(a).toggleBulletList().run(),
    },
    {
      title: T.orderedList,
      hint: "1.",
      keywords: "ol ordered list لیستی ژمارەیی ژمارە",
      run: (a) => void cut(a).toggleOrderedList().run(),
    },
    {
      title: T.blockquote,
      hint: "❝",
      keywords: "quote blockquote ووتە",
      run: (a) => void cut(a).toggleBlockquote().run(),
    },
    {
      title: T.code,
      hint: "</>",
      keywords: "code block pre کۆد بلۆک",
      run: (a) => void cut(a).toggleCodeBlock().run(),
    },
    {
      title: T.table,
      hint: "▦",
      keywords: "table grid خشتە",
      run: (a) =>
        void cut(a).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      title: T.image,
      hint: "▨",
      keywords: "image photo picture وێنە img",
      run: uploadItem(entity, "image/*", false, ([src]) => ({
        type: "imageFigure",
        attrs: { src, alt: "", caption: "", align: "center", width: 100 },
      })),
    },
    {
      title: T.gallery,
      hint: "▦▦",
      keywords: "gallery album گالەری وێنە images",
      run: uploadItem(entity, "image/*", true, (urls) => ({
        type: "gallery",
        attrs: { images: urls.map((src) => ({ src, alt: "" })) },
      })),
    },
    {
      title: T.video,
      hint: "▶",
      keywords: "video media ڤیدیۆ",
      run: uploadItem(entity, "video/*", false, ([src]) => ({
        type: "video",
        attrs: { src, title: "" },
      })),
    },
    {
      title: T.audio,
      hint: "♪",
      keywords: "audio sound دەنگ music",
      run: uploadItem(entity, "audio/*", false, ([src]) => ({
        type: "audio",
        attrs: { src, title: "" },
      })),
    },
    {
      title: T.file,
      hint: "⎙",
      keywords: "file document pdf attachment فایل",
      run: uploadItem(entity, "*/*", false, ([href]) => ({
        type: "fileLink",
        attrs: { href, name: fileNameFromUrl(href) },
      })),
    },
    {
      title: T.columns2,
      hint: "‖",
      keywords: "columns two ستوون دوو",
      run: (a) => void cut(a).insertColumns(2).run(),
    },
    {
      title: T.columns3,
      hint: "|||",
      keywords: "columns three ستوون سێ",
      run: (a) => void cut(a).insertColumns(3).run(),
    },
    {
      title: T.horizontalRule,
      hint: "―",
      keywords: "divider hr rule هێڵ دابەشکەر",
      run: (a) => void cut(a).setHorizontalRule().run(),
    },
  ]
}

/**
 * Notion-style `/` block menu — typing `/` at the start of a block opens a
 * filterable list; ↑/↓ moves, Enter/Tab inserts, Esc dismisses (until the
 * token changes). Media items pick a file, upload to the entity's R2 folder
 * and drop the finished block in. Implemented as a plain ProseMirror plugin
 * so it needs no extra packages.
 */
export const TiptapSlashMenu = Extension.create<{ entity?: string }>({
  name: "tiptapSlashMenu",

  addOptions() {
    return { entity: undefined }
  },

  addProseMirrorPlugins() {
    const editor = this.editor
    const allItems = buildItems(this.options.entity)

    let container: HTMLDivElement | null = null
    let items: SlashItem[] = []
    let selected = 0
    let currentRange: Range = { from: 0, to: 0 }

    const hideMenu = () => {
      container?.remove()
      container = null
    }

    const renderList = () => {
      if (!container) return
      container.textContent = ""
      if (items.length === 0) {
        const empty = document.createElement("div")
        empty.className = "px-3 py-2 text-xs text-muted-foreground"
        empty.textContent = "هیچ بلۆکێک نەدۆزرایەوە"
        container.appendChild(empty)
        return
      }
      items.forEach((item, i) => {
        const btn = document.createElement("button")
        btn.type = "button"
        btn.className =
          "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-right text-sm transition-colors " +
          (i === selected
            ? "bg-primary/10 text-foreground"
            : "text-foreground/80 hover:bg-muted")
        const badge = document.createElement("span")
        badge.className =
          "inline-flex h-6 w-7 shrink-0 items-center justify-center rounded border border-border bg-muted text-[10px] font-medium text-muted-foreground"
        badge.dir = "ltr"
        badge.textContent = item.hint
        const label = document.createElement("span")
        label.textContent = item.title
        btn.append(badge, label)
        btn.onmouseenter = () => {
          selected = i
          renderList()
        }
        btn.onmousedown = (e) => {
          // mousedown (not click) so the editor keeps focus through insertion
          e.preventDefault()
          item.run({ editor, range: currentRange })
          hideMenu()
        }
        container!.appendChild(btn)
      })
    }

    const showMenu = (view: Editor["view"]) => {
      if (!container) {
        container = document.createElement("div")
        container.dir = "rtl"
        container.className =
          "fixed z-[90] max-h-72 w-60 overflow-y-auto rounded-lg border border-border bg-popover p-1.5 shadow-xl"
        document.body.appendChild(container)
      }
      const coords = view.coordsAtPos(currentRange.from)
      const left = Math.min(
        Math.max(8, coords.left),
        window.innerWidth - 248,
      )
      container.style.left = `${left}px`
      container.style.top = `${Math.min(coords.bottom + 6, window.innerHeight - 320)}px`
      renderList()
    }

    /** The "/query" token under the caret, or null when the menu shouldn't fire. */
    const tokenAtCaret = (view: Editor["view"]) => {
      const { $from, empty } = view.state.selection
      if (!empty || !$from.parent.isTextblock) return null
      if ($from.parent.type.name === "codeBlock") return null
      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        undefined,
        "�",
      )
      return /^\/\S*$/.exec(textBefore)?.[0] ?? null
    }

    return [
      new Plugin<SlashState>({
        key: pluginKey,
        state: {
          init: () => CLOSED,
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(pluginKey) as
              | { dismissFor?: string }
              | undefined
            if (meta?.dismissFor) {
              return { active: false, dismissedFor: meta.dismissFor }
            }
            if (!editor.isEditable) return CLOSED
            const { $from, empty } = state.selection
            if (!empty || !$from.parent.isTextblock) return CLOSED
            const textBefore = $from.parent.textBetween(
              0,
              $from.parentOffset,
              undefined,
              "�",
            )
            const token = /^\/\S*$/.exec(textBefore)?.[0] ?? null
            if (!token || $from.parent.type.name === "codeBlock") {
              return CLOSED
            }
            if (prev.dismissedFor === token) {
              return { active: false, dismissedFor: token }
            }
            return { active: true, dismissedFor: null }
          },
        },
        view(view) {
          let lastToken = ""
          return {
            update: () => {
              const st = pluginKey.getState(view.state) ?? CLOSED
              if (!st.active) {
                hideMenu()
                lastToken = ""
                return
              }
              const token = tokenAtCaret(view) ?? ""
              const { $from } = view.state.selection
              const query = token.slice(1)
              currentRange = {
                from: $from.pos - token.length,
                to: $from.pos,
              }
              items = (() => {
                const q = norm(query)
                if (!q) return allItems
                return allItems.filter((i) =>
                  norm(i.keywords + " " + i.title).includes(q),
                )
              })()
              if (token !== lastToken) {
                selected = 0
                lastToken = token
              }
              if (selected >= items.length) selected = items.length - 1
              if (selected < 0) selected = 0
              showMenu(view)
            },
            destroy: hideMenu,
          }
        },
        props: {
          handleKeyDown(view, event) {
            const st = pluginKey.getState(view.state) ?? CLOSED
            if (!st.active) return false
            if (event.key === "Escape") {
              view.dispatch(
                view.state.tr.setMeta(pluginKey, {
                  dismissFor: tokenAtCaret(view),
                }),
              )
              hideMenu()
              return true
            }
            if (event.key === "ArrowDown") {
              selected = Math.min(selected + 1, items.length - 1)
              renderList()
              return true
            }
            if (event.key === "ArrowUp") {
              selected = Math.max(selected - 1, 0)
              renderList()
              return true
            }
            if (event.key === "Enter" || event.key === "Tab") {
              items[selected]?.run({ editor, range: currentRange })
              hideMenu()
              return true
            }
            return false
          },
        },
      }),
    ]
  },
})
