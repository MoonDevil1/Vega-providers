import { ProviderContext } from "../types";

export const playlistUrl = "https://tghub.lindahicks827.workers.dev/";
const linkPrefix = "livetgtv://channel/";
const CACHE_MS = 45 * 1000;

export interface Channel {
  id: string;
  title: string;
  category: string;
  language: string;
  image: string;
  tags: string[];
  status: string;
  url: string;
  tvgId: string;
}

type ChannelCache = { time: number; items: Channel[]; categories: string[]; languages: string[] };
const cache = new WeakMap<ProviderContext, ChannelCache>();
const pending = new WeakMap<ProviderContext, Promise<ChannelCache>>();

function attrs(value: string): Record<string, string> {
  const result: Record<string, string> = {};
  const re = /([\w-]+)=(?:"([^"]*)"|'([^']*)'|([^\s,]*))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) result[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  return result;
}

function clean(value: unknown): string {
  return String(value || "").trim();
}

function normalize(value: string): string {
  return clean(value).toLowerCase().replace(/\s+/g, " ");
}

export function parsePlaylist(text: string, baseUrl = playlistUrl): Channel[] {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  const items: Channel[] = [];
  let pending: { title: string; attrs: Record<string, string> } | undefined;
  let group = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const comma = line.indexOf(",");
      const header = comma >= 0 ? line.slice(8, comma) : line.slice(8);
      const values = attrs(header);
      const title = clean(comma >= 0 ? line.slice(comma + 1) : values["tvg-name"]);
      pending = { title: title || clean(values["tvg-name"]) || clean(values["tvg-id"]) || "Channel " + (items.length + 1), attrs: values };
      group = clean(values["group-title"]) || "Other";
    } else if (line.startsWith("#EXTGRP:")) {
      group = clean(line.slice(8)) || group;
    } else if (!line.startsWith("#") && pending) {
      try {
        const url = new URL(line, baseUrl);
        if (url.protocol === "http:" || url.protocol === "https:") {
          const a = pending.attrs;
          const title = pending.title;
          const tvgId = clean(a["tvg-id"]);
          const language = clean(a["tvg-language"] || a["language"]);
          const category = group || "Other";
          const imageRaw = clean(a["tvg-logo"] || a["logo"]);
          let image = "";
          try { const logo = new URL(imageRaw, baseUrl); if (logo.protocol === "http:" || logo.protocol === "https:") image = logo.href; } catch { /* No logo supplied. */ }
          const id = String(items.length) + ":" + tvgId;
          items.push({ id, title, category, language, image, tags: Array.from(new Set([category, language].filter(Boolean))), status: "LIVE", url: url.href, tvgId });
        }
      } catch { /* Ignore malformed stream URLs. */ }
      pending = undefined;
    }
  }
  return items;
}

async function load(context: ProviderContext, signal?: AbortSignal): Promise<ChannelCache> {
  const cached = cache.get(context);
  if (cached && Date.now() - cached.time < CACHE_MS) return cached;
  const inFlight = pending.get(context);
  if (inFlight) return inFlight;
  const request = (async () => {
    const response = await context.axios.get(playlistUrl, {
      headers: { ...context.commonHeaders, Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*" },
      responseType: "text", timeout: 25000, ...(signal ? { signal } : {}),
    });
    const text = typeof response.data === "string" ? response.data : String(response.data ?? "");
    if (!text.trim().startsWith("#EXTM3U")) throw new Error("LiveTGTV: TG Hub did not return a valid M3U playlist");
    const items = parsePlaylist(text);
    if (!items.length) throw new Error("LiveTGTV: TG Hub playlist contains no valid channels");
    const categories = Array.from(new Set(items.map((item) => item.category))).sort();
    const languages = Array.from(new Set(items.map((item) => item.language).filter(Boolean))).sort();
    const result = { time: Date.now(), items, categories, languages };
    cache.set(context, result);
    return result;
  })();
  pending.set(context, request);
  try { return await request; } finally { pending.delete(context); }
}

export async function channels(context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  return (await load(context, signal)).items;
}
export async function categories(context?: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  return context ? (await load(context, signal)).categories : [];
}
export async function languages(context?: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  return context ? (await load(context, signal)).languages : [];
}
export function channelLink(id: string): string { return linkPrefix + encodeURIComponent(id); }
export function channelId(link: string): string {
  if (!String(link || "").startsWith(linkPrefix)) throw new Error("LiveTGTV: invalid channel link");
  try { return decodeURIComponent(link.slice(linkPrefix.length)); } catch { return link.slice(linkPrefix.length); }
}
export async function findChannel(id: string, context: ProviderContext, signal?: AbortSignal): Promise<Channel | undefined> {
  return (await channels(context, signal)).find((item) => item.id === id);
}
export async function channelsByCategory(category: string, context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  const value = normalize(category);
  return (await channels(context, signal)).filter((item) => normalize(item.category) === value);
}
export async function channelsByLanguage(language: string, context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  const value = normalize(language);
  return (await channels(context, signal)).filter((item) => normalize(item.language) === value);
}
export async function searchChannels(query: string, context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  const value = normalize(query);
  if (!value) return [];
  return (await channels(context, signal)).filter((item) =>
    normalize(item.title).includes(value) || normalize(item.tvgId).includes(value) ||
    normalize(item.category).includes(value) || normalize(item.language).includes(value) ||
    item.tags.some((tag) => normalize(tag).includes(value)));
}
