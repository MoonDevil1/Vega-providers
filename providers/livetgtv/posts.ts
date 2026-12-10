import { Post, ProviderContext } from "../types";
import { HomeChannel, channelLink, postChannels } from "./channels";
import { channelImage } from "./images";

function uniqueChannels(items: HomeChannel[]): HomeChannel[] {
  const unique = new Map<string, HomeChannel>();
  for (const item of items) {
    const existing = unique.get(item.id);
    if (!existing) unique.set(item.id, item);
    else if (!existing.image && item.image) unique.set(item.id, { ...existing, image: item.image });
  }
  return Array.from(unique.values());
}

function toPost(channel: HomeChannel): Post {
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
  let items = await postChannels(providerContext, signal);
  if (selected) {
    const value = String(selected.value).trim().toLowerCase().replace(/\s+/g, " ");
    items = items.filter((item) =>
      String(selected.kind === "language" ? item.language : item.category).trim().toLowerCase().replace(/\s+/g, " ") === value,
    );
  }
  const unique = uniqueChannels(items);
  const offset = (Math.max(1, page) - 1) * 40;
  return unique.slice(offset, offset + 40).map(toPost);
}

export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim().toLowerCase().replace(/\s+/g, " ");
  const items = uniqueChannels((await postChannels(providerContext, signal)).filter((item) =>
    [item.title, item.tvgId, item.category, item.language]
      .some((value) => String(value || "").toLowerCase().includes(query)),
  ));
  const offset = (Math.max(1, page) - 1) * 40;
  return items.slice(offset, offset + 40).map(toPost);
}
