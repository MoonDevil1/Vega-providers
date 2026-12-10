import { Post, ProviderContext } from "../types";
import { getCatalogMetas, HubMeta } from "./api";

const PAGE_SIZE = 40;
function imageFor(meta: HubMeta): string {
  const value = String(meta.poster || meta.background || "").trim();
  return /^https?:\/\//i.test(value) ? value : "https://raw.githubusercontent.com/NivinCNC/CNCVerse-Bridge/main/logo.png";
}
function toPost(meta: HubMeta, genre?: string): Post {
  return {
    title: String(meta.name || "Untitled"),
    link: meta.id,
    image: imageFor(meta),
    aspectRatio: 2 / 3,
    tag: genre || (meta.year ? String(meta.year) : "HDHub4u"),
    cornerTag: meta.imdbRating ? "IMDb " + meta.imdbRating : undefined,
  };
}
function genreFromFilter(filter?: string): string | undefined {
  const value = String(filter || "");
  if (value === "all" || !value) return undefined;
  if (!value.startsWith("genre:")) return undefined;
  try { return decodeURIComponent(value.slice(6)); } catch { return value.slice(6); }
}
export async function getPosts({ filter, page = 1, providerContext, signal }: {
  filter?: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const genre = genreFromFilter(filter);
  const metas = await getCatalogMetas(providerContext, genre, undefined, page, signal);
  return metas.slice(0, PAGE_SIZE).map(meta => toPost(meta, genre));
}
export async function getSearchPosts({ searchQuery, page = 1, providerContext, signal }: {
  searchQuery: string; page?: number; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim();
  if (!query) return [];
  const metas = await getCatalogMetas(providerContext, undefined, query, page, signal);
  return metas.slice(0, PAGE_SIZE).map(meta => toPost(meta));
}
