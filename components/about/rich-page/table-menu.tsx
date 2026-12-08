"use client"

import { useRef, useState } from "react"
import type { Editor } from "@tiptap/core"
import { TableCellsIcon } from "@heroicons/react/24/outline"

import { NS } from "@/components/about/about-strings"
import { TableSizePicker } from "@/components/shared/tiptap-toolbar-rich"
import { downloadText, stamp } from "@/components/about/rich-page/page-io"
import { Button } from "@/components/ui/button"
import { tableToCsv } from "@/lib/rich-page-export"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  TABLE_HOVERS,
  TABLE_MOBILES,
  TABLE_STYLES,
  TABLE_VALIGNS,
  TABLE_WIDTHS,
  type TableHover,
  type TableMobile,
  type TableStyle,
  type TableVAlign,
} from "@/lib/rich-page/schema"
import { UI_DIR } from "@/components/about/rich-page/ui-lang"

const S = NS.richPage.tables

const STYLE_LABELS: Record<TableStyle, string> = {
  grid: S.styleGrid,
  striped: S.styleStriped,
  borderless: S.styleBorderless,
  minimal: S.styleMinimal,
  rounded: S.styleRounded,
  dark: S.styleDarkHeader,
  brand: S.styleBrandHeader,
  comparison: S.styleCompare,
}
const MOBILE_LABELS: Record<TableMobile, string> = {
  scroll: S.mobileScroll,
  stack: S.mobileStack,
}
const HOVER_LABELS: Record<TableHover, string> = {
  none: S.hoverNone,
  row: S.hoverRow,
}
const VALIGN_LABELS: Record<TableVAlign, string> = {
  top: S.valignTop,
  middle: S.valignMiddle,
  bottom: S.valignBottom,
}

/** Minimal CSV parser — quotes, commas, newlines. */
function csvToHtml(text: string): string {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const push = () => {
    row.push(cell)
    cell = ""
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ",") push()
    else if (ch === "\n") {
      push()
      rows.push(row)
      row = []
    } else if (ch !== "\r") cell += ch
  }
  push()
  rows.push(row)
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  const body = rows
    .filter((r) => r.some((c) => c.trim() !== ""))
    .map(
      (r, i) =>
        `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${esc(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`,
    )
    .join("")
  return `<table><tbody>${body}</tbody></table>`
}

/** The table around the cursor as a CSV download (text only; merged cells repeat nothing). */
function exportCsv(editor: Editor) {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const table = $from.node(d)
    if (table.type.name !== "table") continue
    const rows: string[][] = []
    table.forEach((row) => {
      const cells: string[] = []
      row.forEach((cell) => cells.push(cell.textContent.trim()))
      rows.push(cells)
    })
    // A BOM so Excel reads Kurdish (UTF-8) correctly.
    downloadText(`table-${stamp()}.csv`, `\uFEFF${tableToCsv(rows)}`, "text/csv")
    return
  }
}

/** Index of the column the selection sits in (best effort for merged cells). */
function selectedColumnIndex(editor: Editor): number {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d >= 0; d--) {
    if ($from.node(d).type.name === "tableRow") {
      const rowStart = $from.before(d)
      const cellStart = $from.before(d + 1)
      let idx = 0
      let pos = rowStart + 1
      const row = $from.node(d)
      for (let i = 0; i < row.childCount; i++) {
        if (pos === cellStart) {
          idx = i
          break
        }
        pos += row.child(i).nodeSize
      }
      return idx
    }
  }
  return 0
}

