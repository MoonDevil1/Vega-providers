import { ProviderContext } from "../types";
import {
  Channel,
  ChannelSummary,
  categories as playlistCategories,
  channelSummaries,
  findChannel as findPlaylistChannel,
  findChannels as findPlaylistChannels,
} from "./channels";

/**
 * Stable JSON representation of a TG Hub channel.
 * Expiring stream URLs and request headers are deliberately excluded.
 */
export interface LiveTgChannelRecord {
  id: string;
  name: string;
  category: string;
  language: string;
  logo: string;
  tvgId: string;
}

export interface LiveTgChannelQuery {
  category?: string;
  language?: string;
  search?: string;
}

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function toRecord(channel: ChannelSummary): LiveTgChannelRecord {
  return {
    id: channel.id,
    name: channel.title,
    category: channel.category,
    language: channel.language,
    logo: channel.image,
    tvgId: channel.tvgId,
  };
}

function filterSummaries(items: ChannelSummary[], query: LiveTgChannelQuery): ChannelSummary[] {
  const category = normalize(query.category || "");
  const language = normalize(query.language || "");
  const search = normalize(query.search || "");

  return items.filter((item) => {
    if (category && normalize(item.category) !== category) return false;
    if (language && normalize(item.language) !== language) return false;
    if (search && ![
      item.title, item.tvgId, item.category, item.language,
    ].some((value) => normalize(value).includes(search))) return false;
    return true;
  });
}

function uniqueSummaries(items: ChannelSummary[]): ChannelSummary[] {
  const unique = new Map<string, ChannelSummary>();
  for (const item of items) {
    const previous = unique.get(item.id);
    if (!previous) unique.set(item.id, item);
    else if (!previous.image && item.image) unique.set(item.id, { ...previous, image: item.image });
  }
  return Array.from(unique.values());
}

/** List normalized JSON channel records, optionally filtered by category/language/search. */
export async function getChannelIndex(
  providerContext: ProviderContext,
  query: LiveTgChannelQuery = {},
): Promise<LiveTgChannelRecord[]> {
  return uniqueSummaries(
    filterSummaries(await channelSummaries(providerContext), query),
  ).map(toRecord);
}

/**
 * Return only the requested metadata page. The source playlist is still downloaded
 * as one document because TG Hub does not currently expose paging or byte ranges,
 * but only this page is converted to JSON records and returned to Vega.
 */
export async function getChannelPage(
  providerContext: ProviderContext,
  query: LiveTgChannelQuery & { page?: number; pageSize?: number } = {},
): Promise<{ items: LiveTgChannelRecord[]; page: number; pageSize: number; total: number; hasMore: boolean }> {
  const page = Math.max(1, Math.floor(query.page || 1));
  const pageSize = Math.max(1, Math.min(40, Math.floor(query.pageSize || 10)));
  const summaries = await channelSummaries(providerContext);
  const items = uniqueSummaries(filterSummaries(summaries, query));
  const offset = (page - 1) * pageSize;

  return {
    items: items.slice(offset, offset + pageSize).map(toRecord),
    page,
    pageSize,
    total: items.length,
    hasMore: offset + pageSize < items.length,
  };
}

/** Return one normalized JSON channel record by its stable provider ID. */
export async function getChannelRecord(
  providerContext: ProviderContext,
  id: string,
): Promise<LiveTgChannelRecord | undefined> {
  const channel = await findPlaylistChannel(id, providerContext);
  return channel ? toRecord(channel) : undefined;
}

/** Return the complete category list currently present in the M3U source. */
export async function getChannelCategories(providerContext: ProviderContext): Promise<string[]> {
  return playlistCategories(providerContext);
}

/** Search the normalized JSON channel index. */
export async function searchChannelIndex(
  providerContext: ProviderContext,
  search: string,
): Promise<LiveTgChannelRecord[]> {
  return getChannelIndex(providerContext, { search });
}

/** Resolve fresh playlist entries only when a channel is selected for playback. */
export async function resolveChannelRecords(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  return findPlaylistChannels(id, providerContext, signal, true);
}
