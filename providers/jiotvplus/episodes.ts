import { EpisodeLink, ProviderContext } from "../types";
import { BridgeMeta, getCatalogMetas, getChannelCategory } from "./api";

function parseRequest(value: string): { genre?: string; currentId: string } {
  const parts = String(value || "").split("|");
  if (parts[0] !== "channels" || parts.length < 3) {
    throw new Error("Jio TV Plus: invalid channel-list selection");
  }
  let genre: string | undefined;
  if (parts[1] !== "all") {
    const match = parts[1].match(/^genre=(.*)$/);
    if (!match) throw new Error("Jio TV Plus: invalid channel category");
    try {
      genre = decodeURIComponent(match[1]);
    } catch {
      genre = match[1];
    }
  }
  let currentId = parts.slice(2).join("|");
  try {
    currentId = decodeURIComponent(currentId);
  } catch {
    // Keep the original opaque ID if it is not URI encoded.
  }
  return { genre, currentId };
}

export async function getEpisodes({
  url,
  providerContext,
  signal,
}: {
  url: string;
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<EpisodeLink[]> {
  const { genre, currentId } = parseRequest(url);
  const metas = await getCatalogMetas(providerContext, undefined, signal);
  const categorized = genre
    ? metas.filter((meta) => getChannelCategory(meta) === genre)
    : metas;
  const ordered = categorized.slice().sort((a: BridgeMeta, b: BridgeMeta) =>
    a.id === currentId ? -1 : b.id === currentId ? 1 : 0,
  );
  return ordered.map((meta) => ({
    title: String(meta.name || "Live channel"),
    link: meta.id,
    image: String(meta.poster || meta.background || "https://www.jio.com/favicon.ico"),
    description: getChannelCategory(meta),
  }));
}
