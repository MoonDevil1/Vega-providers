import { Stream, StreamDrm, ProviderContext } from "../types";
import { channelId, findChannel } from "./playlist";
import { publicChannelUrl } from "./official";

function parseJson(value: unknown): any {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function normalizeDrm(value: any): StreamDrm | undefined {
  if (!value || typeof value !== "object") return undefined;
  const type = String(value.type || "").toLowerCase();

  if (type === "clearkey") {
    const sourceKeys = value.clearKeys && typeof value.clearKeys === "object"
      ? value.clearKeys
      : value.keyId && value.key
        ? { [String(value.keyId)]: String(value.key) }
        : undefined;
    if (!sourceKeys) return undefined;

    const entries = Object.entries(sourceKeys);
    if (!entries.length || entries.some(([id, key]) =>
      !/^[0-9a-f]{32}$/i.test(id) || typeof key !== "string" || !/^[0-9a-f]{32}$/i.test(key)
    )) return undefined;

    const clearKeys: Record<string, string> = {};
    for (const [id, key] of entries) clearKeys[id.toLowerCase()] = key.toLowerCase();
    return { type: "clearkey", clearKeys };
  }

  if (
    (type === "widevine" || type === "playready" || type === "fairplay") &&
    typeof value.licenseServer === "string" &&
    /^https:\/\//i.test(value.licenseServer)
  ) {
    return {
      type,
      licenseServer: value.licenseServer,
      ...(value.headers && typeof value.headers === "object" ? { headers: value.headers } : {}),
    };
  }

  return undefined;
}

function mediaType(url: string, fallback: string, drm?: StreamDrm): string {
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (/\.mpd$/i.test(path)) return "mpd";
    if (/\.m3u8?$/i.test(path)) return "m3u8";
    if (/\.mp4$/i.test(path)) return "mp4";
  } catch {
    // The URL is validated before this helper is called.
  }
  return fallback || (drm ? "mpd" : "m3u8");
}

function absoluteHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.trim();
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

/**
 * Use LiveTGTV's documented resolver immediately before playback. It returns
 * signed URLs with their current DRM data, avoiding stale playlist cookies
 * and browser-blocked User-Agent/Cookie request headers in Desktop WebViews.
 */
async function getOfficialStreams(
  tvgIds: string[],
  fallbackType: string,
  channelTitle: string,
  category: string,
  tags: string[],
  providerContext: ProviderContext,
  signal?: AbortSignal,
  isDownload?: boolean,
): Promise<Stream[]> {
  const ids = Array.from(new Set(tvgIds.map((id) => String(id || "").trim())))
    .filter((id) => /^[a-z0-9_-]+$/i.test(id))
    .slice(0, 4);
  const streams: Stream[] = [];
  const seen = new Set<string>();

  for (const id of ids) {
    try {
      const response = await providerContext.axios.get(publicChannelUrl(id), {
        headers: {
          ...providerContext.commonHeaders,
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
        responseType: "json",
        timeout: 12000,
        ...(signal ? { signal } : {}),
      });
      const data = parseJson(response.data);
      if (!data || typeof data !== "object") continue;

      const rawDrm = data.drm;
      const drm = normalizeDrm(rawDrm);
      if (rawDrm && !drm) continue;
      if (isDownload && drm) continue;

      const sources = Array.isArray(data.sources) ? data.sources : [];
      for (const item of sources) {
        const rawUrl = typeof item === "string" ? item : item?.url || item?.link || item?.source;
        const url = absoluteHttpUrl(rawUrl);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        let host = "LiveTGTV";
        try {
          host = new URL(url).hostname;
        } catch {
          // absoluteHttpUrl already validated this URL.
        }
        streams.push({
          server: "LiveTGTV Official • " + (channelTitle || data.name || "Channel") + " • " + host,
          link: url,
          type: mediaType(url, fallbackType, drm),
          ...(drm ? { drm } : {}),
          tag: category,
          tags,
        });
      }
    } catch {
      // The channel may be absent from the resolver or temporarily offline.
      // Keep checking alternate tvg-ids and preserve the playlist fallback.
    }
    if (streams.length >= 4) break;
  }

  return streams;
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
  // Refresh the catalogue at playback time so every resolver request is based
  // on the current tvg-id and every playlist fallback has fresh headers.
  const channel = await findChannel(id, providerContext, signal, true);
  if (!channel) throw new Error("LiveTGTV: channel is no longer in the playlist");

  const fallbackType = channel.sources[0]?.type || "mpd";
  const officialIds = [channel.tvgId, ...channel.tvgIds].filter(Boolean);
  const officialStreams = await getOfficialStreams(
    officialIds,
    fallbackType,
    channel.title,
    channel.category,
    channel.tags,
    providerContext,
    signal,
    isDownload,
  );

  // Preserve the M3U entries as alternate servers and as a fallback whenever
  // the official resolver does not know an ID or is temporarily unavailable.
  const playlistStreams = channel.sources
    .filter((source) => !(isDownload && source.drm))
    .map((source, index) => ({
      server: "LiveTGTV Playlist • Server " + (index + 1) +
        " • " + (() => {
          try {
            return new URL(source.url).hostname;
          } catch {
            return "Provider";
          }
        })() +
        " • " + source.type.toUpperCase(),
      link: source.url,
      type: source.type,
      ...(source.headers ? { headers: source.headers } : {}),
      ...(source.drm ? { drm: source.drm } : {}),
      tag: channel.category,
      tags: channel.tags,
    }));

  const streams = [...officialStreams, ...playlistStreams];
  if (!streams.length && !isDownload) {
    throw new Error("LiveTGTV: this channel has no playable source in the official API or playlist");
  }
  return streams;
}
