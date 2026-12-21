import { Stream, ProviderContext } from "../types";
import { PLAYBACK_USER_AGENT, channelId } from "./channels";
import { resolveChannelRecords } from "./api";

function mediaType(url: string, hint = ""): string {
  // The actual manifest URL is authoritative. Some playlists incorrectly label
  // every entry as DASH even when the URL points to an HLS .m3u8 manifest.
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.endsWith(".mpd")) return "mpd";
    if (path.endsWith(".m3u8")) return "m3u8";
    if (path.endsWith(".mp4") || path.endsWith(".m4v")) return "mp4";
  } catch { /* Invalid URLs are filtered while parsing the playlist. */ }

  const kind = String(hint || "").toLowerCase();
  if (kind === "mpd" || kind === "dash") return "mpd";
  if (kind === "hls" || kind === "m3u8") return "m3u8";
  return "m3u8";
}

function playbackHeaders(url: string, source: Record<string, string>): Record<string, string> {
  const headers = { "User-Agent": PLAYBACK_USER_AGENT, Accept: "*/*", ...source };
  try {
    const token = new URL(url).searchParams.get("__hdnea__");
    if (token) {
      const cookieKey = Object.keys(headers).find((key) => key.toLowerCase() === "cookie");
      const cookie = cookieKey ? headers[cookieKey] : "";
      if (!/(?:^|;\\s*)__hdnea__=/i.test(cookie)) {
        headers[cookieKey || "Cookie"] = cookie ? cookie + "; __hdnea__=" + token : "__hdnea__=" + token;
      }
    }
  } catch { /* Keep the original URL and playlist headers unchanged. */ }
  return headers;
}

export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string; type: string; signal?: AbortSignal; providerContext: ProviderContext; isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const id = channelId(link);
  const matches = await resolveChannelRecords(id, providerContext, signal);
  if (!matches.length) throw new Error("LiveTGTV: channel was not found in any available playlist");

  const streams: Stream[] = [];
  const seen = new Set<string>();
  for (const channel of matches) {
    if (channel.drmUnsupported || channel.requiresAuthorization) continue;
    const fingerprint = JSON.stringify([channel.url, Object.entries(channel.headers).sort(), channel.drm]);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    streams.push({
      server: matches.length > 1 ? "LiveTGTV • " + channel.category + " • " + (streams.length + 1) : "LiveTGTV • " + channel.title,
      link: channel.url,
      type: mediaType(channel.url, channel.manifestType),
      tag: channel.category,
      tags: channel.tags,
      // Keep playlist-specific headers authoritative; Android UA is the fallback.
      headers: playbackHeaders(channel.url, channel.headers),
      ...(channel.drm ? { drm: channel.drm } : {}),
    });
  }
  if (!streams.length && matches.some((channel) => channel.drmUnsupported)) {
    throw new Error("LiveTGTV: this channel requires DRM that is not supported by the provider");
  }
  if (!streams.length && matches.some((channel) => channel.requiresAuthorization)) {
    throw new Error("LiveTGTV: this channel requires Cookie or Authorization headers that are missing from its playlist entry");
  }
  return streams;
}
