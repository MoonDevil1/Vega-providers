import { Info, Link, ProviderContext } from "../types";
import { channelId, channelLink } from "./channels";
import { getChannelCategories, getChannelRecord } from "./api";
import { channelImage } from "./images";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const [channel, allCategories] = await Promise.all([
    getChannelRecord(providerContext, id),
    getChannelCategories(providerContext),
  ]);
  if (!channel) throw new Error("LiveTGTV: channel is no longer present in the available playlists");

  const linkList: Link[] = [
    { title: "Now Playing", directLinks: [{ title: channel.name, link: channelLink(channel.id), type: "series" }] },
    { title: "All Channels", episodesLink: "channels|all|" + encodeURIComponent(channel.id) },
    ...allCategories.map((category) => ({
      title: category,
      episodesLink: "channels|category=" + encodeURIComponent(category) + "|" + encodeURIComponent(channel.id),
    })),
  ];

  return {
    title: channel.name,
    image: channelImage(channel.logo, "backdrop"),
    poster: channelImage(channel.logo, "poster"),
    synopsis: [channel.category, channel.language, channel.tvgId].filter(Boolean).join(" • ") || "Live TV channel",
    imdbId: "",
    type: "series",
    tags: Array.from(new Set(["Live TV", ...channel.categories, channel.language].filter(Boolean))),
    linkList,
  };
}
