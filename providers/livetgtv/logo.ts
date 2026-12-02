export const siteLogoUrl = "https://wsrv.nl/?url=https%3A%2F%2Flivetgtv.lovable.app%2Ffavicon.ico&w=512&h=512&fit=contain&output=png";

/**
 * Use original channel artwork URLs whenever possible. Some desktop image
 * decoders fail on SVG, so only SVG endpoints are normalized to PNG.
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

  if (!raw) return siteLogoUrl;
  if (raw.toLowerCase().startsWith("data:image/")) return raw;

  try {
    const url = new URL(raw, "https://livetgtv.lovable.app/");
    if (url.protocol !== "http:" && url.protocol !== "https:") return siteLogoUrl;

    const isSvg = /\.svg(?:$|[?#])/i.test(url.href) ||
      url.pathname.includes("/api/public/ls-image/");
    if (!isSvg) return url.href;

    const size = layout === "poster"
      ? "&w=300&h=450&fit=contain"
      : layout === "backdrop"
        ? "&w=1280&h=720&fit=contain"
        : "&w=400&h=300&fit=contain";
    return "https://wsrv.nl/?url=" + encodeURIComponent(url.href) +
      size + "&bg=grey&cbg=grey&output=png";
  } catch {
    return siteLogoUrl;
  }
}
