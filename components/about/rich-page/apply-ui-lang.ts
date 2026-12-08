import { NS } from "@/components/about/about-strings"
import { EN_FUNCTIONS } from "@/components/about/rich-page/en-functions"
import { EN_STRINGS } from "@/components/about/rich-page/en-strings"
import { UI_LANG } from "@/components/about/rich-page/ui-lang"

type Bag = Record<string, unknown>

function walk(root: Bag, path: string): { parent: Bag; key: string } | null {
  const keys = path.replace(/\[(\d+)\]/g, ".$1").split(".")
  let o: unknown = root
  for (let i = 0; i < keys.length - 1; i++) {
    o = (o as Bag | undefined)?.[keys[i]]
    if (o == null || typeof o !== "object") return null
  }
  return { parent: o as Bag, key: keys[keys.length - 1] }
}

const originals = new Map<string, unknown>()

/**
 * Put the English dictionary over the Sorani one, in place (every module that holds the same
 * objects sees it). Must run before the designer's modules read their strings, so it is the
 * first import of designer.tsx. Remembers the originals so the admin page behind the designer
 * can be given its Sorani text back when the designer closes.
 */
export function applyUiLanguage(): void {
  if (UI_LANG !== "en") return
  const entries: [string, unknown][] = [...Object.entries(EN_STRINGS), ...Object.entries(EN_FUNCTIONS)]
  for (const [path, value] of entries) {
    const hit = walk(NS as unknown as Bag, path)
    if (!hit) continue
    if (!originals.has(path)) originals.set(path, hit.parent[hit.key])
    hit.parent[hit.key] = value
  }
}

export function restoreUiLanguage(): void {
  for (const [path, value] of originals) {
    const hit = walk(NS as unknown as Bag, path)
    if (hit) hit.parent[hit.key] = value
  }
}
