import { Stream, ProviderContext } from "../types";
import { channelId, loadChannelSources, playlistUrl, alternativePlaylistUrl, HUB_PLAYLIST_URL, FALLBACK_PLAYLIST_URL, sourceDrm, Source } from "./playlist";

function streamType(source: Source, drm: ReturnType<typeof sourceDrm>): string {
  const hint = (source.properties["inputstream.adaptive.manifest_type"] || "").toLowerCase();
  const url = source.url.toLowerCase();
  if (hint === "mpd" || /\.mpd(?:[?/#]|$)/i.test(url)) return "mpd";
  if (hint === "hls" || /\.m3u8(?:[?/#]|$)/i.test(url)) return "m3u8";
  if (/\.(?:mp4|m4v)(?:[?/#]|$)/i.test(url)) return "mp4";
  return drm ? "mpd" : "m3u8";
}

function sourceFingerprint(source: Source, drm: ReturnType<typeof sourceDrm>): string {
  return JSON.stringify([
    source.url,
    Object.entries(source.headers).sort(([a], [b]) => a.localeCompare(b)),
    drm || null,
  ]);
}

function sourceLabel(url?: string): string {
  if (url === playlistUrl) return "Primary";
  if (url === alternativePlaylistUrl) return "Backup 1";
  if (url === HUB_PLAYLIST_URL) return "Backup 2";
  if (url === FALLBACK_PLAYLIST_URL) return "Legacy Backup";
  return "Playlist";
}

export async function getStream({
  link,
  providerContext,
  signal,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  const id = channelId(link);
  // Every playback resolves directly from a fresh M3U. Do not depend on the
  // channel JSON API or cached signed URLs/cookies.
  const sources = await loadChannelSources(id, providerContext, signal);
  if (!sources.length) throw new Error("LiveTGTV: channel is no longer available in configured playlists");

  const streams: Stream[] = [];
  const seen = new Set<string>();
  let invalid = false;

  for (const source of sources) {
    try {
      const drm = sourceDrm(source);
      if (isDownload && drm) continue;

      const type = streamType(source, drm);
      const fingerprint = sourceFingerprint(source, drm);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);

      streams.push({
        server: sourceLabel(source.playlistUrl) + " • " + (source.group || "Live TV") + " • " + type.toUpperCase(),
        link: source.url,
        type,
        ...(Object.keys(source.headers).length ? { headers: source.headers } : {}),
        ...(drm ? { drm } : {}),
      });
    } catch {
      invalid = true;
    }
  }

  if (!streams.length && invalid) {
    throw new Error("LiveTGTV: no source has a supported DRM configuration");
  }

  // Keep playlist order: primary first, then alternative and backup feeds.
  // Vega can try the next entry when a preferred stream is unavailable.
  return streams;
}
