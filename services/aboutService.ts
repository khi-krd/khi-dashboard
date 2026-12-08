import api from "@/lib/axios"
import type { AboutWritePayload } from "@/lib/about-form-data"
import {
  normalizeAboutPartner,
  normalizeAboutTeamMember,
  normalizeAboutDto,
  normalizeAboutPage,
  normalizeAboutEditLock,
  normalizeAboutPreviewLink,
  normalizeAboutRichDraft,
  unwrapApiData,
} from "@/lib/about-normalize"
import type {
  AboutDto,
  AboutPage,
  AboutPartnerDto,
  AboutEditLock,
  AboutPreviewLink,
  AboutRichDraft,
  AboutRichDraftSave,
  AboutRichVersionDetail,
  AboutRichVersionSummary,
  AboutTeamMemberDto,
} from "@/types/about"
import type { FeaturedPayload } from "@/types/featured"

const BASE = "/api/v1/about"

export async function getAboutList(
  page: number,
  size: number,
): Promise<AboutPage> {
  const { data } = await api.get<unknown>(BASE, { params: { page, size } })
  return normalizeAboutPage(data)
}

export async function getAboutById(id: number): Promise<AboutDto | null> {
  try {
    const { data } = await api.get<unknown>(`${BASE}/${id}`)
    const dto = normalizeAboutDto(unwrapApiData(data))
    return dto.id ? dto : null
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status
    if (status === 404 || status === 405) return null
    throw err
  }
}

export async function createAbout(payload: AboutWritePayload): Promise<AboutDto> {
  const { data } = await api.post<unknown>(BASE, payload, {
    headers: { "Content-Type": "application/json" },
  })
  return normalizeAboutDto(unwrapApiData(data))
}

export async function updateAbout(
  id: number,
  payload: AboutWritePayload,
): Promise<AboutDto> {
  const { data } = await api.put<unknown>(`${BASE}/${id}`, payload, {
    headers: { "Content-Type": "application/json" },
  })
  return normalizeAboutDto(unwrapApiData(data))
}

export async function deleteAbout(id: number): Promise<void> {
  await api.delete(`${BASE}/${id}`)
}

/**
 * `204 No Content`. The only writer of `featured` / `featuredOrder` /
 * `featureImageUrl` — the About PUT is a full-replace save and ignores them.
 *
 * Rejects with `400` when `featureImageUrl` is blank on the record and none is
 * sent: About has no cover to fall back on, so the slide would silently never
 * render (`details.reason` carries the explanation).
 */
export async function patchAboutFeatured(
  id: number,
  payload: FeaturedPayload,
): Promise<void> {
  await api.patch(`${BASE}/${id}/featured`, payload)
}

const FEATURED_ABOUT_SCAN_SIZE = 200

/**
 * About has no `GET /featured` route of its own, so the featured set is read by
 * scanning the list. The global slide cap keeps the real count in single
 * digits, and About pages number a handful, so one page covers it.
 */
export async function getFeaturedAboutPages(): Promise<AboutDto[]> {
  const page = await getAboutList(0, FEATURED_ABOUT_SCAN_SIZE)
  return page.content.filter((dto) => dto.featured && dto.id != null)
}

// ─── Rich page version history ───────────────────────────────────────────────
// Admin-only routes (SecurityConfig pins them before the public GET matcher).

export async function getAboutRichVersions(
  id: number,
): Promise<AboutRichVersionSummary[]> {
  const { data } = await api.get<unknown>(`${BASE}/${id}/rich-versions`)
  const list = unwrapApiData<unknown>(data)
  return Array.isArray(list) ? (list as AboutRichVersionSummary[]) : []
}

export async function getAboutRichVersion(
  id: number,
  versionId: number,
): Promise<AboutRichVersionDetail> {
  const { data } = await api.get<unknown>(
    `${BASE}/${id}/rich-versions/${versionId}`,
  )
  return unwrapApiData<AboutRichVersionDetail>(data)
}

/**
 * Restoring copies the snapshot into the DRAFT and records a new RESTORE
 * version — history is append-only and the website does not change until
 * the draft is published. Returns the new draft (the caller re-seeds the
 * editors from it).
 */