export function RichTableMenu({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const inTable = editor.isActive("table")
  const attrs = editor.getAttributes("table")
  const cellAttrs = {
    ...editor.getAttributes("tableCell"),
    ...editor.getAttributes("tableHeader"),
  }
  const run = (fn: (chain: ReturnType<Editor["chain"]>) => unknown) => () =>
    fn(editor.chain().focus())
  const setTable = (name: string, value: unknown) =>
    editor.chain().focus().updateAttributes("table", { [name]: value }).run()
  const insert = (rows: number, cols: number) => {
    editor.chain().focus().insertPageTable({ rows, cols, withHeaderRow: true }).run()
    setOpen(false)
  }
  const importCsv = (file: File) => {
    file.text().then((text) => {
      const html = csvToHtml(text)
      if (html !== "<table><tbody></tbody></table>") {
        editor.chain().focus().insertContent(html).run()
      }
    })
    setOpen(false)
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) importCsv(f)
          e.target.value = ""
        }}
      />
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              title={S.insert}
              aria-label={S.insert}
              aria-pressed={inTable || undefined}
              className="h-7 w-7 shrink-0 rounded-md p-0"
            />
          }
        >
          <TableCellsIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent dir={UI_DIR} align="start" className="w-60 max-h-[80vh] overflow-y-auto">
          <TableSizePicker onPick={insert} />
          <DropdownMenuItem onClick={() => fileRef.current?.click()}>
            {S.csvImport}
          </DropdownMenuItem>
          {inTable ? (
            <>
              <DropdownMenuItem onClick={() => exportCsv(editor)}>{NS.richPage.pageIo.csv}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={run((c) => c.addRowBefore().run())}>{S.rowAbove}</DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.addRowAfter().run())}>{S.rowBelow}</DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.deleteRow().run())}>{S.deleteRow}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={run((c) => c.addColumnBefore().run())}>{S.colBefore}</DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.addColumnAfter().run())}>{S.colAfter}</DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.deleteColumn().run())}>{S.deleteCol}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!editor.can().mergeCells()} onClick={run((c) => c.mergeCells().run())}>
                {S.merge}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!editor.can().splitCell()} onClick={run((c) => c.splitCell().run())}>
                {S.split}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.toggleHeaderRow().run())}>{S.headerRow}</DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.toggleHeaderColumn().run())}>{S.headerCol}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">{S.design}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={(attrs.tableStyle as TableStyle) ?? "grid"}
                  onValueChange={(v) => setTable("tableStyle", v)}
                >
                  {TABLE_STYLES.map((s) => (
                    <DropdownMenuRadioItem key={s} value={s}>
                      {STYLE_LABELS[s]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">{S.align}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={(attrs.align as string) ?? "left"}
                  onValueChange={(v) => setTable("align", v)}
                >
                  <DropdownMenuRadioItem value="left">{S.alignStart}</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="center">{S.alignCenter}</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="right">{S.alignEnd}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">{S.widthAuto}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={String(attrs.width ?? 100)}
                  onValueChange={(v) => setTable("width", Number(v))}
                >
                  {TABLE_WIDTHS.map((w) => (
                    <DropdownMenuRadioItem key={w} value={String(w)}>
                      {w === 100 ? S.widthFull : `${w}%`}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">{S.mobile}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={(attrs.mobile as TableMobile) ?? "scroll"}
                  onValueChange={(v) => setTable("mobile", v)}
                >
                  {TABLE_MOBILES.map((m) => (
                    <DropdownMenuRadioItem key={m} value={m}>
                      {MOBILE_LABELS[m]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">{S.hover}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={(attrs.hover as TableHover) ?? "none"}
                  onValueChange={(v) => setTable("hover", v)}
                >
                  {TABLE_HOVERS.map((h) => (
                    <DropdownMenuRadioItem key={h} value={h}>
                      {HOVER_LABELS[h]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuItem onClick={run((c) => c.toggleTableSticky().run())}>
                {S.sticky} {attrs.sticky ? "✓" : ""}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={run((c) => c.sortTableRows(selectedColumnIndex(editor), "asc").run())}>
                {S.sortAsc}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={run((c) => c.sortTableRows(selectedColumnIndex(editor), "desc").run())}>
                {S.sortDesc}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">{S.valign}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={(cellAttrs.vAlign as TableVAlign) ?? ""}
                  onValueChange={(v) =>
                    editor.chain().focus().setCellVAlign((v || null) as TableVAlign | null).run()
                  }
                >
                  <DropdownMenuRadioItem value="">{S.clear}</DropdownMenuRadioItem>
                  {TABLE_VALIGNS.map((v) => (
                    <DropdownMenuRadioItem key={v} value={v}>
                      {VALIGN_LABELS[v]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuItem
                onClick={run((c) =>
                  c.command(({ tr, state }) => {
                    // Toggle data-num on the selected cell(s).
                    const sel = state.selection as unknown as {
                      $anchorCell?: { pos: number; node: unknown }
                      $headCell?: { pos: number; node: unknown }
                    }
                    const apply = (pos: number, node: { attrs: Record<string, unknown> }) => {
                      tr.setNodeMarkup(pos, undefined, {
                        ...node.attrs,
                        num: node.attrs.num ? null : true,
                      })
                    }
                    if (sel.$anchorCell && sel.$headCell) {
                      state.doc.nodesBetween(sel.$anchorCell.pos, sel.$headCell.pos, (n, p) => {
                        if (n.type.name === "tableCell" || n.type.name === "tableHeader")
                          apply(p, n as never)
                        return true
                      })
                    } else {
                      const { $from } = state.selection
                      for (let d = $from.depth; d >= 0; d--) {
                        const n = $from.node(d)
                        if (n.type.name === "tableCell" || n.type.name === "tableHeader") {
                          apply($from.before(d), n as never)
                          break
                        }
                      }
                    }
                    return true
                  }).run()
                )}
              >
                {S.num}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={run((c) => c.deleteTable().run())}>
                {S.deleteTable}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
