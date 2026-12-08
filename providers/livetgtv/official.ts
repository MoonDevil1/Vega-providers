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
  const raw = String(value || "");
  let normalized = raw;
  // QuickJS's provider VM does not implement String.prototype.normalize.
  // Keep matching functional there while retaining accent folding on runtimes
  // that provide Unicode normalization.
  try {
    if (typeof raw.normalize === "function") normalized = raw.normalize("NFKD");
  } catch {
    // Fall back to the original channel name in restricted JS runtimes.
  }
  return normalized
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

function qualityAlias(value: string): string {
  return value.replace(/\b(?:fhd|uhd|4k|hd|sd)\b/g, " ").trim().replace(/\s+/g, " ");
}

const fallbackSiteLogo =
  "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg";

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
 * use the bundled neutral fallback when the site has no matching logo.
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
    const aliases = new Map<string, Set<string>>();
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
        const alias = qualityAlias(name);
        if (alias) {
          const candidates = aliases.get(alias) || new Set<string>();
          candidates.add(logo);
          aliases.set(alias, candidates);
        }
      }
      // Only create a quality-less alias when it points to one unambiguous
      // website logo. Exact channel-name matches always take precedence.
      for (const [alias, candidates] of aliases) {
        if (candidates.size === 1) {
          images.set("alias:" + alias, Array.from(candidates)[0]);
        }
      }
    } catch {
      // Artwork is optional; never substitute playlist artwork for a site logo.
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
  images: Map<string, string>,
): string {
  const normalized = normalizePublicChannelName(title);
  return images.get(normalized) ||
    images.get("alias:" + qualityAlias(normalized)) ||
    fallbackSiteLogo;
}
