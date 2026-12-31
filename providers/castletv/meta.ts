import { Info, Link, ProviderContext } from "../types";
import { fetchDetails, getSuffix, securityKey, yearOf } from "./api";
export async function getMeta({ link, providerContext, signal }: { link: string; providerContext: ProviderContext; signal?: AbortSignal }): Promise<Info> {
  const suffix = await getSuffix(providerContext);
  if (!suffix) throw new Error("Castle TV: configure the authorized API key suffix in provider settings");
  const key = await securityKey(providerContext, signal);
  const item = await fetchDetails(providerContext, String(link), key, suffix, signal);
  const title = String(item.title || "Unknown title");
  const poster = String(item.coverVerticalImage || item.coverHorizontalImage || "");
  const isSeries = Number(item.movieType) === 1 || Number(item.movieType) === 3 || Number(item.movieType) === 5 || (item.episodes?.length || 0) > 1;
  const id = String(item.id || link);
  const links: Link[] = isSeries
    ? (item.seasons?.length ? item.seasons : [{ movieId: id, number: item.seasonNumber || 1 }]).map((season) => ({ title: "Season " + (season.number || 1), episodesLink: String(season.movieId || id) + "|" + (season.number || 1) }))
    : [{ title: "Movie", directLinks: [{ title, link: id + "_" + String(item.episodes?.[0]?.id || ""), type: "movie" }] }];
  return { title, image: poster, poster, synopsis: String(item.briefIntroduction || ""), imdbId: "", type: isSeries ? "series" : "movie", rating: String(item.score || ""), tags: Array.isArray(item.tags) ? item.tags : [], linkList: links };
}
