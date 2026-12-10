import { Catalog, ProviderContext } from "../types";
import { getGenres } from "./api";

type Params = { providerContext?: ProviderContext; signal?: AbortSignal };

export async function catalog(params?: Params): Promise<Catalog[]> {
  const genres = params?.providerContext ? await getGenres(params.providerContext, params.signal).catch(() => []) : [];
  return [{ title: "Latest", filter: "all" }, ...genres.filter(x => x.toLowerCase() !== "latest").map(genre => ({
    title: genre, filter: "genre:" + encodeURIComponent(genre),
  }))];
}
export async function genres(params?: Params): Promise<Catalog[]> {
  return (await getGenres(params?.providerContext as ProviderContext, params?.signal).catch(() => []))
    .map(genre => ({ title: genre, filter: "genre:" + encodeURIComponent(genre) }));
}
