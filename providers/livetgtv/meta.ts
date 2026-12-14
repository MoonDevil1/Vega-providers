import { Info, Link, ProviderContext } from "../types";
import { channelId, channelLink, findChannel, categories as getCategories } from "./channels";
import { channelImage } from "./images";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const [channel, allCategories] = await Promise.all([
    findChannel(id, providerContext, signal),
    getCategories(providerContext, signal),
  ]);
  if (!channel) throw new Error("LiveTGTV: channel is no longer present in the TG Hub playlist");

  const linkList: Link[] = [
    { title: "Now Playing", directLinks: [{ title: channel.title, link: channelLink(channel.id), type: "series" }] },
    { title: "All Channels", episodesLink: "channels|all|" + encodeURIComponent(channel.id) },
    ...allCategories.map((category) => ({
      title: category,
      episodesLink: "channels|category=" + encodeURIComponent(category) + "|" + encodeURIComponent(channel.id),
    })),
  ];

  return {
    title: channel.title,
    image: channelImage(channel.image),
    poster: channelImage(channel.image),
    synopsis: [channel.category, channel.language, channel.tvgId].filter(Boolean).join(" • ") || "Live TV channel",
    imdbId: "",
    type: "series",
    tags: Array.from(new Set(["Live TV", channel.category, channel.language].filter(Boolean))),
    linkList,
    webUrl: channel.url,
  };
}
