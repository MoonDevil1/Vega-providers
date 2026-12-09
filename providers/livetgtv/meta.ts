import { Info, ProviderContext } from "../types";
import { channelId, channelLink, channels, findChannel } from "./playlist";
import { desktopLogoUrl } from "./logo";
import { officialArtworkMap, officialLogoFor } from "./official";

/**
 * Each channel is exposed as a selectable direct-link row. Setting the row
 * type to "series" makes Vega Desktop show its existing episode sidebar,
 * which becomes the in-player channel picker.
 */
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
  const [channel, allChannels, artwork] = await Promise.all([
    findChannel(id, providerContext, signal),
    channels(providerContext, signal),
    officialArtworkMap(providerContext, signal),
  ]);

  if (!channel) {
    throw new Error("LiveTGTV: channel is no longer available");
  }

  // Keep the channel the user clicked first, then list every other channel.
  const orderedChannels = [
    channel,
    ...allChannels.filter((item) => item.id !== channel.id),
  ];
  const groups = channel.groups.length ? channel.groups : ["Live TV"];
  const channelImage = officialLogoFor(channel.title, artwork, channel.tvgIds);
  const directLinks = orderedChannels.map((item) => ({
    title: item.title,
    link: channelLink(item.id),
    type: "series" as const,
    image: desktopLogoUrl(officialLogoFor(item.title, artwork, item.tvgIds)),
    description: item.category || item.groups[0] || "Live TV",
  }));

  return {
    title: channel.title,
    image: desktopLogoUrl(channelImage, "backdrop"),
    poster: desktopLogoUrl(channelImage, "poster"),
    synopsis: "Watch " + channel.title + " live. Open the episode sidebar in the player to switch channels.",
    imdbId: "",
    type: "series",
    tags: Array.from(new Set(["Live TV", ...groups])),
    linkList: [{
      title: "All Channels",
      directLinks,
    }],
  };
}
