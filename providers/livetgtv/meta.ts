import { Info, ProviderContext } from "../types";
import { channelId, channelLink, channels, findChannel } from "./playlist";
import { desktopLogoUrl } from "./logo";
import { applyWebsiteLogos } from "./site";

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
  const [channel, allChannels] = await Promise.all([
    findChannel(id, providerContext, signal),
    channels(providerContext, signal),
  ]);

  if (!channel) {
    throw new Error("LiveTGTV: channel is no longer available");
  }

  // Keep the channel the user clicked first, then list every other channel.
  const orderedChannels = [
    channel,
    ...allChannels.filter((item) => item.id !== channel.id),
  ];
  const channelsWithLogos = await applyWebsiteLogos(orderedChannels, providerContext);
  const selectedChannel = channelsWithLogos[0];
  const groups = selectedChannel.groups.length ? selectedChannel.groups : ["Live TV"];
  const directLinks = channelsWithLogos.map((item) => ({
    title: item.title,
    link: channelLink(item.id),
    type: "series" as const,
    image: desktopLogoUrl(item.image),
    description: item.category || item.groups[0] || "Live TV",
  }));

  return {
    title: selectedChannel.title,
    image: desktopLogoUrl(selectedChannel.image, "backdrop"),
    poster: desktopLogoUrl(selectedChannel.image, "poster"),
    synopsis: "Watch " + selectedChannel.title + " live. Open the episode sidebar in the player to switch channels.",
    imdbId: "",
    type: "series",
    tags: Array.from(new Set(["Live TV", ...groups])),
    linkList: [{
      title: "All Channels",
      directLinks,
    }],
  };
}
