import { Catalog, ProviderContext } from "../types";

type CatalogParams = { signal?: AbortSignal; providerContext?: ProviderContext };
const playlistUrl = "https://tghub.lindahicks827.workers.dev/";

function playlistValues(text: string, key: "group-title" | "tvg-language"): string[] {
  const values = new Set<string>();
  let pending = "";
  let group = "";

  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (/^#EXTINF:/i.test(line)) {
      const match = line.match(new RegExp(`${key}=(?:"([^"]*)"|'([^']*)'|([^\\s,]*))`, "i"));
      pending = String(match?.[1] || match?.[2] || match?.[3] || "").trim();
      group = key === "group-title" ? pending : "";
    } else if (key === "group-title" && /^#EXTGRP:/i.test(line)) {
      group = line.slice(line.indexOf(":") + 1).trim() || group;
    } else if (line && !line.startsWith("#") && pending) {
      values.add(key === "group-title" ? group : pending);
      pending = "";
    }
  }
  values.delete("");
  return Array.from(values).sort();
}

async function getPlaylistValues(params: CatalogParams | undefined, key: "group-title" | "tvg-language"): Promise<string[]> {
  if (!params?.providerContext) return [];
  const { axios, commonHeaders } = params.providerContext;
  const response = await axios.get(playlistUrl, {
    headers: {
      ...commonHeaders,
      Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
    responseType: "text",
    timeout: 30000,
    maxRedirects: 5,
    ...(params.signal ? { signal: params.signal } : {}),
  });
  const text = typeof response.data === "string" ? response.data : String(response.data ?? "");
  if (!text.replace(/^\uFEFF/, "").trimStart().startsWith("#EXTM3U")) {
    throw new Error("LiveTGTV: TG Hub did not return a valid M3U playlist");
  }
  return playlistValues(text, key);
}

export async function catalog(params?: CatalogParams): Promise<Catalog[]> {
  const categories = await getPlaylistValues(params, "group-title");
  return [
    { title: "All Channels", filter: "all" },
    ...categories.map((title) => ({ title, filter: "category:" + encodeURIComponent(title) })),
  ];
}

export async function genres(params?: CatalogParams): Promise<Catalog[]> {
  return (await getPlaylistValues(params, "tvg-language")).map((title) => ({
    title,
    filter: "language:" + encodeURIComponent(title),
  }));
}
