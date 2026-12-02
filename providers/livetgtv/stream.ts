import { Stream, ProviderContext, StreamDrm } from "../types";
import {
  channelId,
  getChannelApiId,
  getSitePlayerConfig,
  getSiteStreamDrm,
  signedPlayerUrl,
  website,
} from "./site";

type StreamServer = {
  label: string;
  urls: string[];
  cookie?: string;
  drm?: StreamDrm;
};

function streamType(url: string, drm?: StreamDrm): string {
  const value = url.toLowerCase();
  if (/\.mpd(?:[?/#]|$)/i.test(value)) return "mpd";
  if (/\.m3u8(?:[?/#]|$)/i.test(value)) return "m3u8";
  if (/\.(?:mp4|m4v)(?:[?/#]|$)/i.test(value)) return "mp4";
  return drm ? "mpd" : "m3u8";
}

function makeHeaders(channelApiId: string, cookie?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Referer: website + "/embed/" + encodeURIComponent(channelApiId),
    Origin: website,
  };
  // TG TV's iframe appends this token to every manifest and segment URL.
  // Supplying it as a Cookie also lets native request engines authenticate
  // segment requests after they resolve relative URLs from the manifest.
  if (cookie) headers.Cookie = cookie;
  return headers;
}

function collectServers(config: Awaited<ReturnType<typeof getSitePlayerConfig>>): StreamServer[] {
  const servers: StreamServer[] = [];
  const primaryDrm = getSiteStreamDrm(config.clearKeys);
  if (config.urls.length) {
    servers.push({
      label: "TG TV • Server 1",
      urls: config.urls,
      cookie: config.cookie,
      drm: primaryDrm,
    });
  }

  for (let index = 0; index < (config.backups || []).length; index++) {
    const backup = config.backups![index];
    if (!backup.urls?.length) continue;
    const drm = getSiteStreamDrm(backup.clearKeys, backup.keyId, backup.key);
    servers.push({
      label: "TG TV • " + (backup.label || "Server " + (index + 2)),
      urls: backup.urls,
      cookie: backup.cookie || config.cookie,
      drm,
    });
  }
  return servers;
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
  const apiId = getChannelApiId(id);
  if (!apiId) throw new Error("LiveTGTV: invalid site channel ID");

  // This is the exact server function used by TG TV's /embed and /watch pages.
  // It resolves their signed DASH/HLS URLs and ClearKey config; no M3U is read.
  const config = await getSitePlayerConfig(apiId, providerContext, signal);
  if (config.id && config.id !== apiId) {
    throw new Error("LiveTGTV: site returned a different channel stream");
  }

  const streams: Stream[] = [];
  const seen = new Set<string>();

  for (const server of collectServers(config)) {
    for (const rawUrl of server.urls) {
      const url = signedPlayerUrl(rawUrl, server.cookie);
      const drm = server.drm;
      if (isDownload && drm) continue;
      const headers = makeHeaders(apiId, server.cookie);
      const fingerprint = JSON.stringify([url, headers, drm || null]);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      streams.push({
        server: server.label + " • " + streamType(url, drm).toUpperCase(),
        link: url,
        type: streamType(url, drm),
        headers,
        ...(drm ? { drm } : {}),
      });
    }
  }

  // Download requests may intentionally omit DRM-protected streams.
  // An empty list is correct in that case; ordinary playback receives at
  // least one URL because parseSitePlayerResponse validates the site result.
  return streams;
}
