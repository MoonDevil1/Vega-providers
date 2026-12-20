import { Post, ProviderContext } from "../types";
import { SiteChannel, channelLink, getSiteChannelPage } from "./channels";

const PAGE_SIZE = 10;

function toPost(channel: SiteChannel): Post {
  return {
    title: channel.title,
    link: channelLink(channel.id),
    image: channel.logo,
    aspectRatio: 4 / 3,
    tag: [channel.category, channel.language].filter(Boolean).join(" • ") || "Live TV",
    cornerTag: "LIVE",
  };
}

function categoryFromFilter(filter?: string): string | undefined {
  if (!filter || filter === "all" || filter === "All Channels") return undefined;
  const value = filter.startsWith("category:") ? filter.slice("category:".length) : filter;
  try { return decodeURIComponent(value).trim(); } catch { return value.trim(); }
}

export async function getPosts({ filter, page = 1, providerContext, signal }: {
  filter?: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const result = await getSiteChannelPage(providerContext, {
    category: categoryFromFilter(filter),
    page,
    pageSize: PAGE_SIZE,
  }, signal);
  return result.items.map(toPost);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const result = await getSiteChannelPage(providerContext, {
    search: searchQuery,
    page,
    pageSize: PAGE_SIZE,
  }, signal);
  return result.items.map(toPost);
}

export { getSiteChannels, getSiteChannelPage, parseSiteMetadataPlaylist, DEFAULT_PLAYLIST_URL, PLAYLIST_SETTING_KEY } from "./channels";
