import { Stream, StreamDrm, ProviderContext } from "../types";
import { channelId, loadChannels, parseResponseJson } from "./playlist";

const CHANNEL_API_URL = "https://livetgtv.lovable.app/api/public/channels";

type ChannelDetails = {
  sources?: unknown;
  drm?: {
    type?: string;
    keyId?: string;
    key?: string;
    clearKeys?: Record<string, string>;
    licenseServer?: string;
    licenseUrl?: string;
    headers?: Record<string, string>;
    multiDrm?: boolean;
    contentId?: string;
    certificateUrl?: string;
    base64Certificate?: boolean;
  } | null;
  headers?: Record<string, string>;
};

type ApiSource = string | {
  url?: string;
  headers?: Record<string, string>;
  drm?: ChannelDetails["drm"];
};

function apiChannelId(id: string): string {
  return id.replace(/^(?:liveid|tvg):/, "");
}

function streamType(url: string, fallback: string): string {
  const value = url.toLowerCase();
  if (/\.mpd(?:$|[?#])/.test(value)) return "mpd";
  if (/\.m3u8(?:$|[?#])/.test(value)) return "m3u8";
  if (/\.(?:mp4|m4v)(?:$|[?#])/.test(value)) return "mp4";
  return fallback;
}

function normalizeDrm(value: ChannelDetails["drm"]): StreamDrm | undefined {
  if (!value || typeof value !== "object") return undefined;
  const type = String(value.type || "").toLowerCase();
  if (!["widevine", "playready", "clearkey", "fairplay"].includes(type)) return undefined;

  if (type === "clearkey") {
    const keys: Record<string, string> = {};
    if (value.clearKeys && typeof value.clearKeys === "object") {
      for (const [kid, key] of Object.entries(value.clearKeys)) {
        if (/^[a-f\d]{32}$/i.test(kid) && /^[a-f\d]{32}$/i.test(String(key))) {
          keys[kid.toLowerCase()] = String(key).toLowerCase();
        }
      }
    } else if (value.keyId && value.key) {
      if (/^[a-f\d]{32}$/i.test(value.keyId) && /^[a-f\d]{32}$/i.test(value.key)) {
        keys[value.keyId.toLowerCase()] = value.key.toLowerCase();
      }
    }
    return Object.keys(keys).length ? { type: "clearkey", clearKeys: keys } : undefined;
  }

  const licenseServer = value.licenseServer || value.licenseUrl;
  if (!licenseServer) return undefined;
  return {
    type: type as StreamDrm["type"],
    licenseServer,
    ...(value.headers && typeof value.headers === "object" ? { headers: value.headers } : {}),
    ...(value.multiDrm ? { multiDrm: true } : {}),
    ...(value.contentId ? { contentId: value.contentId } : {}),
    ...(value.certificateUrl ? { certificateUrl: value.certificateUrl } : {}),
    ...(value.base64Certificate ? { base64Certificate: true } : {}),
  };
}

function parseDetails(data: unknown): ChannelDetails | null {
  try {
    const value = parseResponseJson(data);
    return value && typeof value === "object" ? value as ChannelDetails : null;
  } catch {
    return null;
  }
}

function validHeaders(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(
    ([key, item]) => key && typeof item === "string" && !/[\r\n]/.test(key + item),
  ));
}

export async function getStream({
  link,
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
  const id = channelId(link);
  if (!id) return [];

  const channel = (await loadChannels(providerContext)).find((item) => item.id === id);
  if (!channel) return [];

  const hasAuthHeader = Object.keys(channel.headers).some((key) =>
    /^(cookie|authorization)$/i.test(key)
  );
  if (channel.requiresAuthorization && !hasAuthHeader) return [];

  let details: ChannelDetails | null = null;
  const apiId = apiChannelId(id);
  if (apiId && !apiId.startsWith("name:")) {
    try {
      const response = await providerContext.axios.get(
        `${CHANNEL_API_URL}/${encodeURIComponent(apiId)}`,
        {
          responseType: "arraybuffer",
          headers: {
            Accept: "application/json",
            "Cache-Control": "no-cache",
            "User-Agent": "Vega-LiveTGTV/1.0",
          },
          timeout: 15000,
          ...(signal ? { signal } : {}),
        },
      );
      details = parseDetails(response.data);
    } catch {
      // Keep the playlist stream as a fallback when the channel detail API is unavailable.
    }
  }

  const apiSources: ApiSource[] = Array.isArray(details?.sources)
    ? details!.sources.filter((source): source is ApiSource =>
        typeof source === "string"
          ? /^https?:\/\//i.test(source.trim())
          : !!source && typeof source === "object" &&
            typeof source.url === "string" && /^https?:\/\//i.test(source.url.trim()),
      )
    : [];
  const entries = apiSources.length
    ? apiSources.map((source) => typeof source === "string"
        ? { url: source.trim(), headers: {}, drm: details?.drm }
        : { url: String(source.url).trim(), headers: validHeaders(source.headers), drm: source.drm ?? details?.drm })
    : (!channel.requiresDrm ? [{ url: channel.url, headers: {}, drm: undefined }] : []);

  const streams: Stream[] = [];
  for (const [index, source] of entries.entries()) {
    const drm = normalizeDrm(source.drm);
    if (isDownload && drm) continue;
    if (channel.requiresDrm && !drm) continue;
    const headers = { ...channel.headers, ...validHeaders(details?.headers), ...source.headers };
    streams.push({
      server: entries.length > 1 ? `LiveTGTV ${index + 1}` : "LiveTGTV (Primary)",
      link: source.url,
      type: streamType(source.url, channel.type),
      quality: "Auto",
      ...(Object.keys(headers).length ? { headers } : {}),
      ...(drm ? { drm } : {}),
    });
  }

  if (!isDownload && channel.fallback) {
    streams.push({
      server: "LiveTGTV (Backup)",
      link: channel.fallback.url,
      type: streamType(channel.fallback.url, channel.fallback.type),
      quality: "Auto",
      ...(Object.keys(channel.fallback.headers).length ? { headers: channel.fallback.headers } : {}),
    });
  }

  return streams.sort((a, b) =>
    Number(b.type === (isDownload ? "mp4" : "m3u8")) -
    Number(a.type === (isDownload ? "mp4" : "m3u8"))
  );
}