export async function restoreAboutRichVersion(
  id: number,
  versionId: number,
): Promise<AboutRichDraft> {
  const { data } = await api.post<unknown>(
    `${BASE}/${id}/rich-versions/${versionId}/restore`,
  )
  return normalizeAboutRichDraft(unwrapApiData(data))
}

// ─── Rich page draft ─────────────────────────────────────────────────────────
// Admin-only routes. Visitors only ever see what publishAboutRichDraft copied.

export async function getAboutRichDraft(id: number): Promise<AboutRichDraft> {
  const { data } = await api.get<unknown>(`${BASE}/${id}/rich-draft`)
  return normalizeAboutRichDraft(unwrapApiData(data))
}

/** Autosave / "Save draft". 409 when `baseRevision` is no longer the latest. */
export async function saveAboutRichDraft(
  id: number,
  body: AboutRichDraftSave,
): Promise<AboutRichDraft> {
  const { data } = await api.put<unknown>(`${BASE}/${id}/rich-draft`, body)
  return normalizeAboutRichDraft(unwrapApiData(data))
}

export async function publishAboutRichDraft(
  id: number,
  baseRevision: number,
  lockSession?: string,
): Promise<AboutRichDraft> {
  const { data } = await api.post<unknown>(`${BASE}/${id}/rich-draft/publish`, { baseRevision, lockSession })
  return normalizeAboutRichDraft(unwrapApiData(data))
}

/** Resets the draft to the published page; the old draft stays in the history. */
export async function discardAboutRichDraft(
  id: number,
  baseRevision: number,
  lockSession?: string,
): Promise<AboutRichDraft> {
  const { data } = await api.post<unknown>(`${BASE}/${id}/rich-draft/discard`, { baseRevision, lockSession })
  return normalizeAboutRichDraft(unwrapApiData(data))
}

// ── Scheduled publishing, secret preview link, editing lock (§16.8) ──────────

/** Publish the stored draft at `at` (ISO instant); `null` cancels the schedule. */
export async function scheduleAboutRich(id: number, at: string | null): Promise<AboutRichDraft> {
  const { data } = await api.put<unknown>(`${BASE}/${id}/rich-schedule`, { at })
  return normalizeAboutRichDraft(unwrapApiData(data))
}

/** A new secret link for the draft; any earlier one stops working. The token is returned once. */
export async function createAboutPreviewLink(id: number, hours: number): Promise<AboutPreviewLink> {
  const { data } = await api.post<unknown>(`${BASE}/${id}/rich-preview`, { hours })
  return normalizeAboutPreviewLink(unwrapApiData(data))
}

export async function cancelAboutPreviewLink(id: number): Promise<AboutRichDraft> {
  const { data } = await api.delete<unknown>(`${BASE}/${id}/rich-preview`)
  return normalizeAboutRichDraft(unwrapApiData(data))
}

/** Take the editing lock; refused (mine = false) while another admin holds it unless `takeover`. */
export async function acquireAboutLock(id: number, session: string, takeover = false): Promise<AboutEditLock> {
  const { data } = await api.post<unknown>(`${BASE}/${id}/rich-lock`, { session, takeover })
  return normalizeAboutEditLock(unwrapApiData(data))
}

export async function heartbeatAboutLock(id: number, session: string): Promise<AboutEditLock> {
  const { data } = await api.put<unknown>(`${BASE}/${id}/rich-lock`, { session })
  return normalizeAboutEditLock(unwrapApiData(data))
}

export async function releaseAboutLock(id: number, session: string): Promise<void> {
  await api.post(`${BASE}/${id}/rich-lock/release`, { session })
}

export async function unpublishAboutRich(id: number): Promise<AboutRichDraft> {
  const { data } = await api.post<unknown>(`${BASE}/${id}/rich-unpublish`)
  return normalizeAboutRichDraft(unwrapApiData(data))
}

