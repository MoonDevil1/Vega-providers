import { Info, ProviderContext } from "../types";
import { channelId, findChannel, website } from "./site";
import { desktopLogoUrl } from "./logo";

export async function getMeta({
  link,
  providerContext,
  signal,
}: {
  link: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Info> {
  const id = channelId(link);
  const channel = await findChannel(id, providerContext, signal);
  if (!channel) throw new Error("LiveTGTV: channel is no longer available");

  const groups = channel.groups.length ? channel.groups : ["Live TV"];
  const tags = Array.from(new Set([
    "Live TV",
    ...groups,
    ...(channel.language ? [channel.language] : []),
  ]));
  return {
    title: channel.title,
    image: desktopLogoUrl(channel.image, "backdrop"),
    poster: desktopLogoUrl(channel.image, "poster"),
    synopsis: "Watch " + channel.title + " live.",
    imdbId: "",
    type: "movie",
    tags,
    webUrl: channel.watch || website,
    linkList: [{
      title: "Live TV",
      directLinks: [{ title: "Watch Live", link, type: "movie" }],
    }],
  };
}
