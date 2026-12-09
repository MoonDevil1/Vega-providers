const fallbackLogoUrl = "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg";

/**
 * Use the exact artwork URL supplied by LiveTGTV's public channel catalogue.
 * Do not route channel logos through a third-party image proxy: Vega should
 * load the same channel image source that the LiveTGTV website exposes.
 */
export function desktopLogoUrl(
  value: string,
  _layout: "card" | "poster" | "backdrop" = "card",
): string {
  const raw = String(value || "")
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/\\_/g, "_");

  try {
    const url = new URL(raw || fallbackLogoUrl, "https://livetgtv.lovable.app/");
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {
    // Use the bundled channel placeholder when the site supplies no valid URL.
  }
  return fallbackLogoUrl;
}
