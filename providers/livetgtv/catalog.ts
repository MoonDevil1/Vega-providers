import { Catalog, ProviderContext } from "../types";
import { channelDirectory, parseChannelsApi } from "./site";

export const catalog = async ({
  providerContext,
  signal,
}: {
  providerContext?: ProviderContext;
  signal?: AbortSignal;
} = {}): Promise<Catalog[]> => {
  const all: Catalog[] = [{ title: "All Channels", filter: "v1:all" }];
  if (!providerContext) return all;
  const directory = await channelDirectory(providerContext, signal);
  return all.concat(directory.categories.map((title) => ({
    title,
    filter: "v1:category:" + encodeURIComponent(title),
  })));
};

export async function genres({
  providerContext,
  signal,
}: {
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Catalog[]> {
  const directory = await channelDirectory(providerContext, signal);
  return directory.languages.map((title) => ({
    title: "Language • " + title,
    filter: "v1:language:" + encodeURIComponent(title),
  }));
}

export {
  channels,
  channelsByCategory,
  channelsByLanguage,
  searchChannels,
  channelDirectory,
  parseChannelsApi,
  parseChannelDirectory,
  decodeSiteResponseNode,
  parseSitePlayerResponse,
  signedPlayerUrl,
  website,
} from "./site";
