"use client"

import {
  useMutation,
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import type { AboutWritePayload } from "@/lib/about-form-data"
import { aboutKeys } from "@/lib/about-query-keys"
import {
  createAboutPartner,
  createAboutTeamMember,
  createAbout,
  deleteAboutPartner,
  deleteAboutTeamMember,
  deleteAbout,
  getAboutPartners,
  getAboutTeamMembers,
  getAboutById,
  getAboutList,
  getAboutRichDraft,
  getAboutRichVersion,
  getAboutRichVersions,
  discardAboutRichDraft,
  publishAboutRichDraft,
  reorderAboutPartners,
  reorderAboutTeamMembers,
  restoreAboutRichVersion,
  unpublishAboutRich,
  updateAboutPartner,
  updateAboutTeamMember,
  updateAbout,
} from "@/services/aboutService"
import type { AboutDto, AboutPage, AboutRichDraft } from "@/types/about"
import type { AboutListQueryKeyParts } from "@/lib/about-query-keys"

export function useAboutListQuery(params: AboutListQueryKeyParts) {
  return useQuery({
    queryKey: aboutKeys.list(params),
    queryFn: () => getAboutList(params.page, params.size),
    staleTime: 1000 * 60 * 2,
    placeholderData: keepPreviousData,
  })
}

function findInListCaches(
  id: number,
  queryClient: ReturnType<typeof useQueryClient>,
): AboutDto | null {
  const listQueries = queryClient.getQueriesData<AboutPage>({
    queryKey: aboutKeys.lists(),
  })
  for (const [, page] of listQueries) {
    const hit = page?.content?.find((a) => a.id === id)
    if (hit) return hit
  }
  return null
}

/**
 * Deliberately never answers from `queryClient.getQueryData(detail(id))`.
 *
 * Reading the cache inside the query function made the query unrefetchable:
 * `invalidateQueries`, `refetch()` and a remount all re-ran this and got the
 * same stale object back, so a record edited or emptied on the server kept
 * rendering its old values — deleted stats and cleared fields included. The
 * cache is react-query's job; this function's job is to go and ask.
 */
async function resolveAboutDetail(
  id: number,
  queryClient: ReturnType<typeof useQueryClient>,
): Promise<AboutDto | null> {
  try {
    const fromApi = await getAboutById(id)
    if (fromApi) return fromApi
  } catch {
    /* detail endpoint may 500 — fall through to list cache / list fetch */
  }

  const fromListCache = findInListCaches(id, queryClient)
  if (fromListCache) return fromListCache

  try {
    const page = await getAboutList(0, 500)
    return page.content.find((a) => a.id === id) ?? null
  } catch {
    return null
  }
}

export function useAboutDetailQuery(id: number) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: aboutKeys.detail(id),
    queryFn: () => resolveAboutDetail(id, queryClient),
    enabled: id > 0,
    staleTime: 1000 * 60 * 2,
  })
}

export function useCreateAbout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createAbout,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.lists() })
      if (data.id) {
        queryClient.setQueryData(aboutKeys.detail(data.id), data)
      }
    },
  })
}

export function useUpdateAbout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: AboutWritePayload }) =>
      updateAbout(id, payload),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.lists() })
      if (data.id) {
        queryClient.setQueryData(aboutKeys.detail(data.id), data)
      }
    },
  })
}

export function useDeleteAboutMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteAbout,
    onSuccess: (_data, id) => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.lists() })
      queryClient.removeQueries({ queryKey: aboutKeys.detail(id) })
    },
  })
}

// ─── Rich page version history ───────────────────────────────────────────────

export function useAboutRichVersions(id: number, enabled = true) {
  return useQuery({
    queryKey: aboutKeys.versions(id),
    queryFn: () => getAboutRichVersions(id),
    enabled: enabled && id > 0,
    staleTime: 1000 * 30,
  })
}

export function useAboutRichVersion(
  id: number,
  versionId: number | null,
  enabled = true,
) {
  return useQuery({
    queryKey: aboutKeys.version(id, versionId),
    queryFn: () => getAboutRichVersion(id, versionId as number),
    enabled: enabled && id > 0 && versionId != null,
  })
}

export function useRestoreAboutRichVersion(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (versionId: number) => restoreAboutRichVersion(id, versionId),
    onSuccess: (draft) => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.versions(id) })
      queryClient.setQueryData(aboutKeys.draft(id), draft)
    },
  })
}

// ─── Rich page draft ─────────────────────────────────────────────────────────

/** Always fetched fresh: the designer seeds its editors from it once. */
export function useAboutRichDraft(id: number, enabled = true) {
  return useQuery({
    queryKey: aboutKeys.draft(id),
    queryFn: () => getAboutRichDraft(id),
    enabled: enabled && id > 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
}

/** Publish / discard / unpublish: refresh the page list, history and draft. */
function useRichDraftAction<V>(id: number, fn: (v: V) => Promise<AboutRichDraft>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (draft) => {
      queryClient.setQueryData(aboutKeys.draft(id), draft)
      void queryClient.invalidateQueries({ queryKey: aboutKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: aboutKeys.versions(id) })
    },
  })
}

export const usePublishAboutRichDraft = (id: number) =>
  useRichDraftAction(id, (v: { baseRevision: number; lockSession?: string }) =>
    publishAboutRichDraft(id, v.baseRevision, v.lockSession),
  )

export const useDiscardAboutRichDraft = (id: number) =>
  useRichDraftAction(id, (v: { baseRevision: number; lockSession?: string }) =>
    discardAboutRichDraft(id, v.baseRevision, v.lockSession),
  )

export const useUnpublishAboutRich = (id: number) =>
  useRichDraftAction(id, () => unpublishAboutRich(id))

export function useAboutTeamMembersQuery() {
  return useQuery({
    queryKey: aboutKeys.team(),
    queryFn: getAboutTeamMembers,
    staleTime: 1000 * 60 * 2,
  })
}

export function useCreateAboutTeamMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createAboutTeamMember,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.team() })
    },
  })
}

export function useUpdateAboutTeamMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Parameters<typeof updateAboutTeamMember>[1] }) =>
      updateAboutTeamMember(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.team() })
    },
  })
}

export function useDeleteAboutTeamMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteAboutTeamMember,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.team() })
    },
  })
}

/**
 * Drag/number reorder for the team list. Takes the reordered DTOs — the
 * service replays each changed row as a full-payload PUT (the update route
 * is a full replace, so omitting fields would blank them).
 */
export function useReorderAboutTeamMembers() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: reorderAboutTeamMembers,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.team() })
    },
  })
}

export function useAboutPartnersQuery() {
  return useQuery({
    queryKey: aboutKeys.partners(),
    queryFn: getAboutPartners,
    staleTime: 1000 * 60 * 2,
  })
}

export function useCreateAboutPartner() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createAboutPartner,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.partners() })
    },
  })
}

export function useUpdateAboutPartner() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Parameters<typeof updateAboutPartner>[1] }) =>
      updateAboutPartner(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.partners() })
    },
  })
}

export function useDeleteAboutPartner() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteAboutPartner,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.partners() })
    },
  })
}

export function useReorderAboutPartners() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: reorderAboutPartners,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: aboutKeys.partners() })
    },
  })
}
