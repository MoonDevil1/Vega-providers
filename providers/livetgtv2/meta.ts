import { Info, ProviderContext } from "../types";
import { channelId, channelLink, getSiteChannel } from "./channels";

export async function getMeta({ link, providerContext, signal }: {
  link: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const channel = await getSiteChannel(providerContext, id, signal);
  if (!channel) throw new Error("LiveTGTV2: channel is no longer present in the site metadata catalogue");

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
      { title: "Movies", episodesLink: "channels|category=Movies|" + encodeURIComponent(channel.id) },
      { title: "Kids", episodesLink: "channels|category=Kids|" + encodeURIComponent(channel.id) },
    ],
  };
}
