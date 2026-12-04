import { Channel } from "./playlist";
import { ProviderContext } from "../types";

export const websiteChannelsUrl = "https://livetgtv.lovable.app/api/public/channels";
const siteOrigin = "https://livetgtv.lovable.app";
const CACHE_MS = 5 * 60 * 1000;

type SiteChannel = { name?: unknown; logo?: unknown };
type LogoCache = { time: number; logos: Map<string, string | undefined> };

const logoCache = new WeakMap<ProviderContext, LogoCache>();
const logoRequests = new WeakMap<ProviderContext, Promise<Map<string, string | undefined>>>();

function normalizedName(value: string): string {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "");
}

function validLogo(value: unknown): string {
  const raw = String(value || "")
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/\\_/g, "_");
  if (!raw) return "";
  try {
    const url = new URL(raw, siteOrigin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (url.protocol === "http:") url.protocol = "https:";
    return url.href;
  } catch {
    return "";
  }
}

async function siteLogos(
  providerContext: ProviderContext,
): Promise<Map<string, string | undefined>> {
  const cached = logoCache.get(providerContext);
  if (cached && Date.now() - cached.time < CACHE_MS) return cached.logos;

  const pending = logoRequests.get(providerContext);
  if (pending) return pending;

  const request = (async () => {
    const response = await providerContext.axios.get(websiteChannelsUrl, {
      responseType: "json",
      headers: {
        ...providerContext.commonHeaders,
        Accept: "application/json",
      },
      timeout: 12000,
    });
    const channels = Array.isArray(response.data?.channels)
      ? response.data.channels as SiteChannel[]
      : [];
    const logos = new Map<string, string | undefined>();

    for (const channel of channels) {
      const name = typeof channel.name === "string" ? normalizedName(channel.name) : "";
      const logo = validLogo(channel.logo);
      if (!name || !logo) continue;
      if (logos.has(name)) logos.set(name, undefined);
      else logos.set(name, logo);
    }

    if (logos.size) logoCache.set(providerContext, { time: Date.now(), logos });
    return logos;
  })();

  logoRequests.set(providerContext, request);
  try {
    return await request;
  } finally {
    logoRequests.delete(providerContext);
  }
}

/**
 * Prefer the exact logo URL published by LiveTGTV's own channel directory.
 * Keep the playlist artwork untouched when the website has no unambiguous
 * same-name channel record, so unmatched channels remain available.
 */
export async function applyWebsiteLogos(
  items: Channel[],
  providerContext: ProviderContext,
): Promise<Channel[]> {
  try {
    const logos = await siteLogos(providerContext);
    return items.map((item) => {
      const logo = logos.get(normalizedName(item.title));
      return logo ? { ...item, image: logo } : item;
    });
  } catch {
    return items;
  }
}
