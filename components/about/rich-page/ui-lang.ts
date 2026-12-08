/**
 * Language of the designer's own interface (menus, panels, hints) — not of the page being edited.
 * Sorani (right-to-left) is the default; English flips the whole interface to left-to-right.
 * The choice is a per-browser convenience, so it lives in localStorage and applies on load.
 */
import { formatCkbDigits } from "@/lib/intl-ckb"

export type UiLang = "ckb" | "en"

const KEY = "khi-designer-ui-lang"

function read(): UiLang {
  if (typeof window === "undefined") return "ckb"
  try {
    return window.localStorage.getItem(KEY) === "en" ? "en" : "ckb"
  } catch {
    return "ckb"
  }
}

/** Fixed for the life of the page: switching reloads it, so nothing keeps a stale string. */
export const UI_LANG: UiLang = read()
export const UI_DIR: "rtl" | "ltr" = UI_LANG === "en" ? "ltr" : "rtl"

export function switchUiLang(next: UiLang) {
  try {
    window.localStorage.setItem(KEY, next)
  } catch {
    // without storage the switch cannot stick; the reload below leaves things as they were
  }
  window.location.reload()
}

/** Numbers in the interface: Kurdish digits in the Sorani interface, plain digits in English. */
export const formatUiDigits = (n: number | string): string => (UI_LANG === "en" ? String(n) : formatCkbDigits(n as number))
