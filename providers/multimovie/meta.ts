import { Info, Link, ProviderContext } from "../types";
import { getCinemetaMeta, toAbsoluteImage } from "./api";

function parsePostLink(value: string): { type: "movie" | "series"; id: string } {
  const [kind, ...parts] = String(value || "").split("|");
  const id = parts.join("|").trim();
  return {
    type: kind === "series" ? "series" : "movie",
    id: id || String(value || "").trim(),
  };
}

export async function getMeta({
  link,
  providerContext,
  signal,
}: {
  link: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Info> {
  const parsed = parsePostLink(link);
  const meta = await getCinemetaMeta(providerContext, parsed.type, parsed.id, signal);
  const id = String(meta.imdb_id || meta.id || parsed.id);
  const type = meta.type === "series" ? "series" : parsed.type;
  const title = String(meta.name || id);
  const poster = toAbsoluteImage(meta.poster || meta.background);
  const videos = Array.isArray(meta.videos) ? meta.videos : [];
  const seasons = Array.from(new Set(
    videos.map((video) => Number(video.season)).filter((season) => Number.isFinite(season) && season > 0),
  )).sort((a, b) => a - b);

  const linkList: Link[] = type === "series"
    ? seasons.map((season) => ({
        title: "Season " + season,
        episodesLink: id + "|" + season,
      }))
    : [{
        title: "Movie",
        directLinks: [{ title, link: id, type: "movie" }],
      }];

  return {
    title,
    image: poster,
    poster,
    logo: toAbsoluteImage(meta.logo),
    synopsis: String(meta.description || ""),
    imdbId: id,
    type,
    rating: String(meta.imdbRating || ""),
    tags: Array.isArray(meta.genres) ? meta.genres : Array.isArray(meta.genre) ? meta.genre : [],
    cast: Array.isArray(meta.cast) ? meta.cast : [],
    linkList,
  };
}
