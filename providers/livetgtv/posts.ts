import { Post, ProviderContext } from "../types";
import { Channel, channelLink, channels } from "./site";
import { desktopLogoUrl } from "./logo";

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
  const items = (await channels(providerContext, signal)).filter((item) => {
    if (!selected) return true;
    if (selected.kind === "language") {
      return item.language.toLocaleLowerCase() === selected.value.toLocaleLowerCase();
    }
    return item.category.toLocaleLowerCase() === selected.value.toLocaleLowerCase() ||
      item.groups.some((group) => group.toLocaleLowerCase() === selected.value.toLocaleLowerCase());
  });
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
  const query = String(searchQuery || "").trim().toLowerCase();
  if (!query) return [];
  const matched = (await channels(providerContext, signal)).filter((channel) => {
    const searchable = [
      channel.title,
      channel.apiId,
      channel.category,
      channel.language,
      ...channel.tags,
      ...channel.groups,
    ].join(" ").toLowerCase();
    return searchable.includes(query);
  });
  const offset = (Math.max(1, page) - 1) * 40;
  return matched.slice(offset, offset + 40).map(toPost);
}
