/**
 * Normalize LiveTGTV playlist logos for Vega Desktop.
 * Match the official LiveTGTV provider's image treatment: resize with
 * contain-fit and add a neutral background so transparent logos remain visible.
 */
export function desktopLogoUrl(value: string, layout: "card" | "backdrop" = "card"): string {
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
    const size = layout === "backdrop"
      ? "&w=1280&h=720&fit=contain"
      : "&w=400&h=300&fit=contain";
    return "https://wsrv.nl/?url=" + encodeURIComponent(url.href) + size + "&bg=grey&cbg=grey";
  } catch {
    return "";
  }
}
