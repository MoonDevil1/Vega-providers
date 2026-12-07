import { ProviderContext, Stream, StreamDrm, TextTracks } from "../types";
import { BridgeStream, decodeCncId, getStreamList, isCncId } from "./api";

function validUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function mediaType(value: string): string {
  try {
    const path = new URL(value).pathname.toLowerCase();
    if (path.endsWith(".mpd")) return "mpd";
    if (path.endsWith(".m3u8") || path.endsWith(".m3u")) return "m3u8";
    if (path.endsWith(".mp4")) return "mp4";
  } catch {
    // URL was validated earlier.
  }
  return "m3u8";
}

function sourceHeaders(stream: BridgeStream, source: any): Record<string, string> | undefined {
  const behavior = stream.behaviorHints || {};
  const proxyHeaders = behavior.proxyHeaders?.request || {};
  const directHeaders = stream.headers && typeof stream.headers === "object"
    ? stream.headers
    : {};
  const encodedHeaders = source?.headers && typeof source.headers === "object"
    ? source.headers
    : {};
  const result: Record<string, string> = {};
  for (const group of [encodedHeaders, directHeaders, proxyHeaders]) {
    for (const [key, value] of Object.entries(group)) {
      if (value !== undefined && value !== null && String(value).trim()) {
        result[key] = String(value);
      }
    }
  }
  if (source?.userAgent && !result["User-Agent"]) result["User-Agent"] = String(source.userAgent);
  if (source?.cookie && !result.Cookie) result.Cookie = String(source.cookie);
  return Object.keys(result).length ? result : undefined;
}

function normalizeDrm(stream: BridgeStream, source: any): StreamDrm | undefined {
  const raw = stream.drm || stream.behaviorHints?.drm || source?.drm;
  if (raw && typeof raw === "object") {
    const kind = String(raw.type || "").toLowerCase();
    if (kind === "clearkey") {
      const rawKeys = raw.clearKeys || raw.keys || raw.drmKeys;
      if (rawKeys && typeof rawKeys === "object") {
        const clearKeys: Record<string, string> = {};
        for (const [keyId, key] of Object.entries(rawKeys)) {
          if (/^[0-9a-f]{32}$/i.test(keyId) && typeof key === "string" && /^[0-9a-f]{32}$/i.test(key)) {
            clearKeys[keyId.toLowerCase()] = key.toLowerCase();
          }
        }
        if (Object.keys(clearKeys).length) return { type: "clearkey", clearKeys };
      }
    }
    if (
      (kind === "widevine" || kind === "playready" || kind === "fairplay") &&
      validUrl(raw.licenseServer || raw.licenseUrl)
    ) {
      return {
        type: kind,
        licenseServer: validUrl(raw.licenseServer || raw.licenseUrl),
        ...(raw.headers && typeof raw.headers === "object" ? { headers: raw.headers } : {}),
      };
    }
  }

  const candidateKeys = source?.drmKeys;
  if (candidateKeys && typeof candidateKeys === "object") {
    const clearKeys: Record<string, string> = {};
    for (const [keyId, key] of Object.entries(candidateKeys)) {
      if (/^[0-9a-f]{32}$/i.test(keyId) && typeof key === "string" && /^[0-9a-f]{32}$/i.test(key)) {
        clearKeys[keyId.toLowerCase()] = key.toLowerCase();
      }
    }
    if (Object.keys(clearKeys).length) return { type: "clearkey", clearKeys };
  }
  if (
    /^[0-9a-f]{32}$/i.test(String(source?.keyId || "")) &&
    /^[0-9a-f]{32}$/i.test(String(source?.key || ""))
  ) {
    return {
      type: "clearkey",
      clearKeys: { [String(source.keyId).toLowerCase()]: String(source.key).toLowerCase() },
    };
  }
  return undefined;
}

function subtitlesFor(stream: BridgeStream): TextTracks | undefined {
  if (!Array.isArray(stream.subtitles)) return undefined;
  const tracks = stream.subtitles.flatMap((item: any) => {
    const uri = validUrl(item?.uri || item?.url || item?.link);
    if (!uri) return [];
    const format = String(item?.type || item?.format || "").toLowerCase();
    const type =
      format.includes("ttml") || format === "dfxp" ? "application/ttml+xml" :
      format.includes("subrip") || format === "srt" ? "application/x-subrip" :
      "text/vtt";
    return [{
      title: String(item?.title || item?.name || item?.language || "Subtitles"),
      language: String(item?.language || item?.lang || "und"),
      type,
      uri,
    }];
  });
  return tracks.length ? tracks : undefined;
}

function streamQuality(stream: BridgeStream): string | undefined {
  const value = String(stream.quality || stream.title || stream.name || "");
  const match = value.match(/(?:^|\D)(2160|1440|1080|720|576|540|480|360)p?/i);
  return match?.[1];
}

function toStream(stream: BridgeStream, index: number, source: any): Stream | undefined {
  const url = validUrl(stream.url);
  if (!url || stream.externalUrl) return undefined;
  const behavior = stream.behaviorHints || {};
  const quality = streamQuality(stream);
  const text = String(stream.name || stream.title || "");
  const label = quality ? quality + "p" : /auto/i.test(text) ? "Auto" : "Stream " + (index + 1);
  const kind = mediaType(url).toUpperCase();
  const headers = sourceHeaders(stream, source);
  const drm = normalizeDrm(stream, source);
  const tags = ["LIVE"];
  if (behavior.notWebReady === true) tags.push("Not Web Ready");
  if (behavior.filename) tags.push(String(behavior.filename));
  return {
    server: "Jio TV Plus • " + label + " • " + kind,
    link: url,
    type: mediaType(url),
    ...(quality ? { quality } : {}),
    ...(headers ? { headers } : {}),
    ...(drm ? { drm } : {}),
    ...(subtitlesFor(stream) ? { subtitles: subtitlesFor(stream) } : {}),
    tag: "LIVE",
    tags,
  };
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
  if (isDownload) return [];
  if (!isCncId(link)) throw new Error("Jio TV Plus: invalid channel identifier");
  const sourcePayload = decodeCncId(link);
  const source = sourcePayload.find((item) => item && typeof item === "object") || {};
  const streams = await getStreamList(providerContext, link, signal);
  const output: Stream[] = [];
  const seen = new Set<string>();
  for (const item of streams) {
    const mapped = toStream(item, output.length, source);
    if (!mapped || seen.has(mapped.link)) continue;
    seen.add(mapped.link);
    output.push(mapped);
  }
  if (!output.length) {
    throw new Error("Jio TV Plus: CNCVerse returned no playable stream for this channel");
  }
  return output;
}
