import { ProviderContext } from "../types";

export const apiBase = "https://livetgtv.lovable.app/api/public";
export const channelsUrl = apiBase + "/channels";
const linkPrefix = "livetgtv://channel/";
const CACHE_MS = 5 * 60 * 1000;

export interface Channel {
  id: string;
  title: string;
  category: string;
  language: string;
  image: string;
  tags: string[];
  status: string;
  sport?: string;
  tournament?: string;
  startTime?: string | null;
}

type ChannelCache = {
  time: number;
  items: Channel[];
  categories: string[];
  languages: string[];
};
const cache = new WeakMap<ProviderContext, ChannelCache>();
const pending = new WeakMap<ProviderContext, Promise<ChannelCache>>();

function parseJson(value: unknown): any {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return undefined; }
}

function safeImage(value: unknown): string {
  const raw = String(value || "").trim();
  try {
    const url = new URL(raw, "https://livetgtv.lovable.app/");
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
}

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase().replace(/\\s+/g, " ");
}

function normalizeChannel(item: any): Channel | undefined {
  const id = String(item?.id || "").trim();
  const title = String(item?.name || "").trim();
  if (!id || !title) return undefined;
  const category = String(item?.category || "Other").trim();
  const language = String(item?.language || "").trim();
  const tags = Array.isArray(item?.tags)
    ? item.tags.map((tag: unknown) => String(tag || "").trim()).filter(Boolean)
    : [];
  return {
    id, title, category, language, image: safeImage(item?.logo),
    tags: Array.from(new Set([category, language, ...tags].filter(Boolean))),
    status: String(item?.status || "LIVE").toUpperCase(),
    ...(item?.sport ? { sport: String(item.sport) } : {}),
    ...(item?.tournament ? { tournament: String(item.tournament) } : {}),
    ...(item?.startTime ? { startTime: String(item.startTime) } : {}),
  };
}

async function load(providerContext: ProviderContext, signal?: AbortSignal): Promise<ChannelCache> {
  const cached = cache.get(providerContext);
  if (cached && Date.now() - cached.time < CACHE_MS) return cached;
  const inFlight = pending.get(providerContext);
  if (inFlight) return inFlight;

  const request = (async () => {
    const response = await providerContext.axios.get(channelsUrl, {
      headers: { ...providerContext.commonHeaders, Accept: "application/json" },
      responseType: "json",
      timeout: 20000,
      ...(signal ? { signal } : {}),
    });
    const data = parseJson(response.data);
    if (!data || !Array.isArray(data.channels)) {
      throw new Error("LiveTGTV: website channel catalogue is unavailable");
    }
    const items = data.channels.map(normalizeChannel).filter(Boolean) as Channel[];
    const categories = Array.isArray(data.categories)
      ? data.categories.map((value: unknown) => String(value || "").trim()).filter(Boolean)
      : Array.from(new Set(items.map((item) => item.category))).sort();
    const languages = Array.isArray(data.languages)
      ? data.languages.map((value: unknown) => String(value || "").trim()).filter(Boolean)
      : Array.from(new Set(items.map((item) => item.language).filter(Boolean))).sort();
    const result = { time: Date.now(), items, categories, languages };
    cache.set(providerContext, result);
    return result;
  })();

  pending.set(providerContext, request);
  try { return await request; }
  finally { pending.delete(providerContext); }
}

export async function channels(providerContext: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  return (await load(providerContext, signal)).items;
}

export async function categories(providerContext?: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  if (!providerContext) return [];
  return (await load(providerContext, signal)).categories;
}

export async function languages(providerContext?: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  if (!providerContext) return [];
  return (await load(providerContext, signal)).languages;
}

export function channelLink(id: string): string {
  return linkPrefix + encodeURIComponent(id);
}

export function channelId(link: string): string {
  const value = String(link || "");
  if (!value.startsWith(linkPrefix)) throw new Error("LiveTGTV: invalid channel link");
  try { return decodeURIComponent(value.slice(linkPrefix.length)); }
  catch { return value.slice(linkPrefix.length); }
}

export async function findChannel(id: string, providerContext: ProviderContext, signal?: AbortSignal): Promise<Channel | undefined> {
  return (await channels(providerContext, signal)).find((item) => item.id === id);
}

export async function channelsByCategory(category: string, providerContext: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  const value = normalize(category);
  return (await channels(providerContext, signal)).filter((item) => normalize(item.category) === value);
}

export async function channelsByLanguage(language: string, providerContext: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  const value = normalize(language);
  return (await channels(providerContext, signal)).filter((item) => normalize(item.language) === value);
}

export async function searchChannels(query: string, providerContext: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  const value = normalize(query);
  if (!value) return [];
  return (await channels(providerContext, signal)).filter((item) =>
    normalize(item.title).includes(value) ||
    normalize(item.category).includes(value) ||
    normalize(item.language).includes(value) ||
    item.tags.some((tag) => normalize(tag).includes(value))
  );
}
