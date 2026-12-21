import { ProviderContext } from "../types";
import {
  Channel,
  ChannelSummary,
  channelSummaries,
  findChannels as findPlaylistChannels,
} from "./channels";

export interface LiveTgChannelRecord {
  id: string;
  name: string;
  category: string;
  categories: string[];
  language: string;
  logo: string;
  tvgId: string;
}

export interface LiveTgChannelQuery {
  category?: string;
  language?: string;
  search?: string;
}

export interface LiveTgChannelPage {
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  items: LiveTgChannelRecord[];
}

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function toRecord(channel: ChannelSummary): LiveTgChannelRecord {
  const categories = Array.from(new Set([...(channel.groups || []), channel.category].map((item) => String(item || "").trim()).filter(Boolean)));
  return {
    id: channel.id,
    name: channel.title,
    category: categories[0] || channel.category || "Other",
    categories,
    language: channel.language,
    logo: channel.image,
    tvgId: channel.tvgId,
  };
}

function uniqueRecords(items: ChannelSummary[]): LiveTgChannelRecord[] {
  const unique = new Map<string, LiveTgChannelRecord>();
  for (const item of items) {
    const next = toRecord(item);
    const previous = unique.get(next.id);
    if (!previous) {
      unique.set(next.id, next);
      continue;
    }
    previous.categories = Array.from(new Set([...previous.categories, ...next.categories]));
    if (!previous.logo && next.logo) previous.logo = next.logo;
    if (!previous.language && next.language) previous.language = next.language;
    if (!previous.tvgId && next.tvgId) previous.tvgId = next.tvgId;
  }
  return Array.from(unique.values());
}

function filterRecords(items: LiveTgChannelRecord[], query: LiveTgChannelQuery): LiveTgChannelRecord[] {
  const category = normalize(query.category || "");
  const language = normalize(query.language || "");
  const search = normalize(query.search || "");
  return items.filter((item) =>
    (!category || item.categories.some((value) => normalize(value) === category)) &&
    (!language || normalize(item.language) === language) &&
    (!search || normalize(item.name).includes(search) ||
      normalize(item.tvgId).includes(search) ||
      item.categories.some((value) => normalize(value).includes(search)) ||
      normalize(item.language).includes(search)));
}

/** Load the compact metadata index. Stream URLs and headers are never cached here. */
export async function getChannelIndex(
  providerContext: ProviderContext,
  query: LiveTgChannelQuery = {},
): Promise<LiveTgChannelRecord[]> {
  return filterRecords(uniqueRecords(await channelSummaries(providerContext)), query);
}

/** Return only the requested tile batch, matching Zenda's page-based catalogue contract. */
export async function getChannelPage(
  providerContext: ProviderContext,
  query: LiveTgChannelQuery & { page?: number; pageSize?: number } = {},
): Promise<LiveTgChannelPage> {
  const page = Math.max(1, Math.floor(query.page || 1));
  const pageSize = Math.max(1, Math.min(40, Math.floor(query.pageSize || 10)));
  const filtered = await getChannelIndex(providerContext, {
    category: query.category,
    language: query.language,
    search: query.search,
  });
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  return { page, pageSize, total: filtered.length, hasMore: start + items.length < filtered.length, items };
}

export async function getChannelRecord(
  providerContext: ProviderContext,
  id: string,
): Promise<LiveTgChannelRecord | undefined> {
  return (await getChannelIndex(providerContext)).find((item) => item.id === id);
}

/** Return categories without stream links, preserving groups from duplicate playlist entries. */
export async function getChannelCategories(providerContext: ProviderContext): Promise<string[]> {
  return Array.from(new Set((await getChannelIndex(providerContext)).flatMap((item) => item.categories))).sort();
}

export async function searchChannelIndex(
  providerContext: ProviderContext,
  search: string,
): Promise<LiveTgChannelRecord[]> {
  return getChannelIndex(providerContext, { search });
}

/** Resolve the fresh TG Hub stream entry only when playback is requested. */
export async function resolveChannelRecords(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  // Stream URLs can rotate or expire independently of channel metadata. Never reuse cached playlist text for playback.
  return findPlaylistChannels(id, providerContext, signal, true);
}
