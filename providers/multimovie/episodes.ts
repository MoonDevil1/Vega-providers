import { EpisodeLink, ProviderContext } from "../types";
import { getCinemetaMeta } from "./api";

export async function getEpisodes({
  url,
  providerContext,
  signal,
}: {
  url: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<EpisodeLink[]> {
  const [id, seasonText] = String(url || "").split("|");
  const season = Number(seasonText);
  if (!id || !Number.isFinite(season)) return [];

  const meta = await getCinemetaMeta(providerContext, "series", id, signal);
  const videos = Array.isArray(meta.videos) ? meta.videos : [];
  return videos
    .filter((video) => Number(video.season) === season)
    .map((video) => {
      const episode = Number(video.episode || video.number);
      if (!Number.isFinite(episode) || episode < 1) return null;
      const name = String(video.title || video.name || ("Episode " + episode));
      return {
        title: "Episode " + episode + " - " + name,
        link: id + ":" + season + ":" + episode,
        description: String(video.overview || ""),
        image: String(video.thumbnail || ""),
      };
    })
    .filter((item): item is EpisodeLink => item !== null);
}
