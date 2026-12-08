import { describe, expect, it } from "vitest"

import { buildExport, MAX_EXPORT_BYTES, mediaUrls, parseExport, summarizeDocument, tableToCsv } from "@/lib/rich-page-export"
import { normalizeTextStyles } from "@/lib/rich-page/formats"

const ckb = '<section class="rc-sec" data-kind="text"><div class="rc-sec-body"><p>سڵاو</p><img src="https://cdn.test/a.jpg" alt="a"></div></section>'
const ku = '<p>Silav <a href="https://cdn.test/profile.pdf">PDF</a></p><table><tbody><tr><th>A</th></tr></tbody></table>'
const settings = normalizeTextStyles({
  v: 1,
  styles: { h2: { all: { size: { d: 3 } } } },
  custom: [{ id: "note", name: "Note", props: { italic: true } }],
  templates: [{ id: "t1", name: "Card", kind: "block", html: "<p>x</p>" }],
})

describe("page export / import (§16.9)", () => {
  it("round-trips both languages and the settings exactly", () => {
    const out = buildExport({ ckb, ku, settings }, new Date("2026-12-01T10:00:00Z"))
    const back = parseExport(JSON.stringify(out))
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.ckb).toBe(ckb)
    expect(back.data.ku).toBe(ku)
    expect(back.data.settings).toEqual(settings)
    expect(back.data.exportedAt).toBe("2026-12-01T10:00:00.000Z")
  })

  it("lists the media the page uses, once", () => {
    const out = buildExport({ ckb, ku, settings })
    expect(out.media).toEqual(["https://cdn.test/a.jpg", "https://cdn.test/profile.pdf"])
    expect(mediaUrls('<img src="/uploads/x.png"><img src="/uploads/x.png"><img src="data:image/png;base64,AA">')).toEqual(["/uploads/x.png"])
  })

  it("refuses files that are not an About page export", () => {
    expect(parseExport("nope")).toEqual({ ok: false, reason: "notJson" })
    expect(parseExport("[]")).toEqual({ ok: false, reason: "notAboutPage" })
    expect(parseExport('{"format":"other"}')).toEqual({ ok: false, reason: "notAboutPage" })
    expect(parseExport('{"format":"khi-about-page","version":99,"ckb":"","ku":""}')).toEqual({ ok: false, reason: "newerVersion" })
    expect(parseExport('{"format":"khi-about-page","version":1,"ckb":1,"ku":""}')).toEqual({ ok: false, reason: "badContent" })
    expect(parseExport("x".repeat(MAX_EXPORT_BYTES + 1))).toEqual({ ok: false, reason: "tooBig" })
  })

  it("normalizes imported settings instead of trusting them", () => {
    const parsed = parseExport(JSON.stringify({ format: "khi-about-page", version: 1, ckb: "", ku: "", settings: { styles: { evil: {} }, custom: [{ id: "Bad Id", name: "x" }] } }))
    expect(parsed.ok && parsed.data.settings).toEqual({ v: 1, styles: {}, custom: [] })
  })

  it("summarizes a document for the preview", () => {
    expect(summarizeDocument(ckb)).toEqual({ sections: 1, images: 1, tables: 0, words: 1 })
    expect(summarizeDocument(ku)).toMatchObject({ tables: 1, words: 3 })
    expect(summarizeDocument("")).toEqual({ sections: 0, images: 0, tables: 0, words: 0 })
  })

  it("writes tables as CSV with quoting", () => {
    expect(tableToCsv([["Name", "Note"], ['A, B', 'say "hi"'], ["x\ny", ""]])).toBe('Name,Note\r\n"A, B","say ""hi"""\r\n"x\ny",')
  })
})
