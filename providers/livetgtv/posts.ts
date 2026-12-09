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
import { officialArtworkMap, officialLogoFor } from "./official";

function toPost(channel: Channel, artwork: Map<string, string>): Post {
  return {
    title: channel.title,
    link: channelLink(channel.id),
    image: desktopLogoUrl(officialLogoFor(channel.title, artwork, channel.tvgIds)),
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
  const [items, artwork] = await Promise.all([
    !selected
      ? channels(providerContext, signal)
      : selected.kind === "language"
        ? channelsByLanguage(selected.value, providerContext, signal)
        : channelsByCategory(selected.value, providerContext, signal),
    officialArtworkMap(providerContext, signal),
  ]);
  const offset = (Math.max(1, page) - 1) * 40;
  return items.slice(offset, offset + 40).map((channel) => toPost(channel, artwork));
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
  const [matched, artwork] = await Promise.all([
    searchChannels(query, providerContext, signal),
    officialArtworkMap(providerContext, signal),
  ]);
  const offset = (Math.max(1, page) - 1) * 40;
  return matched.slice(offset, offset + 40).map((channel) => toPost(channel, artwork));
}
