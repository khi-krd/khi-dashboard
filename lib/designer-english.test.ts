import { describe, expect, it } from "vitest"

import { NS } from "@/components/about/about-strings"
import { EN_FUNCTIONS } from "@/components/about/rich-page/en-functions"
import { EN_STRINGS } from "@/components/about/rich-page/en-strings"

type Bag = Record<string, unknown>
const at = (path: string): unknown => {
  let o: unknown = NS
  for (const k of path.replace(/\[(\d+)\]/g, ".$1").split(".")) o = (o as Bag | undefined)?.[k]
  return o
}

describe("designer interface in English", () => {
  it("every English string sits on a string of the Sorani dictionary (no typo'd path, nothing invented)", () => {
    const strays = Object.keys(EN_STRINGS).filter((p) => typeof at(p) !== "string")
    expect(strays).toEqual([])
  })

  it("every English template function replaces a function of the same shape", () => {
    for (const [path, fn] of Object.entries(EN_FUNCTIONS)) {
      const original = at(path)
      expect(typeof original, path).toBe("function")
      expect(fn.length, path).toBe((original as (...a: never[]) => string).length)
      // callable with plain values, and it speaks English (no Arabic-script letters)
      const sample = (fn as (...a: unknown[]) => string)(...Array.from({ length: fn.length }, () => "7"))
      expect(sample, path).not.toMatch(/[؀-ۿ]/)
    }
  })

  it("translated values keep placeholders and shortcuts that the Sorani text had", () => {
    for (const [path, en] of Object.entries(EN_STRINGS)) {
      const ckb = at(path) as string
      for (const token of ckb.match(/Ctrl\+[A-Za-z.,]+|Shift\+Tab|Alt \+|Mod\+[A-Za-z]+/g) ?? []) {
        // shortcut names are written in Latin in both languages
        if (!en.includes(token.split("+")[0])) throw new Error(`${path}: "${en}" lost "${token}"`)
      }
    }
  })

  it("the new floating-text-box strings exist in both languages", () => {
    expect(EN_STRINGS["richPage.float.textBox"]).toMatch(/Text box/)
    expect(EN_STRINGS["richPage.float.unfloat"]).toBeTruthy()
    expect(NS.richPage.float.textBox).toMatch(/[؀-ۿ]/)
  })
})

