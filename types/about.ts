export type Language = "CKB" | "KMR"

export type AboutContentDto = {
  title?: string | null
  subtitle?: string | null
  metaDescription?: string | null
  body?: string | null
  /** About page designer document (sanitized HTML). Shown on the website only while `richPublished`. */
  richBody?: string | null
}

export type AboutStatDto = {
  labelCkb?: string | null
  labelKmr?: string | null
  value?: string | null
}

export type AboutDto = {
  id?: number
  active: boolean
  slugCkb?: string | null
  slugKmr?: string | null
  founderNameCkb?: string | null
  founderNameKmr?: string | null
  founderBioCkb?: string | null
  founderBioKmr?: string | null
  founderImageUrl?: string | null
  heroVideoUrl?: string | null
  heroPosterUrl?: string | null
  ckbContent?: AboutContentDto | null
  kmrContent?: AboutContentDto | null
  stats?: AboutStatDto[]
  displayOrder?: number
  /** The website shows the rich documents instead of the old sections. */
  richPublished?: boolean
  /**
   * Read-only on this DTO. `POST` / `PUT /api/v1/about` are full-replace saves
   * and ignore these three, so sending them from the content form would wipe
   * the hero picture. `PATCH /api/v1/about/{id}/featured` is the only writer.
   */
  featured?: boolean
  featuredOrder?: number | null
  /**
   * The carousel slide's only possible image — About has no cover to fall back
   * on, which is why the backend rejects featuring a page while this is blank.
   */
  featureImageUrl?: string | null
  createdAt?: string
  updatedAt?: string
}

export type AboutTeamMemberDto = {
  id?: number
  nameCkb?: string | null
  nameKmr?: string | null
  roleCkb?: string | null
  roleKmr?: string | null
  bioCkb?: string | null
  bioKmr?: string | null
  office?: string | null
  memberType?: string | null
  imageUrl?: string | null
  displayOrder?: number
  active?: boolean
}

export type AboutPartnerDto = {
  id?: number
  nameCkb?: string | null
  nameKmr?: string | null
  descriptionCkb?: string | null
  descriptionKmr?: string | null
  logoUrl?: string | null
  websiteUrl?: string | null
  displayOrder?: number
  active?: boolean
}

export type AboutPage = {
  content: AboutDto[]
  totalElements: number
  totalPages: number
  number: number
  size: number
}

export type AboutRichVersionKind =
  | "SAVE"
  | "AUTOSAVE"
  | "PUBLISH"
  | "UNPUBLISH"
  | "RESTORE"
  | "DISCARD"
  | "BASELINE"

export type AboutRichVersionSummary = {
  id: number
  kind: AboutRichVersionKind
  richPublished: boolean
  createdBy: string | null
  createdAt: string | null
}

export type AboutRichVersionDetail = AboutRichVersionSummary & {
  richBodyCkb: string | null
  richBodyKmr: string | null
}

/** The designer's draft (admin only). Visitors see it only once published. */
export type AboutRichDraft = {
  richBodyCkb: string
  richBodyKmr: string
  /** Every write must name the revision it started from (409 otherwise). */
  revision: number
  updatedAt: string | null
  updatedBy: string | null
  richPublished: boolean
  publishedAt: string | null
  publishedBy: string | null
  /** The draft differs from what visitors see. */
  unpublishedChanges: boolean
  /** The version the request wrote, if any. */
  versionId: number | null
}

export type AboutRichDraftSave = {
  /** Omitted = keep that language's stored draft. */
  richBodyCkb?: string
  richBodyKmr?: string
  baseRevision: number
  /** "Save draft": always leaves a version. */
  checkpoint?: boolean
  /** After a conflict: replace the newer draft (it is kept as a version). */
  overwrite?: boolean
}
