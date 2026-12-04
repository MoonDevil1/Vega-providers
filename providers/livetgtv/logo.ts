const fallbackLogoUrl = "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg";

/**
 * Route playlist artwork through an image CDN that always returns PNG.
 * Vega Desktop's home cards and episode sidebar use ordinary HTTPS images;
 * some playlist logo hosts serve formats/headers that the WebView fails to decode.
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
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return fallbackLogoUrl;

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
