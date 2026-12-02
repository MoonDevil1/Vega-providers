/**
 * Normalize LiveTGTV artwork for Vega Desktop.
 * The API can return SVG artwork; forcing PNG makes the image response
 * consistent for Electron and native image decoders.
 */
export function desktopLogoUrl(
  value: string,
  layout: "card" | "poster" | "backdrop" = "card",
): string {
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
    const size = layout === "poster"
      ? "&w=300&h=450&fit=contain"
      : layout === "backdrop"
        ? "&w=1280&h=720&fit=contain"
        : "&w=400&h=300&fit=contain";
    return "https://wsrv.nl/?url=" + encodeURIComponent(url.href) +
      size + "&bg=grey&cbg=grey&output=png";
  } catch {
    return "";
  }
}
