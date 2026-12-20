import { Post, ProviderContext } from "../types";
import { LiveTg2Channel, getChannelPage, channelLink } from "./channels";
export { channelId, parsePlaylistMetadata, parsePlaylistStreams, PLAYLIST_URL_SETTING_KEY, SITE_METADATA_PLAYLIST } from "./channels";

const PAGE_SIZE = 10;

function toPost(channel: LiveTg2Channel): Post {
  return {
    title: channel.name,
    link: channelLink(channel.id),
    // Use the artwork URL supplied by LiveTVByTG directly; avoid an extra image proxy hop.
    image: channel.logo,
    aspectRatio: 4 / 3,
    tag: channel.categories.join(" • ") || channel.category || channel.language || "Live TV",
    cornerTag: "LIVE",
  };
}

function categoryFromFilter(filter?: string): string {
  if (!filter || filter === "all" || filter === "All Channels") return "";
  const separator = filter.indexOf(":");
  return separator < 0 ? filter.trim() : decodeFilter(filter.slice(separator + 1));
}

function decodeFilter(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

export async function getPosts({ filter, page = 1, providerContext, signal }: {
  filter?: string;
  page?: number;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Post[]> {
  const result = await getChannelPage(
    providerContext,
    { category: categoryFromFilter(filter), page, pageSize: PAGE_SIZE },
    signal,
  );
  return result.items.map(toPost);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string;
  page?: number;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Post[]> {
  const result = await getChannelPage(
    providerContext,
    { search: searchQuery, page, pageSize: PAGE_SIZE },
    signal,
  );
  return result.items.map(toPost);
}
