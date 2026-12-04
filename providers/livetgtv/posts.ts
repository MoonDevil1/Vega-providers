import { Post, ProviderContext } from "../types";
import {
  Channel,
  channelLink,
  channels,
  channelsByCategory,
  channelsByLanguage,
  searchChannels,
} from "./playlist";
import { desktopLogoUrl } from "./logo";
import { applyWebsiteLogos } from "./site";

function toPost(channel: Channel): Post {
  return {
    title: channel.title,
    link: channelLink(channel.id),
    image: desktopLogoUrl(channel.image),
    aspectRatio: 4 / 3,
    tag: channel.category || channel.groups[0] || "Live TV",
    cornerTag: "LIVE",
  };
}

type ChannelFilter =
  | { kind: "category"; value: string }
  | { kind: "language"; value: string };

function decodeFilterValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function selectedFilter(filter?: string): ChannelFilter | undefined {
  if (!filter || filter === "all" || filter === "All Channels") return undefined;
  const separator = filter.indexOf(":");
  if (separator < 0) return { kind: "category", value: filter.trim() };
  const kind = filter.slice(0, separator).toLowerCase();
  const value = decodeFilterValue(filter.slice(separator + 1)).trim();
  if (!value) return undefined;
  if (kind === "language") return { kind: "language", value };
  if (kind === "group" || kind === "category") return { kind: "category", value };
  return { kind: "category", value: filter.trim() };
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
  const items = !selected
    ? await channels(providerContext, signal)
    : selected.kind === "language"
      ? await channelsByLanguage(selected.value, providerContext, signal)
      : await channelsByCategory(selected.value, providerContext, signal);
  const offset = (Math.max(1, page) - 1) * 40;
  const pageItems = items.slice(offset, offset + 40);
  return (await applyWebsiteLogos(pageItems, providerContext)).map(toPost);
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
  const pageItems = matched.slice(offset, offset + 40);
  return (await applyWebsiteLogos(pageItems, providerContext)).map(toPost);
}
