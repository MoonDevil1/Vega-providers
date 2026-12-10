import { Post, ProviderContext } from "../types";
import { Channel, channelLink, channels, channelsByCategory, channelsByLanguage, searchChannels } from "./channels";

function toPost(channel: Channel): Post {
  return {
    title: channel.title,
    link: channelLink(channel.id),
    image: channel.image,
    aspectRatio: 4 / 3,
    tag: channel.category || channel.language || "Live TV",
    cornerTag: channel.status === "LIVE" ? "LIVE" : channel.status,
  };
}

function filterValue(filter?: string): { kind: "category" | "language"; value: string } | undefined {
  if (!filter || filter === "all" || filter === "All Channels") return undefined;
  const separator = filter.indexOf(":");
  if (separator < 0) return { kind: "category", value: filter.trim() };
  const kind = filter.slice(0, separator).toLowerCase();
  let value = filter.slice(separator + 1);
  try { value = decodeURIComponent(value); } catch { /* Keep raw value. */ }
  if (!value.trim()) return undefined;
  return { kind: kind === "language" ? "language" : "category", value: value.trim() };
}

export async function getPosts({ filter, page = 1, providerContext, signal }: {
  filter?: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const selected = filterValue(filter);
  const items = !selected
    ? await channels(providerContext, signal)
    : selected.kind === "language"
      ? await channelsByLanguage(selected.value, providerContext, signal)
      : await channelsByCategory(selected.value, providerContext, signal);
  const offset = (Math.max(1, page) - 1) * 40;
  return items.slice(offset, offset + 40).map(toPost);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const matched = await searchChannels(searchQuery, providerContext, signal);
  const offset = (Math.max(1, page) - 1) * 40;
  return matched.slice(offset, offset + 40).map(toPost);
}
