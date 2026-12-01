import { formatStandardDateTime } from "@/lib/intl-ckb"

/**
 * Backend timestamps are "yyyy-MM-dd HH:mm:ss" on the server's clock, which
 * runs in UTC — parsed as UTC so the admin sees their own local time.
 */
export function serverTime(value: string | null | undefined): Date | null {
  if (!value) return null
  const d = new Date(`${value.trim().replace(" ", "T")}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** DD/MM/YYYY HH:mm (the dashboard's standard), or "—". */
export function formatServerTime(value: string | null | undefined): string {
  const d = serverTime(value)
  return d ? formatStandardDateTime(d) : "—"
}

/** HH:mm for a status line. */
export function formatServerClock(value: string | null | undefined): string {
  const d = serverTime(value)
  if (!d) return ""
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
