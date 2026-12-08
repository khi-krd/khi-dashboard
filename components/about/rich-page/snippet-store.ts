import { type Snippet, snippetValues } from "@/lib/rich-page/formats"

/**
 * The page's reusable texts as the editor's node views see them. The designer
 * writes the settings' snippets here whenever they change, and every snippet in
 * the text redraws — "change it once and it updates everywhere on the page".
 */
type Values = { ckb: Record<string, string>; ku: Record<string, string> }

let current: Values = { ckb: {}, ku: {} }
const listeners = new Set<() => void>()

export function setSnippets(snippets: readonly Snippet[] | undefined) {
  current = { ckb: snippetValues(snippets, "ckb"), ku: snippetValues(snippets, "ku") }
  for (const f of listeners) f()
}

export const snippetText = (lang: "ckb" | "ku", id: string): string => current[lang][id] ?? ""

/** Every snippet of one language (id → text), for drawing the page outside the editor. */
export const snippetsOf = (lang: "ckb" | "ku"): Record<string, string> => current[lang]

export function onSnippetsChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
