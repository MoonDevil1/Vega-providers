import { ProviderContext, Stream, TextTracks } from "../types";
import { getCncStreams } from "./api";

function mediaType(url: string): string {
  const path = String(url || "").split("?")[0].toLowerCase();
  if (path.endsWith(".mpd")) return "mpd";
  if (path.endsWith(".mp4")) return "mp4";
  if (path.endsWith(".m3u8") || path.endsWith(".m3u")) return "m3u8";
  return "m3u8";
}

function qualityOf(stream: any): string {
  const text = String(stream?.name || "") + " " + String(stream?.title || "");
  const match = text.match(/(?:2160|1440|1080|720|576|540|480|360)p?/i);
  return match ? match[0].replace(/p$/i, "") : "";
}

function subtitleTracks(stream: any): TextTracks | undefined {
  if (!Array.isArray(stream?.subtitles)) return undefined;
  const tracks: TextTracks = stream.subtitles.flatMap((item: any) => {
    const uri = String(item?.url || item?.uri || "").trim();
    if (!/^https?:\\/\\//i.test(uri)) return [];
    const format = String(item?.format || item?.type || uri).toLowerCase();
    const type = format.includes("ttml") || format.includes("dfxp")
      ? "application/ttml+xml"
      : format.includes("srt") || format.includes("subrip")
        ? "application/x-subrip"
        : "text/vtt";
    return [{
      title: String(item?.title || item?.name || item?.lang || "Subtitles"),
      language: String(item?.lang || item?.language || "und"),
      type,
      uri,
    }];
  });
  return tracks.length ? tracks : undefined;
}

function isMultiMovies(stream: any): boolean {
  const identity = String(stream?.name || "") + " " + String(stream?.title || "");
  return /multimovies(?:provider)?/i.test(identity);
}

export async function getStream({
  link,
  type,
  signal,
  providerContext,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const mediaTypeName: "movie" | "series" =
    /series|tv|episode/i.test(String(type || "")) || String(link).includes(":")
      ? "series"
      : "movie";

  const streams = await getCncStreams(providerContext, mediaTypeName, link, signal);
  const output: Stream[] = [];
  const seen = new Set<string>();

  for (const item of streams) {
    if (!isMultiMovies(item)) continue;
    const url = String(item?.url || "").trim();
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);

    const behavior = item.behaviorHints || {};
    const headers = behavior.proxyHeaders?.request;
    const quality = qualityOf(item);
    const name = String(item.name || "MultiMoviesProvider").replace(/\s*•\s*CNCVerse Bridge/i, "").trim();
    const description = String(item.title || "");
    const audio = description.match(/Audio:\s*([^\n]+)/i)?.[1]?.trim();

    output.push({
      server: name || "MultiMovies",
      link: url,
      type: mediaType(url),
      ...(quality ? { quality } : {}),
      ...(headers && Object.keys(headers).length ? { headers } : {}),
      ...(subtitleTracks(item) ? { subtitles: subtitleTracks(item) } : {}),
      ...(behavior.notWebReady ? { tag: "Not Web Ready" } : {}),
      ...(audio ? { tags: ["Audio: " + audio] } : {}),
    });
  }

  return output;
}
