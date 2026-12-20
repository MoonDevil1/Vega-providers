import { Stream, ProviderContext } from "../types";
import { channelId, getChannelStreams } from "./channels";

function mediaType(url: string, hint = ""): string {
  const kind = String(hint || "").toLowerCase();
  if (kind === "mpd" || kind === "dash" || kind.includes("dash")) return "mpd";
  if (kind === "hls" || kind === "m3u8" || kind.includes("mpegurl")) return "m3u8";
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.endsWith(".mpd")) return "mpd";
    if (path.endsWith(".mp4") || path.endsWith(".m4v")) return "mp4";
    if (path.endsWith(".m3u8")) return "m3u8";
  } catch {
    // Use the explicit manifest hint or HLS fallback.
  }
  return "m3u8";
}

export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const id = channelId(link);
  const matches = await getChannelStreams(providerContext, id, signal);
  if (!matches.length) {
    throw new Error("LiveTGTV 2: this channel was not found in your configured playlist. Check its tvg-id or channel name.");
  }

  const streams: Stream[] = [];
  const seen = new Set<string>();
  for (const channel of matches) {
    if (channel.drmUnsupported || channel.requiresAuthorization) continue;
    const fingerprint = JSON.stringify([channel.url, Object.entries(channel.headers).sort(), channel.drm]);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    streams.push({
      server: matches.length > 1
        ? "LiveTGTV 2 • " + channel.category + " • " + (streams.length + 1)
        : "LiveTGTV 2 • " + channel.title,
      link: channel.url,
      type: mediaType(channel.url, channel.manifestType),
      tag: channel.category,
      tags: [channel.category, channel.language].filter(Boolean),
      ...(Object.keys(channel.headers).length ? { headers: channel.headers } : {}),
      ...(channel.drm ? { drm: channel.drm } : {}),
    });
  }

  if (!streams.length && matches.some((channel) => channel.drmUnsupported)) {
    throw new Error("LiveTGTV 2: this channel requires DRM that is not supported by the provider.");
  }
  if (!streams.length && matches.some((channel) => channel.requiresAuthorization)) {
    throw new Error("LiveTGTV 2: this channel declares Cookie or Authorization headers, but none were present in its playlist entry.");
  }
  return streams;
}
