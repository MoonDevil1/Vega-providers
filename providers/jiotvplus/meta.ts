import { Info, Link, ProviderContext } from "../types";
import { BridgeMeta, getCatalogGenres, getMetaDetail } from "./api";

export async function getMeta({
  link,
  providerContext,
  signal,
}: {
  link: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Info> {
  const meta: BridgeMeta = await getMetaDetail(providerContext, link, signal);
  const name = String(meta.name || "Live channel").trim();
  const image = String(meta.poster || meta.background || "https://www.jio.com/favicon.ico");
  const genres = await getCatalogGenres(providerContext, signal).catch(() => []);
  const linkList: Link[] = [
    {
      title: "Now Playing",
      directLinks: [{ title: name, link: meta.id, type: "series" }],
    },
    { title: "All Channels", episodesLink: "channels|all|" + encodeURIComponent(meta.id) },
    ...genres.map((genre) => ({
      title: genre,
      episodesLink: "channels|genre=" + encodeURIComponent(genre) + "|" + encodeURIComponent(meta.id),
    })),
  ];
  return {
    title: name,
    image,
    poster: image,
    synopsis: String(meta.description || "Live TV channel"),
    imdbId: "",
    type: "series",
    tags: ["Live TV", ...genres.filter((genre) => genre.toLowerCase() === String(meta.description || "").toLowerCase())],
    linkList,
  };
}
