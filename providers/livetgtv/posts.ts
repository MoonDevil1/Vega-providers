import { Post, ProviderContext } from "../types";
import { LiveTgChannelRecord, getChannelPage } from "./api";
import { channelLink } from "./channels";
import { channelImage } from "./images";

export {
  getChannelIndex, getChannelPage, getChannelRecord, getChannelCategories, searchChannelIndex, resolveChannelRecords,
} from "./api";
export { parsePlaylist, parsePlaylistSummaries, decodeResponseText, playlistUrl } from "./channels";

const PAGE_SIZE = 10;
const SITE_CHANNELS_URL = "https://livetvbytg.lovable.app/api/public/channels";
const logoCache = new WeakMap<ProviderContext, { time: number; logos: Map<string, string> }>();
const logoPending = new WeakMap<ProviderContext, Promise<Map<string, string>>>();

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

async function getSiteLogos(context: ProviderContext): Promise<Map<string, string>> {
  const cached = logoCache.get(context);
  if (cached && Date.now() - cached.time < 5 * 60 * 1000) return cached.logos;
  const pending = logoPending.get(context);
  if (pending) return pending;

  const request = (async () => {
    try {
      const response = await context.axios.get(SITE_CHANNELS_URL, {
        headers: { ...context.commonHeaders, Accept: "application/json" },
        timeout: 12000,
      });
      const payload = response.data;
      const channels = Array.isArray(payload) ? payload : payload?.channels;
      const logos = new Map<string, string>();
      if (Array.isArray(channels)) {
        for (const item of channels) {
          const name = String(item?.name || "").trim();
          const logo = String(item?.logo || "").trim();
          if (name && (logo.startsWith("https://") || logo.startsWith("http://"))) logos.set(normalize(name), logo);
        }
      }
      logoCache.set(context, { time: Date.now(), logos });
      return logos;
    } catch {
      return cached?.logos || new Map<string, string>();
    } finally {
      logoPending.delete(context);
    }
  })();
  logoPending.set(context, request);
  return request;
}

async function toPosts(items: LiveTgChannelRecord[], context: ProviderContext): Promise<Post[]> {
  const logos = await getSiteLogos(context);
  return items.map((channel) => {
    const siteLogo = logos.get(normalize(channel.name));
    return {
      title: channel.name,
      link: channelLink(channel.id),
      image: channelImage(siteLogo || channel.logo, "card"),
      aspectRatio: 4 / 3,
      tag: channel.categories.join(" • ") || channel.category || channel.language || "Live TV",
      cornerTag: "LIVE",
    };
  });
}

function filterValue(filter?: string): { kind: "category" | "language"; value: string } | undefined {
  if (!filter || filter === "all" || filter === "All Channels") return undefined;
  const separator = filter.indexOf(":");
  if (separator < 0) return { kind: "category", value: filter.trim() };
  const kind = filter.slice(0, separator).toLowerCase();
  let value = filter.slice(separator + 1);
  try { value = decodeURIComponent(value); } catch { /* Keep raw value. */ }
  return value.trim() ? { kind: kind === "language" ? "language" : "category", value: value.trim() } : undefined;
}

export async function getPosts({ filter, page = 1, providerContext }: {
  filter?: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const selected = filterValue(filter);
  const result = await getChannelPage(providerContext, {
    ...(selected ? selected.kind === "language" ? { language: selected.value } : { category: selected.value } : {}),
    page,
    pageSize: PAGE_SIZE,
  });
  return toPosts(result.items, providerContext);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const result = await getChannelPage(providerContext, { search: searchQuery, page, pageSize: PAGE_SIZE });
  return toPosts(result.items, providerContext);
}
