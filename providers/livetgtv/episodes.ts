import { EpisodeLink, ProviderContext } from "../types";
import { channelId, channels, channelsByCategory, Channel } from "./channels";
import { channelImage } from "./images";

function parseSelection(value: string): { category?: string; currentId: string } {
  const parts = String(value || "").split("|");
  if (parts[0] !== "channels" || parts.length < 3) throw new Error("LiveTGTV: invalid channel-list selection");
  let category: string | undefined;
  if (parts[1] !== "all") {
    const match = parts[1].match(/^category=(.*)$/);
    if (!match) throw new Error("LiveTGTV: invalid channel category");
    try { category = decodeURIComponent(match[1]); } catch { category = match[1]; }
  }
  let currentId = parts.slice(2).join("|");
  try { currentId = decodeURIComponent(currentId); } catch { /* Keep opaque channel ID. */ }
  return { category, currentId };
}

export async function getEpisodes({ url, providerContext, signal }: {
  url: string; providerContext: ProviderContext; signal?: AbortSignal;
}): Promise<EpisodeLink[]> {
  const { category, currentId } = parseSelection(url);
  const items = category
    ? await channelsByCategory(category, providerContext, signal)
    : await channels(providerContext, signal);
  const unique = new Map<string, Channel>();
  for (const item of items) {
    const previous = unique.get(item.id);
    if (!previous || (!previous.image && item.image)) unique.set(item.id, item);
  }
  const ordered = Array.from(unique.values()).sort((a, b) =>
    a.id === currentId ? -1 : b.id === currentId ? 1 : 0,
  );
  return ordered.map((item) => ({
    title: item.title,
    link: channelId("livetgtv://channel/" + encodeURIComponent(item.id)) ? "livetgtv://channel/" + encodeURIComponent(item.id) : item.id,
    image: channelImage(item.image),
    description: [item.category, item.language, item.tvgId].filter(Boolean).join(" • ") || "Live TV",
  }));
}
