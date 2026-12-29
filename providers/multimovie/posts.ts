import { Post, ProviderContext } from "../types";
import { getCatalogMetas, toAbsoluteImage } from "./api";

function mapPost(item: any, type: "movie" | "series"): Post | null {
  const id = String(item?.imdb_id || item?.id || "").trim();
  const title = String(item?.name || "").trim();
  if (!id || !title) return null;
  const year = String(item?.releaseInfo || item?.year || "").trim();
  return {
    title,
    link: type + "|" + id,
    image: toAbsoluteImage(item?.poster || item?.background),
    aspectRatio: 2 / 3,
    tag: year,
  };
}

export async function getPosts({
  filter,
  page = 1,
  providerContext,
  signal,
}: {
  filter: string;
  page: number;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const type = filter === "series" ? "series" : "movie";
  const metas = await getCatalogMetas(providerContext, type, page, "", signal);
  return metas
    .map((item) => mapPost(item, type))
    .filter((item): item is Post => item !== null);
}

export async function getSearchPosts({
  searchQuery,
  page = 1,
  providerContext,
  signal,
}: {
  searchQuery: string;
  page: number;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim();
  if (!query) return [];
  const [movies, series] = await Promise.all([
    getCatalogMetas(providerContext, "movie", page, query, signal).catch(() => []),
    getCatalogMetas(providerContext, "series", page, query, signal).catch(() => []),
  ]);
  return [
    ...movies.map((item) => mapPost(item, "movie")),
    ...series.map((item) => mapPost(item, "series")),
  ].filter((item): item is Post => item !== null);
}
