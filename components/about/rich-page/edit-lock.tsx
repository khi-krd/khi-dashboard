"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { NS } from "@/components/about/about-strings"
import { Button } from "@/components/ui/button"
import api from "@/lib/axios"
import { acquireAboutLock, heartbeatAboutLock, releaseAboutLock } from "@/services/aboutService"
import { useAuthStore } from "@/store/auth.store"

const S = NS.richPage.lock

/** A designer window renews every 20s; the server frees a lock after three missed beats. */
const BEAT_MS = 20_000

export type LockPhase =
  /** Asking the server. */
  | "checking"
  /** This window holds the lock: editing is allowed. */
  | "mine"
  /** Another admin holds it: read-only until they leave or this window takes over. */
  | "other"
  /** This window had it but another admin took over: read-only. */
  | "lost"

export type EditLock = {
  phase: LockPhase
  holder: string | null
  session: string
  readOnly: boolean
  /** Take over from the holder (the caller confirms first). */
  takeOver: () => Promise<void>
  /** Ask again — used when the holder may have left. */
  retry: () => Promise<boolean>
  /** The server refused a write because `holder` has the lock: go read-only. */
  loseTo: (holder: string) => void
}

const newSession = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Frees the lock while the page is closing (a plain request would be cancelled). */
function releaseOnUnload(aboutId: number, session: string) {
  const token = useAuthStore.getState().token
  try {
    void fetch(`${api.defaults.baseURL ?? ""}/api/v1/about/${aboutId}/rich-lock/release`, {
      method: "POST",
      keepalive: true,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ session }),
    })
  } catch {
    // The server frees a lock nobody renews anyway.
  }
}

/**
 * Editing lock (spec §16.8): one admin edits at a time. The designer asks for
 * the lock when it opens and renews it while it stays open. If the lock
 * service cannot be reached the designer stays editable — the revision check
 * (409) still stops overwrites.
 */
export function useEditLock(aboutId: number, enabled = true): EditLock {
  const [session] = useState(newSession)
  const [state, setState] = useState<{ phase: LockPhase; holder: string | null }>({
    phase: enabled ? "checking" : "mine",
    holder: null,
  })
  // Read by the heartbeat interval, which outlives a render.
  const phaseRef = useRef(state.phase)
  useEffect(() => {
    phaseRef.current = state.phase
  }, [state.phase])

  const apply = useCallback((lock: { mine: boolean; holder: string | null }, from: LockPhase) => {
    if (lock.mine) setState({ phase: "mine", holder: lock.holder })
    else setState({ phase: from === "mine" ? "lost" : "other", holder: lock.holder })
  }, [])

  useEffect(() => {
    if (!enabled || aboutId <= 0) return
    let alive = true
    acquireAboutLock(aboutId, session)
      .then((l) => alive && apply(l, "checking"))
      .catch(() => alive && setState({ phase: "mine", holder: null }))
    const beat = window.setInterval(() => {
      const phase = phaseRef.current
      if (phase === "mine") {
        heartbeatAboutLock(aboutId, session)
          .then((l) => alive && apply(l, "mine"))
          .catch(() => {
            // Offline for a moment: keep editing, the next beat tries again.
          })
      } else if (phase === "other") {
        // Still read-only: if the holder has left, say so (the banner offers to edit).
        acquireAboutLock(aboutId, session, false)
          .then((l) => alive && setState((s) => ({ phase: l.mine ? "mine" : "other", holder: l.holder ?? s.holder })))
          .catch(() => {})
      }
    }, BEAT_MS)
    const onUnload = () => releaseOnUnload(aboutId, session)
    window.addEventListener("pagehide", onUnload)
    return () => {
      alive = false
      window.clearInterval(beat)
      window.removeEventListener("pagehide", onUnload)
      void releaseAboutLock(aboutId, session).catch(() => {})
    }
  }, [aboutId, enabled, session, apply])

  const takeOver = useCallback(async () => {
    const l = await acquireAboutLock(aboutId, session, true)
    apply(l, "other")
  }, [aboutId, session, apply])

  const retry = useCallback(async () => {
    try {
      const l = await acquireAboutLock(aboutId, session, false)
      apply(l, "other")
      return l.mine
    } catch {
      return false
    }
  }, [aboutId, session, apply])

  const loseTo = useCallback((holder: string) => setState({ phase: "lost", holder }), [])

  return { phase: state.phase, holder: state.holder, session, readOnly: state.phase === "other" || state.phase === "lost", takeOver, retry, loseTo }
}

/** Banner shown while the designer is read-only. */
export function LockBanner({
  lock,
  onTakeOver,
  onRetry,
}: {
  lock: EditLock
  onTakeOver: () => void
  onRetry: () => void
}) {
  if (!lock.readOnly) return null
  const holder = lock.holder ?? "—"
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 border-b border-amber-500/40 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <span className="font-medium">{lock.phase === "lost" ? S.lost(holder) : S.editing(holder)}</span>
      <span className="text-xs opacity-80">{S.readOnlyHint}</span>
      <div className="ms-auto flex gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          {S.retry}
        </Button>
        <Button type="button" size="sm" onClick={onTakeOver}>
          {S.takeOver}
        </Button>
      </div>
    </div>
  )
}
