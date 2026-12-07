import { Post, ProviderContext } from "../types";
import { BridgeMeta, getCatalogMetas, getChannelCategory } from "./api";

const PAGE_SIZE = 40;

function imageFor(meta: BridgeMeta): string {
  const image = String(meta.poster || meta.background || "").trim();
  return /^https?:\/\//i.test(image) ? image : "https://www.jio.com/favicon.ico";
}

function toPost(meta: BridgeMeta): Post {
  const name = String(meta.name || "Live channel").trim();
  const hd = /(?:^|\s)HD(?:\s|$)/i.test(name);
  return {
    title: name,
    link: meta.id,
    image: imageFor(meta),
    aspectRatio: String(meta.posterShape || "").toLowerCase() === "landscape" ? 16 / 9 : 2 / 3,
    tag: getChannelCategory(meta),
    cornerTag: hd ? "HD • LIVE" : "LIVE",
  };
}

function selectedGenre(filter?: string): string | undefined {
  const value = String(filter || "").trim();
  if (!value || value.toLowerCase() === "all") return undefined;
  const match = value.match(/^genre:(.*)$/i);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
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
  providerValue?: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Post[]> {
  const genre = selectedGenre(filter);
  // Do not trust CNCVerse genre-filter endpoints: some profiles return the same
  // test channels in several genre shelves. The encoded JioTV "nation" field
  // is the per-channel source of truth, so filter the complete catalogue here.
  const metas = await getCatalogMetas(providerContext, undefined, signal);
  const categorized = genre
    ? metas.filter((meta) => getChannelCategory(meta) === genre)
    : metas;
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  return categorized.slice(offset, offset + PAGE_SIZE).map((meta) => toPost(meta));
}

export async function getSearchPosts({
  searchQuery,
  page = 1,
  providerContext,
  signal,
}: {
  searchQuery: string;
  page?: number;
  providerValue?: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim().toLowerCase();
  if (!query) return [];
  const metas = await getCatalogMetas(providerContext, undefined, signal);
  const matched = metas.filter((meta) =>
    String(meta.name || "").toLowerCase().includes(query),
  );
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  return matched.slice(offset, offset + PAGE_SIZE).map((meta) => toPost(meta));
}
