import { Post, ProviderContext } from "../types";
import { ChannelSummary, channelLink, channelSummaries, channelSummariesByCategory, channelSummariesByLanguage, searchChannelSummaries } from "./channels";
import { channelImage } from "./images";

export { parsePlaylist, parsePlaylistSummaries, decodeResponseText, playlistUrl } from "./channels";

const PAGE_SIZE = 10;

function uniqueChannels(items: ChannelSummary[]): ChannelSummary[] {
  const unique = new Map<string, ChannelSummary>();
  for (const item of items) {
    const existing = unique.get(item.id);
    if (!existing) unique.set(item.id, item);
    else if (!existing.image && item.image) unique.set(item.id, { ...existing, image: item.image });
  }
  return Array.from(unique.values());
}

function toPost(channel: ChannelSummary): Post {
  return {
    title: channel.title, link: channelLink(channel.id), image: channelImage(channel.image),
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
  const items = !selected ? await channelSummaries(providerContext) :
    selected.kind === "language" ? await channelSummariesByLanguage(selected.value, providerContext) :
      await channelSummariesByCategory(selected.value, providerContext);
  const unique = uniqueChannels(items);
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  return unique.slice(offset, offset + PAGE_SIZE).map(toPost);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const items = uniqueChannels(await searchChannelSummaries(searchQuery, providerContext));
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  return items.slice(offset, offset + PAGE_SIZE).map(toPost);
}
