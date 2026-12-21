import { Info, ProviderContext } from "../types";
import { channelId, channelLink, getSiteChannel, getSiteChannels } from "./channels";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const channel = await getSiteChannel(providerContext, id, signal);
  if (!channel) throw new Error("LiveTGTV2: channel is no longer present in the configured playlist");

  const categories = Array.from(new Set((await getSiteChannels(providerContext, signal))
    .map((item) => item.category.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));

  return {
    title: channel.title,
    image: channel.logo,
    poster: channel.logo,
    synopsis: [channel.category, channel.language, channel.tvgId].filter(Boolean).join(" • ") || "Live TV channel",
    imdbId: "",
    type: "series",
    tags: ["Live TV", channel.category, channel.language].filter(Boolean),
    linkList: [
      { title: "Now Playing", directLinks: [{ title: channel.title, link: channelLink(channel.id), type: "series" }] },
      { title: "All Channels", episodesLink: "channels|all|" + encodeURIComponent(channel.id) },
      ...categories.map((category) => ({
        title: category,
        episodesLink: "channels|category=" + encodeURIComponent(category) + "|" + encodeURIComponent(channel.id),
      })),
    ],
  };
}
