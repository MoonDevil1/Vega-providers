import { Info, Link, ProviderContext } from "../types";
import { channelId, channelLink, getChannelCategories, getChannelRecord } from "./channels";

function categoryEpisodesLink(category: string, currentId: string): string {
  return "livetgtv2-channels|" + encodeURIComponent(category) + "|" + encodeURIComponent(currentId);
}

export async function getMeta({ link, providerContext, signal }: {
  link: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const [channel, categories] = await Promise.all([
    getChannelRecord(providerContext, id, signal),
    getChannelCategories(providerContext, signal),
  ]);
  if (!channel) throw new Error("LiveTGTV 2: channel is no longer present in your configured playlist.");

  const links: Link[] = [
    {
      title: "Now Playing",
      directLinks: [{ title: channel.name, link: channelLink(channel.id), type: "series" }],
    },
    ...categories.map((category) => ({
      title: category,
      episodesLink: categoryEpisodesLink(category, channel.id),
    })),
  ];

  return {
    title: channel.name,
    image: channel.logo,
    poster: channel.logo,
    logo: channel.logo,
    synopsis: [channel.category, channel.language, channel.tvgId].filter(Boolean).join(" • ") || "Live TV channel",
    imdbId: "",
    type: "series",
    tags: Array.from(new Set(["Live TV", ...channel.categories, channel.language].filter(Boolean))),
    linkList: links,
  };
}
