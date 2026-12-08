import { parseFeaturedFields } from "@/lib/featured-fields"
import { normalizeTextStyles } from "@/lib/rich-page/formats"
import type {
  AboutContentDto,
  AboutDto,
  AboutPartnerDto,
  AboutPage,
  AboutEditLock,
  AboutPreviewLink,
  AboutRichDraft,
  AboutStatDto,
  AboutTeamMemberDto,
} from "@/types/about"

function coerceStr(v: unknown): string | null {
  if (v == null) return null
  if (typeof v === "string") return v
  return String(v)
}

function coerceNum(v: unknown): number | null {
  if (v == null || v === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function coerceBool(v: unknown, fallback = true): boolean {
  if (typeof v === "boolean") return v
  if (v === "true" || v === true) return true
  if (v === "false" || v === false) return false
  return fallback
}

function normalizeContent(raw: unknown): AboutContentDto | null {
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  return {
    title: coerceStr(o.title),
    subtitle: coerceStr(o.subtitle),
    metaDescription:
      coerceStr(o.metaDescription) ??
      coerceStr(o.meta_description) ??
      coerceStr(o.seoDescription) ??
      coerceStr(o.seo_description),
    body: coerceStr(o.body),
    richBody: coerceStr(o.richBody) ?? coerceStr(o.rich_body),
  }
}

export function unwrapApiData<T>(raw: unknown): T {
  if (raw && typeof raw === "object" && "data" in raw) {
    const envelope = raw as { success?: boolean; data?: T }
    if (envelope.data != null) return envelope.data
  }
  return raw as T
}

export function normalizeAboutRichDraft(raw: unknown): AboutRichDraft {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    richBodyCkb: coerceStr(o.richBodyCkb) ?? "",
    richBodyKmr: coerceStr(o.richBodyKmr) ?? "",
    settings: normalizeTextStyles(o.settings ?? null),
    revision: coerceNum(o.revision) ?? 0,
    updatedAt: coerceStr(o.updatedAt),
    updatedBy: coerceStr(o.updatedBy),
    richPublished: coerceBool(o.richPublished, false),
    publishedAt: coerceStr(o.publishedAt),
    publishedBy: coerceStr(o.publishedBy),
    unpublishedChanges: coerceBool(o.unpublishedChanges, false),
    versionId: coerceNum(o.versionId),
    scheduledAt: coerceStr(o.scheduledAt),
    scheduledBy: coerceStr(o.scheduledBy),
    previewActive: coerceBool(o.previewActive, false),
    previewExpiresAt: coerceStr(o.previewExpiresAt),
    previewBy: coerceStr(o.previewBy),
  }
}

export function normalizeAboutEditLock(raw: unknown): AboutEditLock {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    held: coerceBool(o.held, false),
    mine: coerceBool(o.mine, false),
    holder: coerceStr(o.holder),
    since: coerceStr(o.since),
  }
}

export function normalizeAboutPreviewLink(raw: unknown): AboutPreviewLink {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    token: coerceStr(o.token) ?? "",
    expiresAt: coerceStr(o.expiresAt) ?? "",
    createdBy: coerceStr(o.createdBy),
  }
}

function normalizeStat(raw: unknown): AboutStatDto | null {
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  return {
    labelCkb: coerceStr(o.labelCkb) ?? coerceStr(o.label_ckb),
    labelKmr: coerceStr(o.labelKmr) ?? coerceStr(o.label_kmr),
    value: coerceStr(o.value),
  }
}

function normalizeStats(raw: unknown): AboutStatDto[] {
  if (!Array.isArray(raw)) return []
  return raw.map(normalizeStat).filter((s): s is AboutStatDto => s != null)
}