type AboutTeamPayload = {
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

type AboutPartnerPayload = {
  nameCkb?: string | null
  nameKmr?: string | null
  descriptionCkb?: string | null
  descriptionKmr?: string | null
  logoUrl?: string | null
  websiteUrl?: string | null
  displayOrder?: number
  active?: boolean
}

export async function getAboutTeamMembers(): Promise<AboutTeamMemberDto[]> {
  const { data } = await api.get<unknown>(`${BASE}/team`)
  const unwrapped = unwrapApiData<unknown>(data)
  if (!Array.isArray(unwrapped)) return []
  return unwrapped.map(normalizeAboutTeamMember)
}

export async function createAboutTeamMember(
  payload: AboutTeamPayload,
): Promise<AboutTeamMemberDto> {
  const { data } = await api.post<unknown>(`${BASE}/team`, payload, {
    headers: { "Content-Type": "application/json" },
  })
  return normalizeAboutTeamMember(unwrapApiData(data))
}

export async function updateAboutTeamMember(
  id: number,
  payload: AboutTeamPayload,
): Promise<AboutTeamMemberDto> {
  const { data } = await api.put<unknown>(`${BASE}/team/${id}`, payload, {
    headers: { "Content-Type": "application/json" },
  })
  return normalizeAboutTeamMember(unwrapApiData(data))
}

export async function deleteAboutTeamMember(id: number): Promise<void> {
  await api.delete(`${BASE}/team/${id}`)
}

/**
 * Persists a drag/number reorder. There is no batch `/order` route for team
 * members, and `PUT /team/{id}` is a full replace — so every record rides
 * along whole with only `displayOrder` changed to its new index, or omitted
 * fields would blank. Only rows whose order actually moved are written.
 */
export async function reorderAboutTeamMembers(
  orderedMembers: AboutTeamMemberDto[],
): Promise<void> {
  await Promise.all(
    orderedMembers.map((member, index) => {
      if (member.id == null || (member.displayOrder ?? 0) === index) {
        return Promise.resolve()
      }
      return updateAboutTeamMember(member.id, {
        nameCkb: member.nameCkb,
        nameKmr: member.nameKmr,
        roleCkb: member.roleCkb,
        roleKmr: member.roleKmr,
        bioCkb: member.bioCkb,
        bioKmr: member.bioKmr,
        office: member.office,
        memberType: member.memberType,
        imageUrl: member.imageUrl,
        displayOrder: index,
        active: member.active ?? true,
      })
    }),
  )
}

export async function getAboutPartners(): Promise<AboutPartnerDto[]> {
  const { data } = await api.get<unknown>(`${BASE}/partners`)
  const unwrapped = unwrapApiData<unknown>(data)
  if (!Array.isArray(unwrapped)) return []
  return unwrapped.map(normalizeAboutPartner)
}

export async function createAboutPartner(
  payload: AboutPartnerPayload,
): Promise<AboutPartnerDto> {
  const { data } = await api.post<unknown>(`${BASE}/partners`, payload, {
    headers: { "Content-Type": "application/json" },
  })
  return normalizeAboutPartner(unwrapApiData(data))
}

export async function updateAboutPartner(
  id: number,
  payload: AboutPartnerPayload,
): Promise<AboutPartnerDto> {
  const { data } = await api.put<unknown>(`${BASE}/partners/${id}`, payload, {
    headers: { "Content-Type": "application/json" },
  })
  return normalizeAboutPartner(unwrapApiData(data))
}

export async function deleteAboutPartner(id: number): Promise<void> {
  await api.delete(`${BASE}/partners/${id}`)
}

/**
 * Same contract as {@link reorderAboutTeamMembers} — the partner update is a
 * full replace too, so each row is resent whole with its new `displayOrder`.
 */
export async function reorderAboutPartners(
  orderedPartners: AboutPartnerDto[],
): Promise<void> {
  await Promise.all(
    orderedPartners.map((partner, index) => {
      if (partner.id == null || (partner.displayOrder ?? 0) === index) {
        return Promise.resolve()
      }
      return updateAboutPartner(partner.id, {
        nameCkb: partner.nameCkb,
        nameKmr: partner.nameKmr,
        descriptionCkb: partner.descriptionCkb,
        descriptionKmr: partner.descriptionKmr,
        logoUrl: partner.logoUrl,
        websiteUrl: partner.websiteUrl,
        displayOrder: index,
        active: partner.active ?? true,
      })
    }),
  )
}
