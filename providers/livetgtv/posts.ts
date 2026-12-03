import { Post, ProviderContext } from "../types";
import { Channel, channelLink, channels, channelsByCategory, channelsByLanguage, searchChannels } from "./site";
import { desktopLogoUrl } from "./logo";

function toPost(channel: Channel): Post {
  return {
    title: channel.title,
    link: channelLink(channel.id),
    image: desktopLogoUrl(channel.image),
    aspectRatio: 4 / 3,
    tag: channel.groups[0] || "Live TV",
    cornerTag: "LIVE",
  };
}

function selectedFilter(filter?: string): { category?: string; language?: string } {
  if (!filter || filter === "all" || filter === "v1:all") return {};
  const categoryPrefix = filter.startsWith("v1:category:")
    ? "v1:category:"
    : filter.startsWith("group:") ? "group:" : "";
  const languagePrefix = filter.startsWith("v1:language:")
    ? "v1:language:"
    : filter.startsWith("language:") ? "language:" : "";
  const prefix = categoryPrefix || languagePrefix;
  if (!prefix) return {};
  const value = filter.slice(prefix.length);
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // Keep the raw filter text if it is already decoded.
  }
  return categoryPrefix ? { category: decoded } : { language: decoded };
}

export async function getPosts({
  filter,
  page = 1,
  providerContext,
  signal,
}: {
  filter?: string;
  page?: number;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Post[]> {
  const selected = selectedFilter(filter);
  const items = selected.category
    ? await channelsByCategory(selected.category, providerContext, signal)
    : selected.language
      ? await channelsByLanguage(selected.language, providerContext, signal)
      : await channels(providerContext, signal);
  const offset = (Math.max(1, page) - 1) * 40;
  return items.slice(offset, offset + 40).map(toPost);
}

export async function getSearchPosts({
  searchQuery,
  page = 1,
  providerContext,
  signal,
}: {
  searchQuery: string;
  page?: number;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim();
  if (!query) return [];
  const matched = await searchChannels(query, providerContext, signal);
  const offset = (Math.max(1, page) - 1) * 40;
  return matched.slice(offset, offset + 40).map(toPost);
}
