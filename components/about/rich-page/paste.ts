/**
 * Clipboard cleanup for the About page editor.
 *
 * Word and Google Docs paste rich HTML full of inline styles, classes, fonts
 * and conditional comments. This keeps the structure the page understands —
 * headings, bold / italic / underline, lists and links — and drops the rest,
 * so pasted text takes the site's own typography.
 *
 *  - Google Docs: bold/italic/underline live in span styles inside a
 *    <b id="docs-internal-guid-…" style="font-weight:normal"> wrapper.
 *  - Word: lists are <p class="MsoListParagraph…" style="mso-list:…"> with a
 *    hand-drawn bullet / number span; they become real <ul>/<ol>.
 *  - Headings: h2–h6 keep their level; h1 → h2 (the page title is already the
 *    h1 — the designer still lets the admin pick H1 on purpose, with a warning).
 *  - Tables keep merged cells (colspan / rowspan); paragraphs and cells keep
 *    their alignment.
 *  - Images in pasted HTML are dropped (they point at the clipboard or another
 *    site); pasted image FILES are uploaded by the editor instead.
 */
export function cleanPastedHtml(html: string): string {
  // Content copied inside this editor keeps its exact structure.
  if (html.includes("data-pm-slice")) return html
  if (typeof DOMParser === "undefined") return html

  const doc = new DOMParser().parseFromString(html, "text/html")
  const body = doc.body

  // Word's conditional comments, Office XML and metadata.
  stripComments(body)
  body
    .querySelectorAll("style, script, meta, link, title, xml, img, svg, video, audio, iframe, object")
    .forEach((el) => el.remove())
  // Word's <o:p> paragraph marks (a namespaced tag selectors can't match everywhere).
  Array.from(body.getElementsByTagName("*"))
    .filter((el) => el.tagName.toLowerCase() === "o:p")
    .forEach((el) => unwrap(el))

  convertWordLists(doc)

  // Styled spans → semantic marks, before every style is removed.
  for (const el of Array.from(body.querySelectorAll<HTMLElement>("span, b, font, i, u"))) {
    const style = el.getAttribute("style") ?? ""
    const weight = /font-weight\s*:\s*(bold|[6-9]00)/i.test(style)
    const normalWeight = /font-weight\s*:\s*(normal|[1-4]00)/i.test(style)
    const italic = /font-style\s*:\s*italic/i.test(style)
    const underline = /text-decoration[^;]*underline/i.test(style)
    let target: HTMLElement = el
    const wrap = (tag: string) => {
      const w = doc.createElement(tag)
      while (target.firstChild) w.appendChild(target.firstChild)
      target.appendChild(w)
      target = w
    }
    if (weight && el.tagName !== "B") wrap("strong")
    if (italic && el.tagName !== "I") wrap("em")
    if (underline && el.tagName !== "U") wrap("u")
    // Google Docs' outer <b style="font-weight:normal"> is not bold at all.
    if (el.tagName === "B" && normalWeight) unwrap(el)
  }

  for (const el of Array.from(body.querySelectorAll("h1"))) rename(el, "h2")

  // Every attribute goes except a link's href, merged-cell spans and alignment.
  for (const el of Array.from(body.querySelectorAll("*"))) {
    const keep: Record<string, string> = {}
    const tag = el.tagName
    if (tag === "A" && el.getAttribute("href")) keep.href = el.getAttribute("href")!
    if (tag === "TD" || tag === "TH") {
      for (const name of ["colspan", "rowspan"]) {
        const n = el.getAttribute(name)
        if (n && /^\d{1,2}$/.test(n) && n !== "1") keep[name] = n
      }
    }
    if (/^(P|H[1-6]|TD|TH)$/.test(tag)) {
      const align = /text-align\s*:\s*(left|right|center|justify|start|end)/i.exec(el.getAttribute("style") ?? "")?.[1] ??
        el.getAttribute("align")
      if (align && /^(left|right|center|justify|start|end)$/i.test(align)) {
        keep.style = `text-align: ${align.toLowerCase()}`
      }
    }
    for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name)
    for (const [name, value] of Object.entries(keep)) el.setAttribute(name, value)
  }
  // Layout-only wrappers.
  for (const el of Array.from(body.querySelectorAll("span, font, div, section, article, center"))) {
    unwrap(el)
  }
  // Empty formatting left behind (e.g. <strong></strong>).
  for (const el of Array.from(body.querySelectorAll("strong, b, em, i, u, a"))) {
    if (!el.textContent?.trim()) unwrap(el)
  }
  return body.innerHTML
}

function stripComments(root: Node) {
  const walker = root.ownerDocument!.createTreeWalker(root, NodeFilter.SHOW_COMMENT)
  const comments: Node[] = []
  while (walker.nextNode()) comments.push(walker.currentNode)
  comments.forEach((c) => c.parentNode?.removeChild(c))
}

function unwrap(el: Element) {
  const parent = el.parentNode
  if (!parent) return
  while (el.firstChild) parent.insertBefore(el.firstChild, el)
  parent.removeChild(el)
}

function rename(el: Element, tag: string) {
  const next = el.ownerDocument.createElement(tag)
  while (el.firstChild) next.appendChild(el.firstChild)
  el.replaceWith(next)
}

/** Word list paragraphs → <ul>/<ol><li>. */
function convertWordLists(doc: Document) {
  const isListPara = (el: Element | null): el is HTMLElement =>
    !!el &&
    el.tagName === "P" &&
    (/MsoListParagraph/i.test(el.className) || /mso-list\s*:/i.test(el.getAttribute("style") ?? ""))

  const paragraphs = Array.from(doc.body.querySelectorAll("p")).filter(isListPara)
  const done = new Set<Element>()
  for (const first of paragraphs) {
    if (done.has(first)) continue
    const run: HTMLElement[] = []
    let el: Element | null = first
    while (isListPara(el)) {
      run.push(el)
      done.add(el)
      el = el.nextElementSibling
    }
    // The hand-drawn marker decides bullets vs numbers.
    const marker = (run[0].textContent ?? "").trim().split(/\s/)[0] ?? ""
    const ordered = /^(\d+|[a-z]|[ivxlc]+)[.)]$/i.test(marker)
    const list = doc.createElement(ordered ? "ol" : "ul")
    first.before(list)
    for (const p of run) {
      removeListMarker(p)
      const li = doc.createElement("li")
      while (p.firstChild) li.appendChild(p.firstChild)
      list.appendChild(li)
      p.remove()
    }
  }
}

function removeListMarker(p: HTMLElement) {
  // Word wraps the marker in <span style="mso-list:Ignore">…</span>.
  p.querySelectorAll("span").forEach((span) => {
    if (/mso-list\s*:\s*ignore/i.test(span.getAttribute("style") ?? "")) span.remove()
  })
  // Fallback: a leading "·", "o", "§", "1." … followed by spacing.
  const first = p.firstChild
  if (first?.nodeType === Node.TEXT_NODE) {
    first.textContent = (first.textContent ?? "").replace(
      /^\s*(?:[·•o§▪–-]|\d+[.)]|[a-z][.)]|[ivxlc]+[.)])\s+/i,
      "",
    )
  }
}
