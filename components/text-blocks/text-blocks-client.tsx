"use client"

import { useCallback, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { EyeIcon } from "@heroicons/react/24/outline"
import { toast } from "sonner"

import {
  getTextBlocks,
  saveTextBlocks,
  type TextBlockRow,
} from "@/services/textBlocksService"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { toastApiError } from "@/lib/toast"

const LOCALES = ["ckb", "ku"] as const
type Locale = (typeof LOCALES)[number]

const QUERY_KEY = ["text-blocks"]

/** Public site origin — overridden by NEXT_PUBLIC_SITE_URL when the domain lands. */
const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL ?? "http://178.105.80.251"

/**
 * Website pages → the message sections that feed them, plus the route the
 * "view on site" button opens. A key lands on the first page whose section
 * list contains its top-level segment; anything unmatched falls into "other".
 */
const PAGES = [
  { id: "home", label: "سەرەکی", route: "/", sections: ["Home", "Hero", "LatestUpdates"] },
  { id: "news", label: "هەواڵ", route: "/news", sections: ["News"] },
  { id: "projects", label: "پڕۆژە", route: "/projects", sections: ["Projects", "ProjectsPage"] },
  { id: "gallery", label: "گەلەری", route: "/gallery", sections: ["Gallery", "ImageCollection"] },
  { id: "sound", label: "دەنگ", route: "/audio", sections: ["Sound", "Audio"] },
  { id: "writings", label: "نووسین", route: "/writings", sections: ["Writings"] },
  { id: "video", label: "ڤیدیۆ", route: "/videos", sections: ["Video"] },
  { id: "about", label: "دەربارە", route: "/about", sections: ["About"] },
  { id: "services", label: "خزمەتگوزاری", route: "/services", sections: ["Services"] },
  { id: "contact", label: "پەیوەندی", route: "/contact", sections: ["Contact"] },
  { id: "donate", label: "بەخشین", route: "/donate", sections: ["Donate"] },
  { id: "search", label: "گەڕان", route: "/search", sections: ["Search", "Results"] },
  { id: "archive", label: "ئەرشیڤ", route: "/archive", sections: ["Archive"] },
  { id: "logo", label: "لۆگۆ", route: "/logo", sections: ["Brand"] },
  {
    id: "layout",
    label: "مێنیو و فوتەر",
    route: "/",
    sections: ["Nav", "Footer", "LanguageSwitcher"],
  },
  {
    id: "other",
    label: "ئاخر",
    route: "/",
    sections: ["Ui", "Common", "ErrorBoundary", "NotFound"],
  },
] as const

type PageId = (typeof PAGES)[number]["id"]

const SECTION_TO_PAGE = new Map<string, PageId>()
for (const page of PAGES) {
  for (const section of page.sections) {
    SECTION_TO_PAGE.set(section, page.id)
  }
}

/**
 * Sections whose texts only render on a page other than their tab's route —
 * NotFound strings live on the 404 page, which any missing URL renders.
 */
const SECTION_ROUTE_OVERRIDES: Record<string, string> = {
  NotFound: "/missing-page",
}

function sectionOf(row: TextBlockRow): string {
  return row.section ?? row.key.split(".")[0]
}

function pageOf(row: TextBlockRow): PageId {
  return SECTION_TO_PAGE.get(sectionOf(row)) ?? "other"
}

function routeOf(row: TextBlockRow): string {
  return (
    SECTION_ROUTE_OVERRIDES[sectionOf(row)] ??
    PAGES.find((p) => p.id === pageOf(row))?.route ??
    "/"
  )
}

function pageLabelOf(row: TextBlockRow): string {
  return PAGES.find((p) => p.id === pageOf(row))?.label ?? "ئاخر"
}

type Drafts = Record<string, Record<Locale, string>>

function toDrafts(rows: TextBlockRow[]): Drafts {
  const drafts: Drafts = {}
  for (const row of rows) {
    drafts[row.key] = {
      ckb: row.values?.ckb?.value ?? "",
      ku: row.values?.ku?.value ?? "",
    }
  }
  return drafts
}

export function TextBlocksClient() {
  const queryClient = useQueryClient()
  const {
    data: rows = [],
    isLoading,
    error,
  } = useQuery({ queryKey: QUERY_KEY, queryFn: getTextBlocks })

  const [drafts, setDrafts] = useState<Drafts | null>(null)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState<PageId>("home")
  const [saving, setSaving] = useState(false)

  // Local edits must survive background refetches — keep a draft overlay.
  const effectiveDrafts = useMemo<Drafts>(
    () => drafts ?? toDrafts(rows),
    [drafts, rows],
  )

  const dirtyKeys = useMemo(() => {
    const orig = toDrafts(rows)
    return Object.keys(effectiveDrafts).filter(
      (k) =>
        effectiveDrafts[k].ckb !== (orig[k]?.ckb ?? "") ||
        effectiveDrafts[k].ku !== (orig[k]?.ku ?? ""),
    )
  }, [effectiveDrafts, rows])

  const pageCounts = useMemo(() => {
    const counts = new Map<PageId, number>()
    for (const row of rows) {
      const p = pageOf(row)
      counts.set(p, (counts.get(p) ?? 0) + 1)
    }
    return counts
  }, [rows])

  /**
   * Search across the key AND both locales' text. The query may be a single
   * word, a sentence, or any combination of words — every word must appear
   * somewhere in the row, in any order. Arabic-script lookalikes are
   * normalized so ي/ی and ك/ک match either way.
   */
  const normalize = useCallback(
    (s: string) =>
      s.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " "),
    [],
  )
  const searching = search.trim().length > 0
  const visibleRows = useMemo(() => {
    const words = normalize(search).split(" ").filter(Boolean)
    return rows.filter((r) => {
      if (words.length) {
        // Match the SAVED values, not the live drafts — otherwise a row
        // vanishes from the results the moment an edit stops containing
        // the query, right while the admin is typing in it.
        const haystack = normalize(
          `${r.key} ${r.values?.ckb?.value ?? ""} ${r.values?.ku?.value ?? ""}`,
        )
        return words.every((w) => haystack.includes(w))
      }
      return pageOf(r) === page
    })
  }, [rows, search, page, normalize])

  const grouped = useMemo(() => {
    const bySection = new Map<string, TextBlockRow[]>()
    for (const r of visibleRows) {
      const section = sectionOf(r)
      const list = bySection.get(section) ?? []
      list.push(r)
      bySection.set(section, list)
    }
    return [...bySection.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [visibleRows])

  const setValue = useCallback(
    (key: string, locale: Locale, value: string) => {
      setDrafts({ ...effectiveDrafts, [key]: { ...effectiveDrafts[key], [locale]: value } })
    },
    [effectiveDrafts],
  )

  const handleSave = useCallback(async () => {
    const entries = dirtyKeys.flatMap((key) =>
      LOCALES.map((locale) => ({
        key,
        locale,
        value: effectiveDrafts[key]?.[locale] ?? "",
      })),
    )
    if (!entries.length) return
    setSaving(true)
    try {
      await saveTextBlocks(entries)
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY })
      setDrafts(null)
      toast.success(`${entries.length} دەق نوێکرانەوە`)
    } catch (err) {
      toastApiError(err, "پاشەکەوتکردن سەرکەوتوو نەبوو")
    } finally {
      setSaving(false)
    }
  }, [dirtyKeys, effectiveDrafts, queryClient])

  const handleDiscard = useCallback(() => setDrafts(null), [])

  /**
   * Open the site page where this text renders and let the site's TextLocator
   * outline it. Uses the SAVED value — the draft may not be live yet.
   */
  const handleViewOnSite = useCallback((row: TextBlockRow, locale: Locale) => {
    const value = row.values?.[locale]?.value?.trim()
    if (!value) return
    const url = `${SITE_ORIGIN}/${locale}${routeOf(row)}?hl=${encodeURIComponent(value)}`
    window.open(url, "_blank", "noopener")
  }, [])

  if (isLoading) {
    return <div className="p-8 text-muted-foreground">چاوەڕێ بکە…</div>
  }
  if (error) {
    return (
      <div className="p-8 text-destructive">
        نەتوانرا دەقەکان بهێنرێت — مافی ADMIN پێویستە.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5 p-6 pb-24" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">دەقە ستاتیکەکان</h1>
          <p className="text-sm text-muted-foreground">
            دەقەکانی هەر لاپەڕێکی ماڵپەڕ — گۆڕانکارییەکان ڕاستەوخۆ لەسەر
            ماڵپەڕ دەردەخەن.
          </p>
        </div>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="گەڕان بە وشە یان ڕستە لە هەموو دەقەکان…"
          className="w-64"
        />
      </div>

      {/* Page tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {PAGES.map((p) => {
          const count = pageCounts.get(p.id) ?? 0
          const active = !searching && p.id === page
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setPage(p.id)
                setSearch("")
              }}
              className={
                "rounded-full border px-4 py-1.5 text-sm transition-colors " +
                (active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted/40 text-foreground hover:bg-muted")
              }
            >
              {p.label}
              <span
                className={
                  "ms-2 rounded-full px-1.5 text-xs " +
                  (active ? "bg-primary-foreground/20" : "bg-muted")
                }
              >
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Search result count */}
      {searching && (
        <p className="text-sm text-muted-foreground">
          {visibleRows.length} دەق دۆزرایەوە — دەستکارییەکانی ئێرە پاشەکەوت
          دەکرێن.
        </p>
      )}

      {/* Sections */}
      {grouped.map(([section, sectionRows]) => (
        <section key={section} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-primary" dir="ltr">
            {section}
          </h2>
          <div className="overflow-hidden rounded-lg border bg-card">
            {sectionRows.map((row) => (
              <div
                key={row.key}
                className="grid grid-cols-[minmax(200px,260px)_1fr_1fr] items-start gap-3 border-b p-3 last:border-b-0"
              >
                <div className="flex flex-col gap-1.5 pt-1">
                  <span
                    className="break-all font-mono text-xs leading-5 text-muted-foreground"
                    dir="ltr"
                  >
                    {row.key}
                  </span>
                  <span className="text-[11px] text-muted-foreground/80">
                    لاپەڕە: {pageLabelOf(row)}
                  </span>
                  <div className="flex gap-1">
                    {LOCALES.map((locale) => (
                      <button
                        key={locale}
                        type="button"
                        onClick={() => handleViewOnSite(row, locale)}
                        disabled={!row.values?.[locale]?.value?.trim()}
                        title={`${locale === "ckb" ? "سۆرانی" : "کورمانجی"} — بینین لە ماڵپەڕ`}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <EyeIcon className="size-3" />
                        {locale === "ckb" ? "سۆرانی" : "کورمانجی"}
                      </button>
                    ))}
                  </div>
                </div>
                {LOCALES.map((locale) => (
                  <div key={locale} className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-muted-foreground">
                      {locale === "ckb" ? "سۆرانی" : "کورمانجی"}
                    </span>
                    <Textarea
                      value={effectiveDrafts[row.key]?.[locale] ?? ""}
                      onChange={(e) => setValue(row.key, locale, e.target.value)}
                      rows={2}
                      dir={locale === "ku" ? "ltr" : "rtl"}
                      className="resize-y text-sm"
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      ))}

      {grouped.length === 0 && (
        <p className="p-8 text-center text-muted-foreground">
          {searching
            ? "هیچ دەقێک بۆ ئەم گەڕانە نەدۆزرایەوە."
            : "هیچ دەقێک لەم لاپەڕەدا نییە."}
        </p>
      )}

      {/* Sticky save bar — visible only while there are unsaved edits */}
      {dirtyKeys.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-6 py-3">
            <span className="text-sm text-muted-foreground">
              {dirtyKeys.length} دەق دەستکاری کراوە — پاشەکەوتەکە ڕاستەوخۆ
              لەسەر ماڵپەڕ دەردەخێت.
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={handleDiscard} disabled={saving}>
                پاشگەزبوونەوە
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "پاشەکەوت دەکرێت…" : `پاشەکەوت (${dirtyKeys.length})`}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
