import {
  Noto_Naskh_Arabic as NotoNaskhArabic,
  Noto_Sans_Arabic as NotoSansArabic,
  Vazirmatn,
} from "next/font/google"

// Every Google font here uses `weight: "variable"` (one variable file, every weight) instead of a list of static
// weights: Google now answers a static-weight request with "kit" font URLs that Next's Turbopack production
// build cannot read ("next/font/google queries have exactly one entry"). First Vazirmatn failed, then Noto Sans
// Arabic — so all of them. The typefaces and the weights used are unchanged.
export const notoNaskhArabic = NotoNaskhArabic({
  subsets: ["arabic"],
  weight: "variable",
  display: "swap",
  variable: "--font-naskh",
})

export const vazirmatn = Vazirmatn({
  subsets: ["arabic"],
  weight: "variable",
  display: "swap",
  variable: "--font-vazir",
})

export const notoSansArabic = NotoSansArabic({
  subsets: ["arabic"],
  weight: "variable",
  display: "swap",
  variable: "--font-noto-arabic",
})

/**
 * The website's exact Vazirmatn setup (arabic + latin, 400–700) for the About
 * page designer canvas, so bold text and headings render with the same weights
 * the public page uses. Scoped by its CSS variable — the dashboard UI keeps
 * `vazirmatn` above.
 */
export const rcVazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  weight: "variable",
  display: "swap",
  variable: "--font-rc-vazirmatn",
})
