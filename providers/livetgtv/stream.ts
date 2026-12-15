import { Stream, ProviderContext } from "../types";
import { channelId } from "./channels";
import { resolveChannelRecords } from "./api";

function mediaType(url: string, hint = ""): string {
  const kind = String(hint || "").toLowerCase();
  if (kind === "mpd" || kind === "dash") return "mpd";
  if (kind === "hls" || kind === "m3u8") return "m3u8";
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.endsWith(".mpd")) return "mpd";
    if (path.endsWith(".mp4") || path.endsWith(".m4v")) return "mp4";
  } catch { /* Invalid URLs are filtered while parsing the playlist. */ }
  return "m3u8";
}

function compatibilityRank(stream: Stream): number {
  // Prefer clear HLS for broad desktop compatibility, then direct MP4.
  // Keep DASH/ClearKey alternatives available for clients that support them.
  const mediaRank = stream.type === "m3u8" ? 0 : stream.type === "mp4" ? 1 : 2;
  return mediaRank + (stream.drm ? 3 : 0);
}

export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string; type: string; signal?: AbortSignal; providerContext: ProviderContext; isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const id = channelId(link);
  const matches = await resolveChannelRecords(id, providerContext, signal);
  if (!matches.length) throw new Error("LiveTGTV: channel is no longer present in the TG Hub playlist");

  const streams: Stream[] = [];
  const seen = new Set<string>();
  for (const channel of matches) {
    if (channel.drmUnsupported || channel.requiresAuthorization) continue;
    const fingerprint = JSON.stringify([channel.url, Object.entries(channel.headers).sort(), channel.drm]);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    streams.push({
      server: matches.length > 1 ? "TG Hub • " + channel.category + " • " + (streams.length + 1) : "TG Hub • " + channel.title,
      link: channel.url,
      type: mediaType(channel.url, channel.manifestType),
      tag: channel.category,
      tags: channel.tags,
      ...(Object.keys(channel.headers).length ? { headers: channel.headers } : {}),
      ...(channel.drm ? { drm: channel.drm } : {}),
    });
  }
  if (!streams.length && matches.some((channel) => channel.drmUnsupported)) {
    throw new Error("LiveTGTV: this channel requires DRM that is not supported by the provider");
  }
  if (!streams.length && matches.some((channel) => channel.requiresAuthorization)) {
    throw new Error("LiveTGTV: this channel requires Cookie or Authorization headers that are missing from its playlist entry");
  }
  return streams.sort((a, b) => compatibilityRank(a) - compatibilityRank(b));
}
