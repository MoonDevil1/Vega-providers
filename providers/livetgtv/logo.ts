/**
 * Normalize LiveTGTV playlist logos for Vega Desktop.
 * The LiveTGTV API serves some live-event artwork as SVG. Force a PNG
 * response so Electron/native image decoders receive a consistent raster.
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
    return "https://wsrv.nl/?url=" + encodeURIComponent(url.href) + size + "&bg=grey&cbg=grey&output=png";
  } catch {
    return "";
  }
}
