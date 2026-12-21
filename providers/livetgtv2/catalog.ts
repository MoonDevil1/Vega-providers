import { Catalog, ProviderContext } from "../types";
import { getSiteChannels } from "./channels";

export async function catalog({ providerContext, signal }: {
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Catalog[]> {
  const channels = await getSiteChannels(providerContext, signal);
  const categories = Array.from(new Set(channels.map((channel) => channel.category.trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b));
  return categories.map((category) => ({
    title: category,
    filter: "category:" + encodeURIComponent(category),
  }));
}

export function genres(): Catalog[] {
  return [];
}
