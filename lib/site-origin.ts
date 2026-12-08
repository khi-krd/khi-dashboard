/** The public site's origin: configured at build time, else this host on the default HTTPS port. */
export function siteOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "")
  if (configured) return configured
  if (typeof window === "undefined") return ""
  return `${window.location.protocol}//${window.location.hostname}`
}
