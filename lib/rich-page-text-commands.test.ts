import { getSchema } from "@tiptap/core"
import { generateHTML, generateJSON } from "@tiptap/html/server"
import { EditorState, TextSelection } from "@tiptap/pm/state"
import { describe, expect, it } from "vitest"

import {
  blockFormatId,
  blockSettingsAt,
  canNestDeeper,
  clearFormatting,
  contrastRatio,
  copyFormat,
  countText,
  countH1,
  currentBlockFormat,
  findMatches,
  insertDefinitionList,
  insertDivider,
  listAttrsAt,
  listDepth,
  patchBlockSettings,
  patchInlineStyle,
  patchListAttrs,
  pasteFormat,
  replaceMatches,
  setAbbr,
  setAlign,
  setBlockFormat,
  setCheckMark,
  setCustomStyle,
  setHeadingLook,
  setHighlight,
  setListStart,
  setTextColor,
  setTextDir,
  setTooltip,
  setUnderline,
  stepIndent,
  toggleSimpleMark,
  type Ctx,
} from "@/lib/rich-page-text-commands"
import { createRichPageExtensions } from "@/lib/rich-page/schema"
import { wrapRichPageSections } from "@/lib/rich-page/text"

const extensions = createRichPageExtensions()
const schema = getSchema(extensions)

/** A context over `html` with the cursor / selection on `select` (first match). */
function ctxFor(html: string, select?: string, collapsed = false): Ctx & { html(): string } {
  const doc = schema.nodeFromJSON(generateJSON(wrapRichPageSections(html), extensions))
  let state = EditorState.create({ doc })
  if (select) {
    let found: number | null = null
    doc.descendants((node, pos) => {
      if (found === null && node.isText && node.text!.includes(select)) {
        found = pos + node.text!.indexOf(select)
      }
      return found === null
    })
    if (found === null) throw new Error(`"${select}" not found`)
    const from = found
    const to = collapsed ? from : from + select.length
    state = state.apply(state.tr.setSelection(TextSelection.create(doc, from, to)))
  }
  const ctx: Ctx & { html(): string } = {
    state,
    dispatch(tr) {
      ctx.state = ctx.state.apply(tr)
    },
    html: () => generateHTML(ctx.state.doc.toJSON(), extensions).replace(/^<section[^>]*>|<\/section>$/g, ""),
  }
  return ctx
}

const body = (ctx: ReturnType<typeof ctxFor>) => ctx.html().replace(/<\/?section[^>]*>/g, "")

