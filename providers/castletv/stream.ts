import { ProviderContext, Stream } from "../types";
import { fetchDetails, fetchVideo, getSuffix, securityKey } from "./api";
function mediaType(url: string): string { return /\.mpd(?:\?|$)/i.test(url) ? "mpd" : /\.mp4(?:\?|$)/i.test(url) ? "mp4" : "m3u8"; }
export async function getStream({ link, providerContext, signal, isDownload }: { link: string; type: string; providerContext: ProviderContext; signal?: AbortSignal; isDownload?: boolean }): Promise<Stream[]> {
  if (isDownload) return [];
  const [movieId, episodeId] = String(link || "").split("_");
  if (!movieId || !episodeId) throw new Error("Castle TV: invalid episode identifier");
  const suffix = await getSuffix(providerContext);
  if (!suffix) throw new Error("Castle TV: configure the authorized API key suffix in provider settings");
  const key = await securityKey(providerContext, signal);
  const details = await fetchDetails(providerContext, movieId, key, suffix, signal);
  const episode = details.episodes?.find((item) => String(item.id) === episodeId);
  if (!episode) throw new Error("Castle TV: episode not found");
  const tracks = episode.tracks || [];
  const requests = tracks.some((track) => track.existIndividualVideo)
    ? tracks.map((track) => ({ languageId: track.languageId, label: track.languageName || track.abbreviate || "Audio" }))
    : [{ languageId: tracks[0]?.languageId, label: tracks.map((track) => track.languageName || track.abbreviate).filter(Boolean).join(", ") || "Default audio" }];
  const output: Stream[] = [];
  const seen = new Set<string>();
  for (const request of requests) {
    for (const resolution of [2, 1]) {
      try {
        const data = await fetchVideo(providerContext, movieId, episodeId, resolution, request.languageId, key, suffix, signal);
        const url = String(data?.videoUrl || "").trim();
        if (!url || data.permissionDenied || seen.has(url)) continue;
        seen.add(url);
        output.push({ server: "Castle TV • " + request.label, link: url, type: mediaType(url), quality: resolution === 2 ? "720" : "480", headers: { Referer: "https://api.hlowb.com", "User-Agent": "okhttp/4.9.0" } });
        break;
      } catch { /* try the next available resolution */ }
    }
  }
  if (!output.length) throw new Error("Castle TV: no playable stream returned for this episode");
  return output;
}
