import { Stream, ProviderContext } from "../types";
import { channelId, findChannel } from "./playlist";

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
  // Refresh the playlist on every playback request so expiring CDN URLs and
  // cookies are never reused from the catalogue cache.
  const channel = await findChannel(id, providerContext, signal, true);
  if (!channel) throw new Error("LiveTGTV: channel is no longer in the playlist");

  const streams = channel.sources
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

  if (!streams.length && !isDownload) {
    throw new Error("LiveTGTV: this channel has no playable source in the playlist");
  }
  return streams;
}
