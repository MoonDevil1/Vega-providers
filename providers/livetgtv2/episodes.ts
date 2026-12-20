import { EpisodeLink, ProviderContext } from "../types";
import { SiteChannel, channelLink, getSiteChannels } from "./channels";

function parseSelection(value: string): { category?: string; currentId: string } {
  const parts = String(value || "").split("|");
  if (parts[0] !== "channels" || parts.length < 2) {
    throw new Error("LiveTGTV2: invalid channel-list selection");
  }
  const categoryPart = parts[1];
  let category: string | undefined;
  if (categoryPart !== "all") {
    const match = categoryPart.match(/^category=(.*)$/);
    if (!match) throw new Error("LiveTGTV2: invalid channel category");
    try { category = decodeURIComponent(match[1]); } catch { category = match[1]; }
  }
  let currentId = parts.slice(2).join("|");
  try { currentId = decodeURIComponent(currentId); } catch { /* Keep the opaque ID. */ }
  return { category, currentId };
}

export async function getEpisodes({ url, providerContext, signal }: {
  url: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<EpisodeLink[]> {
  const { category, currentId } = parseSelection(url);
  const all = await getSiteChannels(providerContext, signal);
  const items: SiteChannel[] = category
    ? all.filter((item) => item.category.toLowerCase() === category.toLowerCase())
    : all;
  items.sort((a, b) => a.id === currentId ? -1 : b.id === currentId ? 1 : 0);
  return items.map((item) => ({
    title: item.title,
    link: channelLink(item.id),
    image: item.logo,
    description: [item.category, item.language, item.tvgId].filter(Boolean).join(" • ") || "Live TV",
  }));
}
