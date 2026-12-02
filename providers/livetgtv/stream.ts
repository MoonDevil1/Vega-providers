import { Stream, ProviderContext } from "../types";
import {
  channelId,
  findChannel,
  loadChannelSources,
  loadFallbackSources,
  sourceDrm,
  Source,
} from "./playlist";

function streamType(source: Source, drm: ReturnType<typeof sourceDrm>, isDownload: boolean): string {
  const hint = (source.properties["inputstream.adaptive.manifest_type"] || "").toLowerCase();
  const url = source.url.toLowerCase();
  if (hint === "mpd" || /\.mpd(?:[?/#]|$)/i.test(url)) return "mpd";
  if (hint === "hls" || /\.m3u8(?:[?/#]|$)/i.test(url)) return "m3u8";
  if (/\.(?:mp4|m4v)(?:[?/#]|$)/i.test(url)) return "mp4";
  return drm ? "mpd" : isDownload ? "mp4" : "m3u8";
}

function sourceFingerprint(source: Source, drm: ReturnType<typeof sourceDrm>): string {
  return JSON.stringify([
    source.url,
    Object.entries(source.headers).sort(([a], [b]) => a.localeCompare(b)),
    drm || null,
  ]);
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
  const sources = await loadChannelSources(id, providerContext, signal);
  if (!sources.length) throw new Error("LiveTGTV: channel is no longer available");

  const channel = await findChannel(id, providerContext) || sources[0].channel;
  const fallbackCandidates = isDownload
    ? []
    : await loadFallbackSources(channel, providerContext, signal);
  const fallbackSources = fallbackCandidates.filter((source) => {
    try {
      if (sourceDrm(source)) return false;
      return !Object.keys(source.headers).some((name) =>
        /^(cookie|authorization)$/i.test(name)
      );
    } catch {
      return false;
    }
  });
  const allSources = sources.concat(fallbackSources);
  const streams: Stream[] = [];
  const seen = new Set<string>();
  let invalid = false;

  for (const source of allSources) {
    try {
      const drm = sourceDrm(source);
      if (isDownload && drm) continue;
      const type = streamType(source, drm, !!isDownload);
      const fingerprint = sourceFingerprint(source, drm);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);

      const headers = Object.keys(source.headers).length ? source.headers : undefined;
      const isFallback = fallbackSources.includes(source);
      streams.push({
        server: (isFallback ? "LiveTGTV Backup" : source.group || "LiveTGTV") + " • " + type.toUpperCase(),
        link: source.url,
        type,
        quality: "Auto",
        ...(headers ? { headers } : {}),
        ...(drm ? { drm } : {}),
      });
    } catch {
      invalid = true;
    }
  }

  if (!streams.length && invalid) {
    throw new Error("LiveTGTV: no source has a supported DRM configuration");
  }

  const preferredType = isDownload ? "mp4" : "m3u8";
  return streams.sort((a, b) =>
    Number(b.type === preferredType) - Number(a.type === preferredType)
  );
}
