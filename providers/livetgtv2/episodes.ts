import { EpisodeLink, ProviderContext } from "../types";
import { getChannelIndex, channelLink } from "./channels";

function parseSelection(value: string): { category: string; currentId: string } {
  const parts = String(value || "").split("|");
  if (parts[0] !== "livetgtv2-channels" || parts.length < 3) {
    throw new Error("LiveTGTV 2: invalid channel-list selection.");
  }
  let category = parts[1];
  let currentId = parts.slice(2).join("|");
  try { category = decodeURIComponent(category); } catch { /* Keep raw value. */ }
  try { currentId = decodeURIComponent(currentId); } catch { /* Keep opaque channel ID. */ }
  return { category, currentId };
}

export async function getEpisodes({ url, providerContext, signal }: {
  url: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<EpisodeLink[]> {
  const { category, currentId } = parseSelection(url);
  const items = (await getChannelIndex(providerContext, signal))
    .filter((item) => item.categories.some((value) => value.toLowerCase() === category.toLowerCase()));
  items.sort((a, b) => a.id === currentId ? -1 : b.id === currentId ? 1 : 0);
  return items.map((item) => ({
    title: item.name,
    link: channelLink(item.id),
    image: item.logo,
    description: [item.category, item.language, item.tvgId].filter(Boolean).join(" • ") || "Live TV",
  }));
}
