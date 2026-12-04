const fallbackLogoUrl = "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg";

/** Keep the channel image URL published by LiveTGTV; do not proxy or transcode it. */
export function desktopLogoUrl(
  value: string,
  _layout: "card" | "poster" | "backdrop" = "card",
): string {
  const raw = String(value || "")
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/\\_/g, "_");

  if (!raw) return fallbackLogoUrl;

  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return fallbackLogoUrl;
    if (url.protocol === "http:") url.protocol = "https:";
    return url.href;
  } catch {
    return fallbackLogoUrl;
  }
}
