import { Stream, ProviderContext } from "../types";
import { channelId, findChannel } from "./channels";

function mediaType(url: string): string {
  const path = new URL(url).pathname.toLowerCase();
  if (path.endsWith(".mpd")) return "mpd";
  if (path.endsWith(".mp4")) return "mp4";
  return "m3u8";
}

export async function getStream({ link, providerContext, signal, isDownload }: {
  link: string; type: string; signal?: AbortSignal; providerContext: ProviderContext; isDownload?: boolean;
}): Promise<Stream[]> {
  const channel = await findChannel(channelId(link), providerContext, signal);
  if (!channel) throw new Error("LiveTGTV: channel is no longer present in the TG Hub playlist");
  if (isDownload) return [];
  return [{
    server: "TG Hub • " + channel.title,
    link: channel.url,
    type: mediaType(channel.url),
    tag: channel.category,
    tags: channel.tags,
  }];
}
