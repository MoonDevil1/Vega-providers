import { Catalog, ProviderContext } from "../types";

type CatalogParams = { signal?: AbortSignal; providerContext?: ProviderContext };
const playlistUrl = "https://tghub.lindahicks827.workers.dev/";
const CACHE_KEY = "playlistCatalogV1";
const CACHE_MS = 5 * 60 * 1000;

type CatalogValues = { expiresAt: number; categories: string[]; languages: string[] };
const cache = new WeakMap<ProviderContext, CatalogValues>();
const pending = new WeakMap<ProviderContext, Promise<CatalogValues>>();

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

async function getCatalogValues(params?: CatalogParams): Promise<CatalogValues | undefined> {
  const context = params?.providerContext;
  if (!context) return undefined;
  const cached = cache.get(context);
  if (cached && cached.expiresAt > Date.now()) return cached;
  const inFlight = pending.get(context);
  if (inFlight) return inFlight;

  const request = (async () => {
    if (context.kvStore) {
      try {
        const stored = await context.kvStore.get<CatalogValues>(CACHE_KEY);
        if (stored && stored.expiresAt > Date.now() &&
          Array.isArray(stored.categories) && Array.isArray(stored.languages)) {
          cache.set(context, stored);
          return stored;
        }
      } catch (error) {
        console.warn("[LiveTGTV] Could not read cached playlist categories:", error);
      }
    }

    const response = await context.axios.get(playlistUrl, {
      headers: {
        ...context.commonHeaders,
        Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*",
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
      responseType: "text",
      timeout: 30000,
      maxRedirects: 5,
    });
    const text = typeof response.data === "string" ? response.data : String(response.data ?? "");
    if (!text.replace(/^\uFEFF/, "").trimStart().startsWith("#EXTM3U")) {
      throw new Error("LiveTGTV: TG Hub did not return a valid M3U playlist");
    }
    const values: CatalogValues = {
      expiresAt: Date.now() + CACHE_MS,
      categories: playlistValues(text, "group-title"),
      languages: playlistValues(text, "tvg-language"),
    };
    cache.set(context, values);
    if (context.kvStore) {
      try {
        await context.kvStore.set(CACHE_KEY, values);
      } catch (error) {
        console.warn("[LiveTGTV] Could not cache playlist categories:", error);
      }
    }
    return values;
  })();
  pending.set(context, request);
  try { return await request; }
  finally { pending.delete(context); }
}

// Keep the home page lightweight: these filters are resolved against the full
// playlist by getPosts. Do not download or parse the entire M3U during catalog
// discovery; Desktop's QuickJS catalog execution has a strict CPU budget.
// Two playlist-backed home shelves keep initial Desktop catalog work small.
// All other playlist groups remain available in channel metadata/selection.
export function catalog(): Catalog[] {
  return [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ];
}

export async function genres(params?: CatalogParams): Promise<Catalog[]> {
  return ((await getCatalogValues(params))?.languages || []).map((title) => ({
    title,
    filter: "language:" + encodeURIComponent(title),
  }));
}
