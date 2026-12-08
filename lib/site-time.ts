/**
 * The site's own clock (scheduled publishing, opening hours). KHI is in the
 * Kurdistan Region of Iraq: UTC+3 all year, no daylight saving. The server
 * stores UTC; the admin picks and reads times in this zone, whatever their
 * computer's own zone is.
 */
export const SITE_TIMEZONE = "Asia/Baghdad"

const partsOf = (date: Date, timeZone: string) => {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
  const o: Record<string, string> = {}
  for (const p of f.formatToParts(date)) o[p.type] = p.value
  return o
}

/** Milliseconds the zone is ahead of UTC at that instant. */
function zoneOffsetMs(at: Date, timeZone: string): number {
  const p = partsOf(at, timeZone)
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return asUtc - Math.floor(at.getTime() / 1000) * 1000
}

/** "2026-12-05T09:00" read as site time → ISO instant ("…Z"), or null when it is not a date. */
export function siteInputToIso(local: string, timeZone = SITE_TIMEZONE): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim())
  if (!m) return null
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  // Two passes settle the offset even next to a clock change.
  let guess = wall - zoneOffsetMs(new Date(wall), timeZone)
  guess = wall - zoneOffsetMs(new Date(guess), timeZone)
  const d = new Date(guess)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** ISO instant → "2026-12-05T09:00" in site time (the value of a datetime-local input). */
export function isoToSiteInput(iso: string, timeZone = SITE_TIMEZONE): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const p = partsOf(d, timeZone)
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** "DD/MM/YYYY HH:mm" in site time. */
export function formatSiteTime(iso: string | null | undefined, timeZone = SITE_TIMEZONE): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  const p = partsOf(d, timeZone)
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

/** The current moment as a datetime-local value in site time (for `min`). */
export const nowSiteInput = (timeZone = SITE_TIMEZONE) => isoToSiteInput(new Date().toISOString(), timeZone)
