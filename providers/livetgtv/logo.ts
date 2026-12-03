/**
 * Keep original playlist artwork URLs whenever possible. SVG artwork is
 * converted to PNG for desktop image decoders that do not reliably render SVG.
 */
export function desktopLogoUrl(
  value: string,
  layout: "card" | "poster" | "backdrop" = "card",
): string {
  const raw = String(value || "")
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/\\_/g, "_");

  if (!raw) return "";
  if (raw.toLowerCase().startsWith("data:image/")) return raw;

  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";

    const isSvg = /\.svg(?:$|[?#])/i.test(url.href);
    if (!isSvg) return url.href;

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
