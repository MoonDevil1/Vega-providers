const FALLBACK_CHANNEL_IMAGE = "https://www.jio.com/favicon.ico";

export function channelImage(image?: string | null): string {
  const value = String(image || "").trim();
  return /^https?:\/\//i.test(value) ? value : FALLBACK_CHANNEL_IMAGE;
}
