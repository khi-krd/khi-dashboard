import {
  Noto_Naskh_Arabic as NotoNaskhArabic,
  Noto_Sans_Arabic as NotoSansArabic,
  Vazirmatn,
} from "next/font/google"

export const notoNaskhArabic = NotoNaskhArabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-naskh",
})

export const vazirmatn = Vazirmatn({
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-vazir",
})

export const notoSansArabic = NotoSansArabic({
  subsets: ["arabic"],
  weight: ["400", "500"],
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
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-rc-vazirmatn",
})
