import { Info, ProviderContext } from "../types";
import { channelId, channelLink, channels, findChannel } from "./channels";
import { channelImage } from "./images";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const [channel, allChannels] = await Promise.all([
    findChannel(id, providerContext, signal), channels(providerContext, signal),
  ]);
  if (!channel) throw new Error("LiveTGTV: channel is no longer present in the TG Hub playlist");
  const unique = new Map<string, typeof allChannels[number]>();
  for (const item of allChannels) if (!unique.has(item.id)) unique.set(item.id, item);
  const ordered = [channel, ...Array.from(unique.values()).filter((item) => item.id !== channel.id)];
  const directLinks = ordered.map((item) => ({
    title: item.title, link: channelLink(item.id), type: "series" as const,
    image: channelImage(item.image), description: [item.category, item.language, item.tvgId].filter(Boolean).join(" • "),
  }));
  return {
    title: channel.title,
    image: channelImage(channel.image, "backdrop"),
    poster: channelImage(channel.image, "poster"),
    synopsis: [channel.category, channel.language, channel.tvgId].filter(Boolean).join(" • ") || "Live TV channel",
    imdbId: "", type: "series", tags: Array.from(new Set(["Live TV", ...channel.tags])),
    linkList: [{ title: "All Channels", directLinks }],
    webUrl: channel.url,
  };
}
