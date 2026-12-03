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

function isSiteProxyUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === website && url.pathname === "/api/public/v2/proxy";
  } catch {
    return false;
  }
}

function makeHeaders(
  channelApiId: string,
  url: string,
  cookie?: string,
): Record<string, string> | undefined {
  // Sony MAX HD is served through TG TV's own HLS relay. Vega Desktop fetches
  // that relay through its local media proxy, outside the site's embed page,
  // so forward the embed's page context for the manifest and rewritten segments.
  // Direct signed CDN URLs stay header-free unless TG TV supplies a cookie.
  if (!cookie && !isSiteProxyUrl(url)) return undefined;
  return {
    Referer: website + "/embed/" + encodeURIComponent(channelApiId),
    Origin: website,
    ...(cookie ? { Cookie: cookie } : {}),
  };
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

  // Fetch the current signed stream sources from TG TV's public V1 channel API.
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
      const headers = makeHeaders(apiId, url, server.cookie);
      const fingerprint = JSON.stringify([url, headers || null, drm || null]);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      streams.push({
        server: server.label + " • " + streamType(url, drm).toUpperCase(),
        link: url,
        type: streamType(url, drm),
        ...(headers ? { headers } : {}),
        ...(drm ? { drm } : {}),
      });
    }
  }

  // Download requests may intentionally omit DRM-protected streams.
  // An empty list is correct in that case; ordinary playback receives at
  // least one URL because parseSitePlayerResponse validates the site result.
  return streams;
}