export function normalizeAboutDto(raw: unknown): AboutDto {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>

  const ckbContent =
    normalizeContent(o.ckbContent ?? o.ckb_content) ??
    normalizeContent({
      title: o.titleCkb ?? o.title_ckb,
      subtitle: o.subtitleCkb ?? o.subtitle_ckb,
      metaDescription:
        o.seoDescriptionCkb ??
        o.seo_description_ckb ??
        o.metaDescriptionCkb,
      body: o.bodyCkb ?? o.body_ckb,
    })

  const kmrContent =
    normalizeContent(o.kmrContent ?? o.kmr_content) ??
    normalizeContent({
      title: o.titleKmr ?? o.title_kmr,
      subtitle: o.subtitleKmr ?? o.subtitle_kmr,
      metaDescription:
        o.seoDescriptionKmr ??
        o.seo_description_kmr ??
        o.metaDescriptionKmr,
      body: o.bodyKmr ?? o.body_kmr,
    })

  const legacyStatus = coerceStr(o.status)?.toUpperCase()
  const active =
    typeof o.active === "boolean"
      ? o.active
      : legacyStatus === "ACTIVE"
        ? true
        : legacyStatus === "DRAFT" || legacyStatus === "ARCHIVED"
          ? false
          : coerceBool(o.active, true)

  return {
    id: coerceNum(o.id) ?? undefined,
    active,
    slugCkb: coerceStr(o.slugCkb) ?? coerceStr(o.slug_ckb),
    slugKmr: coerceStr(o.slugKmr) ?? coerceStr(o.slug_kmr),
    founderNameCkb: coerceStr(o.founderNameCkb) ?? coerceStr(o.founder_name_ckb),
    founderNameKmr: coerceStr(o.founderNameKmr) ?? coerceStr(o.founder_name_kmr),
    founderBioCkb: coerceStr(o.founderBioCkb) ?? coerceStr(o.founder_bio_ckb),
    founderBioKmr: coerceStr(o.founderBioKmr) ?? coerceStr(o.founder_bio_kmr),
    founderImageUrl:
      coerceStr(o.founderImageUrl) ?? coerceStr(o.founder_image_url),
    heroVideoUrl: coerceStr(o.heroVideoUrl) ?? coerceStr(o.hero_video_url),
    heroPosterUrl: coerceStr(o.heroPosterUrl) ?? coerceStr(o.hero_poster_url),
    ckbContent,
    kmrContent,
    stats: normalizeStats(o.stats),
    richPublished: coerceBool(o.richPublished ?? o.rich_published, false),
    ...parseFeaturedFields(o),
    featureImageUrl:
      coerceStr(o.featureImageUrl) ?? coerceStr(o.feature_image_url),
    displayOrder: coerceNum(o.displayOrder) ?? coerceNum(o.display_order) ?? undefined,
    createdAt: coerceStr(o.createdAt) ?? coerceStr(o.created_at) ?? undefined,
    updatedAt: coerceStr(o.updatedAt) ?? coerceStr(o.updated_at) ?? undefined,
  }
}

export function normalizeAboutTeamMember(raw: unknown): AboutTeamMemberDto {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    id: coerceNum(o.id) ?? undefined,
    nameCkb: coerceStr(o.nameCkb) ?? coerceStr(o.name_ckb),
    nameKmr: coerceStr(o.nameKmr) ?? coerceStr(o.name_kmr),
    roleCkb: coerceStr(o.roleCkb) ?? coerceStr(o.role_ckb),
    roleKmr: coerceStr(o.roleKmr) ?? coerceStr(o.role_kmr),
    bioCkb: coerceStr(o.bioCkb) ?? coerceStr(o.bio_ckb),
    bioKmr: coerceStr(o.bioKmr) ?? coerceStr(o.bio_kmr),
    office: coerceStr(o.office),
    imageUrl: coerceStr(o.imageUrl) ?? coerceStr(o.image_url),
    displayOrder: coerceNum(o.displayOrder) ?? coerceNum(o.display_order) ?? undefined,
    active: coerceBool(o.active, true),
  }
}

export function normalizeAboutPartner(raw: unknown): AboutPartnerDto {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    id: coerceNum(o.id) ?? undefined,
    nameCkb: coerceStr(o.nameCkb) ?? coerceStr(o.name_ckb),
    nameKmr: coerceStr(o.nameKmr) ?? coerceStr(o.name_kmr),
    descriptionCkb:
      coerceStr(o.descriptionCkb) ?? coerceStr(o.description_ckb),
    descriptionKmr:
      coerceStr(o.descriptionKmr) ?? coerceStr(o.description_kmr),
    logoUrl: coerceStr(o.logoUrl) ?? coerceStr(o.logo_url),
    websiteUrl: coerceStr(o.websiteUrl) ?? coerceStr(o.website_url),
    displayOrder: coerceNum(o.displayOrder) ?? coerceNum(o.display_order) ?? undefined,
    active: coerceBool(o.active, true),
  }
}

export function normalizeAboutPage(raw: unknown): AboutPage {
  const unwrapped = unwrapApiData<unknown>(raw)
  const o = (unwrapped && typeof unwrapped === "object"
    ? unwrapped
    : {}) as Record<string, unknown>

  const contentRaw =
    o.content ?? o.items ?? o.data ?? (Array.isArray(unwrapped) ? unwrapped : [])
  const content = Array.isArray(contentRaw)
    ? contentRaw.map(normalizeAboutDto)
    : []

  return {
    content,
    totalElements:
      coerceNum(o.totalElements) ?? coerceNum(o.total_elements) ?? content.length,
    totalPages: coerceNum(o.totalPages) ?? coerceNum(o.total_pages) ?? 1,
    number: coerceNum(o.number) ?? coerceNum(o.page) ?? 0,
    size: coerceNum(o.size) ?? content.length,
  }
}

/** Flat title for list/breadcrumb (CKB preferred). */
export function aboutDisplayTitle(dto: AboutDto): string {
  return (
    dto.ckbContent?.title?.trim() ||
    dto.kmrContent?.title?.trim() ||
    ""
  )
}
