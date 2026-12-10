import { Info, Link, ProviderContext } from "../types";
import { getMetaDetail } from "./api";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const meta = await getMetaDetail(providerContext, link, signal);
  const image = String(meta.poster || meta.background || "");
  const links: Link[] = [{
    title: "Available qualities",
    directLinks: [{ title: String(meta.name || "Play"), link: meta.id, type: "movie" }],
  }];
  return {
    title: String(meta.name || "HDHub4u title"),
    image,
    poster: image,
    logo: meta.logo,
    synopsis: String(meta.description || ""),
    imdbId: "",
    type: "movie",
    tags: Array.isArray(meta.genres) ? meta.genres.map(String) : [],
    cast: Array.isArray(meta.cast) ? meta.cast.map(String) : [],
    rating: meta.imdbRating ? String(meta.imdbRating) : undefined,
    linkList: links,
  };
}
