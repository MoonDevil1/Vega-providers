const fallbackLogoUrl = "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg";

/**
 * Match Vega's reference provider image pipeline: normalize every channel
 * logo through wsrv.nl so transparent PNG/SVG/WebP artwork is delivered in a
 * predictable raster format to both Android and Windows WebView surfaces.
 */
export function desktopLogoUrl(
  value: string,
  layout: "card" | "poster" | "backdrop" = "card",
): string {
  const raw = String(value || "")
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/\\_/g, "_");

  if (!raw) return fallbackLogoUrl;

  try {
    const url = new URL(raw, "https://livetgtv.lovable.app/");
    if (url.protocol !== "http:" && url.protocol !== "https:") return fallbackLogoUrl;
    if (url.hostname.toLowerCase() === "wsrv.nl") return url.href;

    const size = layout === "poster"
      ? "w=300&h=450"
      : layout === "backdrop"
        ? "w=1280&h=720"
        : "w=400&h=300";

    return "https://wsrv.nl/?url=" + encodeURIComponent(url.href) +
      "&" + size + "&fit=contain&bg=grey&cbg=grey&output=png";
  } catch {
    return fallbackLogoUrl;
  }
}
