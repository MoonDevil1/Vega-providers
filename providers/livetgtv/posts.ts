import { Post, ProviderContext } from "../types";
import { LiveTgChannelRecord, getChannelIndex, searchChannelIndex } from "./api";
import { channelLink } from "./channels";
import { channelImage } from "./images";

export {
  getChannelIndex, getChannelRecord, getChannelCategories, searchChannelIndex, resolveChannelRecords,
} from "./api";
export { parsePlaylist, parsePlaylistSummaries, decodeResponseText, playlistUrl } from "./channels";

const PAGE_SIZE = 10;

function toPost(channel: LiveTgChannelRecord): Post {
  return {
    title: channel.name, link: channelLink(channel.id), image: channelImage(channel.logo),
    aspectRatio: 4 / 3, tag: channel.category || channel.language || "Live TV", cornerTag: "LIVE",
  };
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

export async function getPosts({ filter, page = 1, providerContext, signal }: {
  filter?: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const selected = filterValue(filter);
  const items = await getChannelIndex(providerContext, selected
    ? selected.kind === "language" ? { language: selected.value } : { category: selected.value }
    : {});
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  return items.slice(offset, offset + PAGE_SIZE).map(toPost);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const items = await searchChannelIndex(providerContext, searchQuery);
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  return items.slice(offset, offset + PAGE_SIZE).map(toPost);
}
