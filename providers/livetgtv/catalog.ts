import { Catalog, ProviderContext } from "../types";
import { channels, parsePlaylist, parseChannelDetail, sourceDrm, decodeResponseText, parseResponseJson } from "./playlist";

export const catalog = async ({
  providerContext,
  signal,
}: {
  providerContext?: ProviderContext;
  signal?: AbortSignal;
} = {}): Promise<Catalog[]> => {
  const all: Catalog[] = [{ title: "All Channels", filter: "all" }];
  if (!providerContext) return all;
  const groups = new Set<string>();
  for (const channel of await channels(providerContext, signal)) {
    for (const group of channel.groups) groups.add(group);
  }
  return all.concat(
    Array.from(groups).sort((a, b) => a.localeCompare(b)).map((title) => ({
      title,
      filter: "group:" + encodeURIComponent(title),
    })),
  );
};

export async function genres({
  providerContext,
  signal,
}: {
  providerContext: ProviderContext;
  signal?: AbortSignal;
}): Promise<Catalog[]> {
  return (await catalog({ providerContext, signal })).slice(1);
}

export { channels, parsePlaylist, parseChannelDetail, sourceDrm, decodeResponseText, parseResponseJson };
