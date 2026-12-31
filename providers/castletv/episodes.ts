import { EpisodeLink, ProviderContext } from "../types";
import { fetchDetails, getSuffix, securityKey } from "./api";
export async function getEpisodes({ url, providerContext, signal }: { url: string; providerContext: ProviderContext; signal?: AbortSignal }): Promise<EpisodeLink[]> {
  const [id, seasonText] = String(url || "").split("|");
  if (!id) return [];
  const suffix = await getSuffix(providerContext);
  if (!suffix) throw new Error("Castle TV: configure the authorized API key suffix in provider settings");
  const key = await securityKey(providerContext, signal);
  const details = await fetchDetails(providerContext, id, key, suffix, signal);
  return (details.episodes || []).map((episode, index) => ({
    title: "Episode " + (episode.number || index + 1) + (episode.title ? " - " + episode.title : ""),
    link: id + "_" + String(episode.id || ""),
    image: String(episode.coverImage || ""),
    description: episode.duration ? Math.round(episode.duration / 60) + " min" : "",
  })).filter((episode) => !episode.link.endsWith("_"));
}
