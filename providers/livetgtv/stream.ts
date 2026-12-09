import { Stream, StreamDrm, ProviderContext } from "../types";
import { apiBase } from "./channels";
import { channelId, findChannel } from "./channels";

function parseJson(value: unknown): any {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return undefined; }
}

function normalizeDrm(value: any): StreamDrm | undefined {
  if (!value || typeof value !== "object" || String(value.type || "").toLowerCase() !== "clearkey") return undefined;
  const sourceKeys = value.clearKeys && typeof value.clearKeys === "object"
    ? value.clearKeys
    : value.keyId && value.key ? { [String(value.keyId)]: String(value.key) } : undefined;
  if (!sourceKeys) return undefined;
  const clearKeys: Record<string, string> = {};
  for (const [id, key] of Object.entries(sourceKeys)) {
    if (!/^[0-9a-f]{32}$/i.test(id) || typeof key !== "string" || !/^[0-9a-f]{32}$/i.test(key)) return undefined;
    clearKeys[id.toLowerCase()] = key.toLowerCase();
  }
  return Object.keys(clearKeys).length ? { type: "clearkey", clearKeys } : undefined;
}

function mediaType(url: string, drm?: StreamDrm): string {
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (path.endsWith(".mpd")) return "mpd";
    if (path.endsWith(".m3u8") || path.endsWith(".m3u")) return "m3u8";
    if (path.endsWith(".mp4")) return "mp4";
  } catch { /* Validated below. */ }
  return drm ? "mpd" : "m3u8";
}

function validUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
}

/** Resolve fresh signed playback URLs directly from the LiveTGTV website API. */
export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string; type: string; signal?: AbortSignal; providerContext: ProviderContext; isDownload?: boolean;
}): Promise<Stream[]> {
  const id = channelId(link);
  const channel = await findChannel(id, providerContext, signal);
  if (!channel) throw new Error("LiveTGTV: channel is no longer available on the website");

  const response = await providerContext.axios.get(
    apiBase + "/channels/" + encodeURIComponent(id),
    {
      headers: { ...providerContext.commonHeaders, Accept: "application/json", "Cache-Control": "no-cache" },
      responseType: "json",
      timeout: 15000,
      ...(signal ? { signal } : {}),
    },
  );
  const data = parseJson(response.data);
  if (!data || typeof data !== "object") throw new Error("LiveTGTV: website did not return channel playback data");

  const rawDrm = data.drm;
  const drm = normalizeDrm(rawDrm);
  if (rawDrm && !drm) throw new Error("LiveTGTV: unsupported or invalid DRM data returned by website");
  if (isDownload && drm) return [];

  const sources = Array.isArray(data.sources) ? data.sources : [];
  const seen = new Set<string>();
  const streams: Stream[] = [];
  for (const source of sources) {
    const url = validUrl(typeof source === "string" ? source : source?.url || source?.link || source?.source);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const host = new URL(url).hostname;
    streams.push({
      server: "LiveTGTV • " + channel.title + " • " + host,
      link: url,
      type: mediaType(url, drm),
      ...(drm ? { drm } : {}),
      tag: channel.category,
      tags: channel.tags,
    });
  }
  if (!streams.length && !isDownload) {
    throw new Error("LiveTGTV: the website currently has no playable source for this channel");
  }
  return streams;
}
