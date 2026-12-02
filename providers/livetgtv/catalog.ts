import { Catalog, ProviderContext } from "../types";
import { loadChannels } from "./playlist";

export const catalog = async ({
  providerContext,
}: {
  providerContext?: ProviderContext;
} = {}): Promise<Catalog[]> => {
  const all: Catalog[] = [{ title: "All Live Channels", filter: "all" }];
  if (!providerContext) return all;
  const groups = Array.from(new Set(
    (await loadChannels(providerContext)).map((channel) => channel.group),
  )).sort((a, b) => a.localeCompare(b));
  return all.concat(groups.map((title) => ({ title, filter: "group:" + title })));
};

export async function genres({
  providerContext,
}: {
  providerContext: ProviderContext;
}) {
  const channels = await loadChannels(providerContext);
  return Array.from(new Set(channels.map((channel) => channel.group)))
    .sort((a, b) => a.localeCompare(b))
    .map((group) => ({ title: group, filter: "group:" + group }));
}

export { parsePlaylistDocument, decodeResponseText, parseResponseJson } from "./playlist";
