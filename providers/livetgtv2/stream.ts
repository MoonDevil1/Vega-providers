import { ProviderContext, Stream } from "../types";
import { channelId, getSiteChannel, getUserPlaylistSources } from "./channels";

function mediaType(url: string, hint = ""): string {
  // Prefer the real URL extension: this playlist's Kodi hint can say DASH
  // even when the actual resource is an HLS .m3u8 manifest.
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith(".mpd")) return "mpd";
    if (pathname.endsWith(".m3u8")) return "m3u8";
    if (/\.(mp4|m4v|mov)$/.test(pathname)) return "mp4";
  } catch { /* Use the manifest hint for extensionless live URLs. */ }
  const manifest = hint.toLowerCase();
  if (manifest === "mpd" || manifest === "dash") return "mpd";
  if (manifest === "hls" || manifest === "m3u8") return "m3u8";
  return "m3u8";
}

export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string; type: string; signal?: AbortSignal; providerContext: ProviderContext; isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const id = channelId(link);
  const channel = await getSiteChannel(providerContext, id, signal);
  if (!channel) throw new Error("LiveTGTV2: channel was not found in the configured M3U playlist");

  const matches = await getUserPlaylistSources(providerContext, channel, signal);
  if (!matches.length) {
    throw new Error(
      "LiveTGTV2: this channel was not found in your playback playlist. " +
      "Matching uses tvg-id first and the channel name as a fallback. Check your playlist URL in provider settings.",
    );
  }
  const streams: Stream[] = [];
  const seen = new Set<string>();
  for (const source of matches) {
    if (source.drmUnsupported) continue;
    const signature = JSON.stringify([source.url, Object.entries(source.headers).sort(), source.drm]);
    if (seen.has(signature)) continue;
    seen.add(signature);
    streams.push({
      server: "LiveTGTV 2 • " + channel.title + (streams.length ? " • " + (streams.length + 1) : ""),
      link: source.url,
      type: mediaType(source.url, source.manifestType),
      tag: channel.category,
      tags: [channel.category, channel.language].filter(Boolean),
      ...(Object.keys(source.headers).length ? { headers: source.headers } : {}),
      ...(source.drm ? { drm: source.drm } : {}),
    });
  }
  if (!streams.length && matches.some((source) => source.drmUnsupported)) {
    throw new Error("LiveTGTV2: this channel uses DRM that this provider parser cannot currently describe.");
  }
  return streams;
}
