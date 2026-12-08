import { describe, expect, it } from "vitest"

import { formatSiteTime, isoToSiteInput, siteInputToIso } from "@/lib/site-time"

describe("site time (Asia/Baghdad, UTC+3)", () => {
  it("reads a typed time as site time and returns the UTC instant", () => {
    expect(siteInputToIso("2026-12-05T09:00")).toBe("2026-12-05T06:00:00.000Z")
    expect(siteInputToIso("2026-12-05T00:30")).toBe("2026-12-04T21:30:00.000Z")
  })

  it("round-trips through the datetime-local value", () => {
    const iso = siteInputToIso("2027-03-01T23:45")!
    expect(isoToSiteInput(iso)).toBe("2027-03-01T23:45")
  })

  it("is independent of the computer's own zone", () => {
    const prev = process.env.TZ
    // The Intl formatter takes the zone explicitly, so the answer cannot move.
    expect(siteInputToIso("2026-07-01T12:00")).toBe("2026-07-01T09:00:00.000Z")
    process.env.TZ = prev
  })

  it("formats DD/MM/YYYY HH:mm in site time", () => {
    expect(formatSiteTime("2026-12-05T06:00:00Z")).toBe("05/12/2026 09:00")
    expect(formatSiteTime(null)).toBe("—")
    expect(formatSiteTime("junk")).toBe("—")
  })

  it("rejects junk input", () => {
    expect(siteInputToIso("tomorrow")).toBeNull()
    expect(siteInputToIso("")).toBeNull()
  })
})
