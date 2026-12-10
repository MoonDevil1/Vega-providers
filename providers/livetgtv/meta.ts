import { Info, ProviderContext } from "../types";
import { channelId, channelLink, channels, findChannel } from "./channels";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const [channel, allChannels] = await Promise.all([
    findChannel(id, providerContext, signal),
    channels(providerContext, signal),
  ]);
  if (!channel) throw new Error("LiveTGTV: channel is no longer available on the website");

  const ordered = [channel, ...allChannels.filter((item) => item.id !== channel.id)];
  const directLinks = ordered.map((item) => ({
    title: item.title,
    link: channelLink(item.id),
    type: "series" as const,
    image: item.image,
    description: [item.category, item.language, item.status].filter(Boolean).join(" • "),
  }));

  return {
    title: channel.title,
    image: channel.image,
    poster: channel.image,
    synopsis: [channel.category, channel.language, channel.sport, channel.tournament].filter(Boolean).join(" • ") ||
      "Watch " + channel.title + " live on LiveTGTV.",
    imdbId: "",
    type: "series",
    tags: Array.from(new Set(["Live TV", ...channel.tags])),
    linkList: [{ title: "All Channels", directLinks }],
    webUrl: "https://livetgtv.lovable.app/watch/" + encodeURIComponent(channel.id),
  };
}
