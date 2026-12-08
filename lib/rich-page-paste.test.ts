// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"

import { cleanPastedHtml } from "@/components/about/rich-page/paste"

describe("About designer paste cleanup", () => {
  it("keeps Google Docs bold / italic / underline and drops its styles", () => {
    const gdocs =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38;margin-top:0pt"><span style="font-size:11pt;font-family:Arial;color:#000000;font-weight:700">Bold</span><span style="font-size:11pt;font-style:italic"> italic</span><span style="text-decoration:underline"> under</span></p></b>'
    expect(cleanPastedHtml(gdocs)).toBe(
      "<p><strong>Bold</strong><em> italic</em><u> under</u></p>",
    )
  })

  it("turns Word list paragraphs into real lists", () => {
    const word =
      '<p class="MsoListParagraphCxSpFirst" style="mso-list:l0 level1 lfo1"><!--[if !supportLists]--><span style="mso-list:Ignore">·<span>&nbsp;&nbsp;</span></span><!--[endif]-->One</p>' +
      '<p class="MsoListParagraphCxSpLast" style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·</span>Two</p>' +
      '<p class="MsoListParagraph" style="mso-list:l1 level1 lfo2"><span style="mso-list:Ignore">1.</span>First</p>'
    expect(cleanPastedHtml(word)).toBe(
      "<ul><li>One</li><li>Two</li><li>First</li></ul>",
    )
  })

  it("keeps heading levels (H1 becomes H2), keeps links, drops images and attributes", () => {
    const html =
      '<h1 class="Title">T</h1><h4 style="color:red">S</h4><h6>F</h6><p class="MsoNormal" style="margin:0"><a href="https://khi.krd" style="color:blue" onclick="x()">link</a><img src="file:///C:/x.png"></p>'
    expect(cleanPastedHtml(html)).toBe(
      '<h2>T</h2><h4>S</h4><h6>F</h6><p><a href="https://khi.krd">link</a></p>',
    )
  })

  it("keeps merged cells and alignment, drops every other attribute", () => {
    const html =
      '<table class="x" style="width:90%"><tr><th colspan="2" style="text-align:center;color:red" onclick="x()">H</th></tr><tr><td rowspan="2" align="right">a</td><td colspan="1">b</td></tr></table><p style="text-align: justify; margin:0">p</p>'
    const out = cleanPastedHtml(html)
    expect(out).toContain('<th colspan="2" style="text-align: center">H</th>')
    expect(out).toContain('<td rowspan="2" style="text-align: right">a</td>')
    expect(out).toContain("<td>b</td>")
    expect(out).toContain('<p style="text-align: justify">p</p>')
    expect(out).not.toMatch(/onclick|class=|width|color/)
  })

  it("leaves content copied inside the editor untouched", () => {
    const internal = '<p data-pm-slice="1 1 []"><span class="rc-img">x</span></p>'
    expect(cleanPastedHtml(internal)).toBe(internal)
  })
})
