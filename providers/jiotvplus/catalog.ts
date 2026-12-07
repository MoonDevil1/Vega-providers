import { Catalog, ProviderContext } from "../types";
import { getCatalogGenres } from "./api";

type Params = { providerContext?: ProviderContext; signal?: AbortSignal };

function fallbackGenres(): string[] {
  return [
    "News", "Sports", "Entertainment", "Movies", "Music", "Educational",
    "Devotional", "Comedy", "Infotainment", "Business", "Kids", "Lifestyle",
    "Shopping", "Business News",
  ];
}

export async function catalog(params?: Params): Promise<Catalog[]> {
  const genres = params?.providerContext
    ? await getCatalogGenres(params.providerContext, params.signal).catch(() => fallbackGenres())
    : fallbackGenres();
  return [
    { title: "All Channels", filter: "all" },
    ...genres.map((genre) => ({ title: genre, filter: "genre:" + encodeURIComponent(genre) })),
  ];
}

export async function genres(params?: Params): Promise<Catalog[]> {
  const values = params?.providerContext
    ? await getCatalogGenres(params.providerContext, params.signal).catch(() => fallbackGenres())
    : fallbackGenres();
  return values.map((genre) => ({
    title: genre,
    filter: "genre:" + encodeURIComponent(genre),
  }));
}
