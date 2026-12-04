import { ProviderContext } from "../types";

export const publicApiBase = "https://livetgtv.lovable.app/api/public";
export const publicChannelsUrl = publicApiBase + "/channels";
export const publicChannelUrl = (id: string): string =>
  publicChannelsUrl + "/" + encodeURIComponent(id);

const ARTWORK_CACHE_MS = 5 * 60 * 1000;
type ArtworkCache = { time: number; images: Map<string, string> };
const artworkCache = new WeakMap<ProviderContext, ArtworkCache>();
const artworkRequests = new WeakMap<ProviderContext, Promise<Map<string, string>>>();

export function normalizePublicChannelName(value: string): string {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0080-\uFFFF]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function absoluteLogo(value: unknown): string {
  const raw = String(value || "").trim().replace(/&amp;/gi, "&");
  if (!raw) return "";
  try {
    const url = new URL(raw, "https://livetgtv.lovable.app/");
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.href;
  } catch {
    return "";
  }
}

function logoScore(value: string): number {
  try {
    const host = new URL(value).hostname.toLowerCase();
    if (host === "livetgtv.lovable.app") return 3;
    if (host === "jiotvimages.cdn.jio.com") return 2;
    return 1;
  } catch {
    return 0;
  }
}

function parseJson(value: unknown): any {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/**
 * The website catalogue contains its preferred artwork URLs, including its
 * own /api/public/ls-image paths for live events. Match by display name and
 * retain the M3U logo whenever the public index has no exact match.
 */
export async function officialArtworkMap(
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Map<string, string>> {
  const cached = artworkCache.get(providerContext);
  if (cached && Date.now() - cached.time < ARTWORK_CACHE_MS) return cached.images;

  const pending = artworkRequests.get(providerContext);
  if (pending) return pending;

  const request = (async () => {
    const images = new Map<string, string>();
    try {
      const response = await providerContext.axios.get(publicChannelsUrl, {
        headers: {
          ...providerContext.commonHeaders,
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
        responseType: "json",
        timeout: 15000,
        ...(signal ? { signal } : {}),
      });
      const data = parseJson(response.data);
      const items = Array.isArray(data?.channels) ? data.channels : [];
      for (const item of items) {
        const name = normalizePublicChannelName(item?.name);
        const logo = absoluteLogo(item?.logo);
        if (!name || !logo) continue;
        const existing = images.get(name);
        if (!existing || logoScore(logo) > logoScore(existing)) {
          images.set(name, logo);
        }
      }
    } catch {
      // Artwork is an optional enhancement; the M3U logos remain the fallback.
    }

    artworkCache.set(providerContext, { time: Date.now(), images });
    return images;
  })();

  artworkRequests.set(providerContext, request);
  try {
    return await request;
  } finally {
    artworkRequests.delete(providerContext);
  }
}

export function officialLogoFor(
  title: string,
  fallback: string,
  images: Map<string, string>,
): string {
  return images.get(normalizePublicChannelName(title)) || fallback;
}
