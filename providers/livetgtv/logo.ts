/**
 * Normalize LiveTGTV playlist logos for Vega Desktop.
 *
 * Desktop's card image loader is more reliable with an HTTPS image URL.
 * wsrv.nl accepts the complete source URL (including its scheme) in its
 * url parameter, which also lets it fetch HTTPS-only image hosts correctly.
 */
export function desktopLogoUrl(value: string): string {
  const raw = String(value || "")
    .trim()
    .replace(/&amp;/gi, "&")
    .split(String.fromCharCode(92) + "_")
    .join("_");

  if (!raw) return "";
  if (raw.toLowerCase().startsWith("data:image/")) return raw;

  try {
    const url = new URL(raw, "https://livetgtv.lovable.app/");
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return "https://wsrv.nl/?url=" + encodeURIComponent(url.href);
  } catch {
    return "";
  }
}
