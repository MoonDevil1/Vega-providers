import { ProviderContext, Stream, TextTracks } from "../types";
import { getStreamList, HubStream } from "./api";

function validUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try { const url = new URL(value.trim()); return url.protocol === "https:" || url.protocol === "http:" ? url.href : ""; }
  catch { return ""; }
}
function typeFor(url: string): string {
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.endsWith(".m3u8")) return "m3u8";
    if (path.endsWith(".mpd")) return "mpd";
    if (/\.(mp4|m4v|mkv|webm)$/i.test(path)) return "mp4";
  } catch {}
  return "mp4";
}
function subtitlesFor(items: any): TextTracks | undefined {
  if (!Array.isArray(items)) return undefined;
  const tracks = items.flatMap((item: any) => {
    const uri = validUrl(item?.url || item?.uri);
    if (!uri) return [];
    const format = String(item?.type || item?.format || "").toLowerCase();
    return [{ title: String(item?.name || item?.title || "Subtitles"), language: String(item?.lang || item?.language || "und"),
      type: format.includes("srt") ? "application/x-subrip" as const : format.includes("ttml") ? "application/ttml+xml" as const : "text/vtt" as const, uri }];
  });
  return tracks.length ? tracks : undefined;
}
function toStream(item: HubStream, index: number): Stream | undefined {
  const link = validUrl(item.url);
  if (!link || item.externalUrl) return undefined;
  const label = String(item.name || item.title || "Stream " + (index + 1)).replace(/\s*•\s*CNCVerse Bridge/i, "").trim();
  const quality = String(item.quality || label).match(/(?:2160|1440|1080|720|576|540|480|360)p?/i)?.[0]?.replace(/p$/i, "");
  const headers = item.headers && typeof item.headers === "object" ? item.headers : undefined;
  const subtitles = subtitlesFor(item.subtitles);
  const filename = String(item.behaviorHints?.filename || "");
  return {
    server: label || "HDHub4u",
    link,
    type: typeFor(link),
    ...(quality ? { quality } : {}),
    ...(headers ? { headers } : {}),
    ...(subtitles ? { subtitles } : {}),
    tag: "HDHub4u",
    tags: [filename ? filename : "CNCVerse source"],
  };
}
export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string; type: string; providerContext: ProviderContext; signal?: AbortSignal; isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const streams = await getStreamList(providerContext, link, signal);
  const output: Stream[] = [];
  const seen = new Set<string>();
  for (const item of streams) {
    const mapped = toStream(item, output.length);
    if (mapped && !seen.has(mapped.link)) { seen.add(mapped.link); output.push(mapped); }
  }
  if (!output.length) throw new Error("HDHub4u: CNCVerse returned no playable direct streams");
  return output;
}
