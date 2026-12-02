import { Post, ProviderContext } from "../types";
import { Channel, channelLink, channels } from "./playlist";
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

function selectedGroup(filter?: string): string | undefined {
  if (!filter || !filter.startsWith("group:")) return undefined;
  const value = filter.slice(6);
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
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
  const group = selectedGroup(filter);
  const items = (await channels(providerContext, signal)).filter((item) =>
    !group || item.groups.includes(group)
  );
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
  const matched = (await channels(providerContext, signal)).filter((channel) =>
    channel.title.toLowerCase().includes(query) ||
    channel.groups.some((group) => group.toLowerCase().includes(query))
  );
  const offset = (Math.max(1, page) - 1) * 40;
  return matched.slice(offset, offset + 40).map(toPost);
}
