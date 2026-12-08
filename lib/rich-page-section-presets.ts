import { DEFAULT_SECTION_ATTRS, type SectionAttrs } from "@/lib/rich-page/schema"

/**
 * Section styles: one click sets the background, the spacing and the edge of a section (the
 * settings panel still fine-tunes every value). A preset is a patch of section attributes;
 * `presetOf` says which one the section currently matches.
 */
export const SECTION_PRESET_IDS = ["plain", "band", "tint", "gradient", "wave", "spacious"] as const
export type SectionPresetId = (typeof SECTION_PRESET_IDS)[number]

export type SectionPreset = { id: SectionPresetId; patch: Partial<SectionAttrs>; /** CSS background for the swatch. */ swatch: string }

export const SECTION_PRESETS: readonly SectionPreset[] = [
  { id: "plain", patch: { bg: "none", padTop: "m", padBot: "m", divider: "none" }, swatch: "#ffffff" },
  { id: "band", patch: { bg: "site", padTop: "l", padBot: "l", divider: "none" }, swatch: "#ebe6db" },
  { id: "tint", patch: { bg: "color", bgColor: "#f3eee3", padTop: "l", padBot: "l", divider: "none" }, swatch: "#f3eee3" },
  {
    id: "gradient",
    patch: { bg: "gradient", bgColor: "#fcfbf7", bgColor2: "#e3dccb", padTop: "xl", padBot: "xl", divider: "none" },
    swatch: "linear-gradient(#fcfbf7, #e3dccb)",
  },
  {
    id: "wave",
    patch: { bg: "site", padTop: "l", padBot: "xl", divider: "wave", dividerPos: "bottom", dividerFlip: false },
    swatch: "linear-gradient(#ebe6db 70%, #ffffff 70%)",
  },
  { id: "spacious", patch: { bg: "none", padTop: "xl", padBot: "xl", divider: "none" }, swatch: "#ffffff" },
]

export function sectionPreset(id: SectionPresetId): SectionPreset {
  return SECTION_PRESETS.find((p) => p.id === id) ?? SECTION_PRESETS[0]
}

/** The section's attributes with the preset applied (everything else — width, anchor, note … — stays). */
export function applySectionPreset(attrs: SectionAttrs, id: SectionPresetId): SectionAttrs {
  return { ...attrs, ...sectionPreset(id).patch }
}

/** The preset the section matches exactly (every value of the patch), or null. */
export function presetOf(attrs: SectionAttrs): SectionPresetId | null {
  for (const p of SECTION_PRESETS) {
    const hit = Object.entries(p.patch).every(([k, v]) => attrs[k as keyof SectionAttrs] === v)
    if (hit) return p.id
  }
  return null
}

/** The look of a brand-new section. */
export const NEW_SECTION_PRESET: SectionPresetId = presetOf(DEFAULT_SECTION_ATTRS) ?? "plain"
