const fallbackLogoUrl = "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg";

/**
 * Keep raster logos on their original host. The website and mobile player use
 * the same public image URLs; proxying every logo through a third-party host
 * can make them fail in the Windows WebView. Only convert SVGs, which are not
 * decoded consistently by every Vega image surface.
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

    const isSvg = /\.svg(?:$|[?#])/i.test(url.pathname + url.search);
    if (!isSvg) return url.href;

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