describe("block formats (§4.1)", () => {
  it.each([
    [{ kind: "paragraph", variant: "lead" }, 'class="rc-lead"'],
    [{ kind: "paragraph", variant: "small" }, 'class="rc-small"'],
    [{ kind: "paragraph", variant: "caption" }, 'class="rc-caption"'],
    [{ kind: "heading", level: 4 }, "<h4"],
    [{ kind: "heading", level: 6 }, "<h6"],
    [{ kind: "heading", level: 1 }, "<h1"],
  ] as const)("sets %j", (fmt, expected) => {
    const ctx = ctxFor("<p>Hello world</p>", "Hello")
    expect(setBlockFormat(ctx, fmt)).toBe(true)
    expect(body(ctx)).toContain(expected)
    expect(body(ctx)).toContain("Hello world")
  })

  it("reports the current format back", () => {
    const ctx = ctxFor('<h3>Title</h3><p class="rc-lead">Intro</p>', "Title")
    expect(blockFormatId(currentBlockFormat(ctx.state)!)).toBe("h3")
    const ctx2 = ctxFor('<p class="rc-lead">Intro</p>', "Intro")
    expect(blockFormatId(currentBlockFormat(ctx2.state)!)).toBe("lead")
  })

  it("keeps alignment and paragraph settings when the format changes", () => {
    const ctx = ctxFor('<p style="text-align: center" data-indent="2">Centered</p>', "Centered")
    setBlockFormat(ctx, { kind: "heading", level: 2 })
    const html = body(ctx)
    expect(html).toContain("<h2")
    expect(html).toContain("text-align: center")
    expect(html).toContain('data-indent="2"')
  })

  it("keeps the heading level and changes only the look (\"style as H2\")", () => {
    const ctx = ctxFor("<h3>Structure</h3>", "Structure")
    expect(setHeadingLook(ctx, 2)).toBe(true)
    expect(body(ctx)).toContain("<h3")
    expect(body(ctx)).toContain('data-look="2"')
    // Same as its own level = no override.
    setHeadingLook(ctx, 3)
    expect(body(ctx)).not.toContain("data-look")
  })

  it("wraps and re-styles quotes, pull quotes and callouts", () => {
    const ctx = ctxFor("<p>Quoted</p>", "Quoted")
    setBlockFormat(ctx, { kind: "quote", variant: "mark" })
    expect(body(ctx)).toContain('<blockquote data-variant="mark">')
    setBlockFormat(ctx, { kind: "quote", variant: "pull" })
    expect(body(ctx)).toContain('data-variant="pull"')
    expect(body(ctx).match(/<blockquote/g)).toHaveLength(1)
    // Back to a plain paragraph removes the quote.
    setBlockFormat(ctx, { kind: "paragraph", variant: null })
    expect(body(ctx)).not.toContain("blockquote")

    const c2 = ctxFor("<p>Note this</p>", "Note")
    setBlockFormat(c2, { kind: "callout", tone: "warning" })
    expect(body(c2)).toContain('data-tone="warning"')
    setBlockFormat(c2, { kind: "callout", tone: "success" })
    expect(body(c2)).toContain('data-tone="success"')
    expect(body(c2).match(/rc-callout"/g)).toHaveLength(1)
  })

  it("makes code blocks (code / plain) and strips marks they can't hold", () => {
    const ctx = ctxFor("<p><strong>bold</strong> text</p>", "bold")
    expect(setBlockFormat(ctx, { kind: "code", variant: "plain" })).toBe(true)
    expect(body(ctx)).toContain("<pre")
    expect(body(ctx)).toContain('data-variant="plain"')
    expect(body(ctx)).not.toContain("<strong>")
  })

  it("counts H1s for the SEO warning", () => {
    const ctx = ctxFor("<h1>One</h1><h1>Two</h1><h2>Three</h2>")
    expect(countH1(ctx.state.doc)).toBe(2)
  })
})

describe("paragraph settings (§4.3)", () => {
  it("stores alignment, indent, line height, spacing, box, drop cap, columns", () => {
    const ctx = ctxFor("<p>Paragraph text</p>", "Paragraph")
    setAlign(ctx, "justify")
    stepIndent(ctx, 1)
    patchBlockSettings(ctx, { lh: "relaxed", sb: 1, sa: 2, box: "box", boxBg: "#ffeeaa", boxRound: true })
    patchBlockSettings(ctx, { dropCap: 3, dropColor: "primary", cols: 2, colRule: true, wrap: true, noHyphens: true })
    const html = body(ctx)
    expect(html).toContain("text-align: justify")
    expect(html).toContain('data-indent="1"')
    expect(html).toContain('data-lh="relaxed"')
    expect(html).toContain('data-drop="3"')
    expect(html).toContain('data-cols="2"')
    expect(html).toContain('data-box="box"')
    expect(blockSettingsAt(ctx.state).dropCap).toBe(3)
  })

  it("clamps out-of-range values and drops settings that need a box", () => {
    const ctx = ctxFor("<p>Clamp</p>", "Clamp")
    patchBlockSettings(ctx, { indent: 99, sb: 50, boxBg: "#fff" })
    const s = blockSettingsAt(ctx.state)
    expect(s.indent).toBe(8)
    expect(s.sb).toBe(4)
    expect(s.boxBg).toBeNull() // no box chosen
  })

  it("returns to plain HTML when every setting is reset", () => {
    const ctx = ctxFor("<p>Reset</p>", "Reset")
    patchBlockSettings(ctx, { lh: "loose" })
    patchBlockSettings(ctx, { lh: null })
    expect(body(ctx)).not.toContain("data-lh")
  })
})

describe("inline formats (§4.2)", () => {
  it("applies size, weight, letter spacing, case, shadow, font", () => {
    const ctx = ctxFor("<p>Style me please</p>", "me")
    patchInlineStyle(ctx, { fs: 1.5, fw: 800, ls: 0.1, case: "upper", shadow: "soft", font: "vazirmatn" })
    const html = body(ctx)
    expect(html).toContain('data-fs="1.5"')
    expect(html).toContain('data-fw="800"')
    expect(html).toContain('data-case="upper"')
    expect(html).toContain('data-shadow="soft"')
    expect(html).toContain('data-font="vazirmatn"')
    expect(html).toContain("--fs: 1.5rem")
  })

  it("keeps the other inline values when one changes, and removes the mark when all are cleared", () => {
    const ctx = ctxFor("<p>Keep it</p>", "Keep")
    patchInlineStyle(ctx, { fs: 1.25, fw: 700 })
    patchInlineStyle(ctx, { fs: 2 })
    expect(body(ctx)).toContain('data-fw="700"')
    expect(body(ctx)).toContain('data-fs="2"')
    patchInlineStyle(ctx, { fs: null, fw: null })
    expect(body(ctx)).not.toContain("<span")
  })

  it("clamps a custom size into the safe range", () => {
    const ctx = ctxFor("<p>Big</p>", "Big")
    patchInlineStyle(ctx, { fs: 40 })
    expect(body(ctx)).toContain('data-fs="6"')
  })

  it("sets text colour, highlight and gradient", () => {
    const ctx = ctxFor("<p>Colours here</p>", "Colours")
    setTextColor(ctx, "#b91c1c")
    setHighlight(ctx, "#fde68a")
    patchInlineStyle(ctx, { grad: ["#19563a", "#b45309"] })
    const html = body(ctx)
    expect(html).toContain("#b91c1c")
    expect(html).toContain('<mark data-color="#fde68a"')
    expect(html).toContain('data-grad="#19563a #b45309"')
    setHighlight(ctx, false)
    expect(body(ctx)).not.toContain("<mark")
  })

  it("styles the underline (dotted / wavy, colour, thickness) and removes it", () => {
    const ctx = ctxFor("<p>Underlined</p>", "Underlined")
    setUnderline(ctx, { style: "wavy", color: "#b91c1c", thickness: 3 })
    const html = body(ctx)
    expect(html).toContain('data-u="wavy"')
    expect(html).toContain('data-ut="3"')
    setUnderline(ctx, null)
    expect(body(ctx)).not.toContain("<u")
  })

  it("toggles bold / sup / sub / kbd, with sup and sub excluding each other", () => {
    const ctx = ctxFor("<p>H2O and x2</p>", "2O")
    toggleSimpleMark(ctx, "subscript")
    expect(body(ctx)).toContain("<sub>")
    toggleSimpleMark(ctx, "superscript")
    expect(body(ctx)).toContain("<sup>")
    expect(body(ctx)).not.toContain("<sub>")
    toggleSimpleMark(ctx, "kbd")
    expect(body(ctx)).toContain("<kbd>")
    toggleSimpleMark(ctx, "kbd")
    expect(body(ctx)).not.toContain("<kbd>")
  })

  it("adds tooltips, abbreviations, direction and custom styles", () => {
    const ctx = ctxFor("<p>UNESCO word</p>", "UNESCO")
    setAbbr(ctx, "United Nations Educational, Scientific and Cultural Organization")
    expect(body(ctx)).toContain('<abbr title="United Nations')
    setTooltip(ctx, "A short note")
    expect(body(ctx)).toContain('data-tip="A short note"')
    setTextDir(ctx, "ltr")
    expect(body(ctx)).toContain('<bdi dir="ltr">')
    setCustomStyle(ctx, "note")
    expect(body(ctx)).toContain('data-cs="note"')
    setCustomStyle(ctx, null)
    expect(body(ctx)).not.toContain("data-cs")
  })

  it("applies to the stored marks when only a cursor is placed", () => {
    const ctx = ctxFor("<p>Cursor</p>", "Cursor", true)
    toggleSimpleMark(ctx, "bold")
    expect(ctx.state.storedMarks?.some((m) => m.type.name === "bold")).toBe(true)
  })

  it("clears formatting, optionally keeping links", () => {
    const html =
      '<p><strong><em>Both</em></strong> and <a href="https://example.com">a link</a> <span data-fs="1.5" style="--fs: 1.5rem;">big</span></p>'
    const ctx = ctxFor(html)
    ctx.state = ctx.state.apply(
      ctx.state.tr.setSelection(TextSelection.create(ctx.state.doc, 2, ctx.state.doc.content.size - 2)),
    )
    clearFormatting(ctx, true)
    const out = body(ctx)
    expect(out).not.toContain("<strong>")
    expect(out).not.toContain("<em>")
    expect(out).not.toContain("data-fs")
    expect(out).toContain("<a ")
    clearFormatting(ctx, false)
    expect(body(ctx)).not.toContain("<a ")
    expect(body(ctx)).toContain("Both and a link big")
  })

  it("copies and pastes formats (format painter)", () => {
    const ctx = ctxFor("<p><strong>Fancy</strong> plain</p>")
    ctx.state = ctx.state.apply(ctx.state.tr.setSelection(TextSelection.create(ctx.state.doc, 2, 4)))
    const marks = copyFormat(ctx.state)
    expect(marks.map((m) => m.type.name)).toContain("bold")
    ctx.state = ctx.state.apply(ctx.state.tr.setSelection(TextSelection.create(ctx.state.doc, 9, 14)))
    pasteFormat(ctx, marks)
    expect(body(ctx)).toContain("<strong>")
    expect(body(ctx).match(/<strong>/g)!.length).toBeGreaterThanOrEqual(2)
  })
})

describe("lists (§4.4)", () => {
  const list = "<ul><li><p>One</p><ul><li><p>Nested</p></li></ul></li></ul>"

  it("styles the list the cursor is in — one style per level", () => {
    const ctx = ctxFor(list, "Nested")
    expect(listDepth(ctx.state)).toBe(2)
    patchListAttrs(ctx, { style: "dash", markerColor: "#b91c1c", spacing: "relaxed", markerSize: "l" })
    const html = body(ctx)
    expect(html.match(/data-style="dash"/g)).toHaveLength(1)
    expect(html).toContain('data-spacing="relaxed"')
    expect(listAttrsAt(ctx.state)?.level).toBe(2)
    // The outer list is untouched.
    const outer = ctxFor(list, "One")
    expect(listAttrsAt(outer.state)?.attrs.style).toBeNull()
  })

  it("supports the number styles, start and reversed order", () => {
    const ctx = ctxFor("<ol><li><p>First</p></li><li><p>Second</p></li></ol>", "First")
    patchListAttrs(ctx, { style: "abjad", reversed: true })
    setListStart(ctx, 5)
    const html = body(ctx)
    expect(html).toContain('data-style="abjad"')
    expect(html).toContain("reversed")
    expect(html).toContain('start="5"')
    expect(listAttrsAt(ctx.state)).toMatchObject({ ordered: true, start: 5 })
  })

  it("ignores a bullet style on a numbered list", () => {
    const ctx = ctxFor("<ol><li><p>Item</p></li></ol>", "Item")
    patchListAttrs(ctx, { style: "disc" })
    expect(body(ctx)).not.toContain("data-style")
  })

  it("marks checklist items yes / no / partial", () => {
    const ctx = ctxFor('<ul data-style="checklist"><li><p>We offer this</p></li></ul>', "offer")
    setCheckMark(ctx, "no")
    expect(body(ctx)).toContain('data-check="no"')
    setCheckMark(ctx, null)
    expect(body(ctx)).not.toContain("data-check")
  })

  it("stops nesting at five levels", () => {
    let nested = "<ul><li><p>L5</p></li></ul>"
    for (let i = 4; i >= 1; i--) nested = `<ul><li><p>L${i}</p>${nested}</li></ul>`
    const ctx = ctxFor(nested, "L5")
    expect(listDepth(ctx.state)).toBe(5)
    expect(canNestDeeper(ctx.state)).toBe(false)
    expect(canNestDeeper(ctxFor(nested, "L3").state)).toBe(true)
  })

  it("inserts a definition list and dividers of every design", () => {
    const ctx = ctxFor("<p></p>")
    ctx.state = ctx.state.apply(ctx.state.tr.setSelection(TextSelection.create(ctx.state.doc, 2)))
    expect(insertDefinitionList(ctx)).toBe(true)
    expect(body(ctx)).toContain("<dl>")
    expect(body(ctx)).toContain("<dt>")
    expect(body(ctx)).toContain("<dd>")

    const d = ctxFor("<p>Text</p>", "Text")
    insertDivider(d, "dashed")
    insertDivider(d, "icon", "star")
    expect(body(d)).toContain('data-variant="dashed"')
    expect(body(d)).toContain('data-icon="star"')
  })
})

describe("find and replace", () => {
  const doc = ctxFor("<p>The cat sat. A category of cats. CAT!</p><h2>Cat story</h2>").state.doc

  it("finds every match, ignoring case by default", () => {
    expect(findMatches(doc, "cat", { matchCase: false, wholeWord: false })).toHaveLength(5)
  })

  it("matches case and whole words (Unicode-aware)", () => {
    expect(findMatches(doc, "cat", { matchCase: true, wholeWord: false })).toHaveLength(3)
    expect(findMatches(doc, "cat", { matchCase: false, wholeWord: true })).toHaveLength(3)
    const ku = ctxFor("<p>کتێب و کتێبخانە</p>").state.doc
    expect(findMatches(ku, "کتێب", { matchCase: false, wholeWord: true })).toHaveLength(1)
    expect(findMatches(ku, "کتێب", { matchCase: false, wholeWord: false })).toHaveLength(2)
  })

  it("treats the query literally (no regex)", () => {
    const d = ctxFor("<p>a.b and a+b (c)</p>").state.doc
    expect(findMatches(d, "a.b", { matchCase: false, wholeWord: false })).toHaveLength(1)
    expect(findMatches(d, "(c)", { matchCase: false, wholeWord: false })).toHaveLength(1)
  })

  it("replaces all in one step and positions stay valid", () => {
    const ctx = ctxFor("<p>cat dog cat</p>")
    const matches = findMatches(ctx.state.doc, "cat", { matchCase: false, wholeWord: true })
    replaceMatches(ctx, matches, "bird")
    expect(body(ctx)).toContain("bird dog bird")
    replaceMatches(ctx, findMatches(ctx.state.doc, "dog", { matchCase: false, wholeWord: false }), "")
    expect(body(ctx)).toContain("bird  bird")
  })
})

describe("counts and contrast", () => {
  it("counts words, characters and reading time in both languages", () => {
    expect(countText("one two  three", "en")).toMatchObject({ words: 3, characters: 13 })
    expect(countText("", "en")).toEqual({ words: 0, characters: 0, minutes: 0 })
    expect(countText("ئەمە دەقێکی کوردییە", "ckb").words).toBe(3)
    expect(countText("word ".repeat(450), "en").minutes).toBe(2)
  })

  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBe(21)
    expect(contrastRatio("#777", "#fff")).toBeLessThan(4.5)
    expect(contrastRatio("#1c1c1c", "#ffffff")!).toBeGreaterThan(4.5)
    expect(contrastRatio("nope", "#fff")).toBeNull()
  })
})
