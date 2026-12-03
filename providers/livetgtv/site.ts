import { ProviderContext, StreamDrm } from "../types";

export const website = "https://livetgtv.lovable.app";
export const channelsUrl = website + "/api/public/channels";
const channelPrefix = "livetgtv://channel/";

export interface Channel {
  id: string;
  apiId: string;
  tvgId: string;
  title: string;
  image: string;
  language: string;
  groups: string[];
  tags: string[];
  watch: string;
  embed: string;
}

export interface ChannelDirectory {
  channels: Channel[];
  categories: string[];
  languages: string[];
  count: number;
}

type ApiChannel = {
  id?: unknown;
  name?: unknown;
  title?: unknown;
  category?: unknown;
  group?: unknown;
  groups?: unknown;
  language?: unknown;
  tags?: unknown;
  logo?: unknown;
  image?: unknown;
  watch?: unknown;
  embed?: unknown;
};

type CachedDirectory = ChannelDirectory & { time: number };
type DirectoryFilters = { q?: string; category?: string; lang?: string };

export interface SitePlayerConfig {
  id: string;
  name: string;
  category?: string;
  urls: string[];
  cookie?: string;
  clearKeys?: Record<string, string>;
  backups?: Array<{
    label?: string;
    urls?: string[];
    keyId?: string;
    key?: string;
    cookie?: string;
    clearKeys?: Record<string, string>;
  }>;
}

const CACHE_KEY = "channelDirectoryV6";
const CACHE_TTL = 30000;
const channelCache = new WeakMap<ProviderContext, CachedDirectory>();
const channelRequests = new WeakMap<ProviderContext, Promise<ChannelDirectory>>();

export const channelLink = (id: string): string =>
  channelPrefix + encodeURIComponent(id);

export function channelId(link: string): string {
  if (link.startsWith(channelPrefix)) {
    return decodeURIComponent(link.slice(channelPrefix.length));
  }
  try {
    const parsed = new URL(link);
    if (parsed.protocol === "livetgtv:" && parsed.hostname === "channel") {
      return decodeURIComponent(parsed.pathname.slice(1));
    }
    const match = parsed.pathname.match(/^\/(?:watch|embed)\/([^/]+)\/?$/);
    if (parsed.origin === website && match) return decodeURIComponent(match[1]);
  } catch {
    // Fall through to the provider-specific error.
  }
  throw new Error("LiveTGTV: invalid channel link");
}

export function getChannelApiId(id: string): string {
  const firstColon = id.indexOf(":");
  return firstColon < 0 ? id : id.slice(0, firstColon);
}

function normalizeIdentityName(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const clean = item.trim();
    if (clean && result.indexOf(clean) < 0) result.push(clean);
  }
  return result;
}

function normalizeImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.trim().replace(/&amp;/gi, "&").split(String.fromCharCode(92) + "_").join("_");
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return website + raw;
  return "";
}

function payloadObject(data: unknown): Record<string, any> {
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload || typeof payload !== "object") return {};
  return payload as Record<string, any>;
}

export function parseChannelsApi(data: unknown): Channel[] {
  const payload = payloadObject(data);
  const records = Array.isArray(payload.channels)
    ? payload.channels
    : Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(data)
        ? data as unknown[]
        : [];
  const merged = new Map<string, Channel>();

  for (const item of records) {
    if (!item || typeof item !== "object") continue;
    const record = item as ApiChannel;
    const rawId = typeof record.id === "string" || typeof record.id === "number"
      ? String(record.id).trim()
      : "";
    const titleValue = typeof record.name === "string" ? record.name : record.title;
    const title = typeof titleValue === "string" ? titleValue.trim() : "";
    if (!rawId || !title) continue;

    const category = typeof record.category === "string" && record.category.trim()
      ? record.category.trim()
      : typeof record.group === "string" && record.group.trim()
        ? record.group.trim()
        : "";
    const groups = stringList(record.groups);
    if (category && groups.indexOf(category) < 0) groups.unshift(category);
    if (!groups.length) groups.push("Other");

    const tags = stringList(record.tags);
    const language = typeof record.language === "string" && record.language.trim()
      ? record.language.trim()
      : tags.find((tag) => groups.indexOf(tag) < 0) || "";
    const image = normalizeImage(record.logo || record.image);
    const existing = merged.get(rawId);

    if (existing) {
      for (const group of groups) {
        if (existing.groups.indexOf(group) < 0) existing.groups.push(group);
      }
      for (const tag of tags) {
        if (existing.tags.indexOf(tag) < 0) existing.tags.push(tag);
      }
      if (!existing.image && image) existing.image = image;
      if (!existing.language && language) existing.language = language;
      continue;
    }

    merged.set(rawId, {
      id: rawId,
      apiId: rawId,
      tvgId: rawId,
      title,
      image,
      language,
      groups,
      tags,
      watch: typeof record.watch === "string" ? record.watch : website + "/watch/" + encodeURIComponent(rawId),
      embed: typeof record.embed === "string" ? record.embed : website + "/embed/" + encodeURIComponent(rawId),
    });
  }

  return Array.from(merged.values());
}

export function parseChannelDirectory(data: unknown): ChannelDirectory {
  const payload = payloadObject(data);
  const parsedChannels = parseChannelsApi(data);
  const categories = stringList(payload.categories);
  const languages = stringList(payload.languages);
  const derivedCategories = Array.from(new Set(parsedChannels.reduce(
    (all: string[], channel) => all.concat(channel.groups), [] as string[]
  )));
  return {
    channels: parsedChannels,
    categories: (categories.length ? categories : derivedCategories).sort((a, b) => a.localeCompare(b)),
    languages: languages.sort((a, b) => a.localeCompare(b)),
    count: typeof payload.count === "number" ? payload.count : parsedChannels.length,
  };
}

async function requestDirectory(
  providerContext: ProviderContext,
  filters: DirectoryFilters = {},
  signal?: AbortSignal,
): Promise<ChannelDirectory> {
  const url = new URL(channelsUrl);
  if (filters.q) url.searchParams.set("q", filters.q);
  if (filters.category) url.searchParams.set("category", filters.category);
  if (filters.lang) url.searchParams.set("lang", filters.lang.toLowerCase());

  const response = await providerContext.axios.get(url.toString(), {
    responseType: "json",
    headers: {
      ...providerContext.commonHeaders,
      Accept: "application/json, text/plain, */*",
      "Cache-Control": "no-cache",
      Referer: website + "/",
    },
    timeout: 20000,
    ...(signal ? { signal } : {}),
  });
  return parseChannelDirectory(response.data);
}

export async function channelDirectory(
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<ChannelDirectory> {
  try {
    const cached = await providerContext.kvStore?.get<CachedDirectory>(CACHE_KEY);
    if (cached && Array.isArray(cached.channels) && Date.now() - cached.time < CACHE_TTL) {
      channelCache.set(providerContext, cached);
      return cached;
    }
  } catch {
    // Persistent storage is optional; the site remains the source of truth.
  }

  const inMemory = channelCache.get(providerContext);
  if (inMemory && Date.now() - inMemory.time < CACHE_TTL) return inMemory;

  const pending = channelRequests.get(providerContext);
  if (pending) return pending;

  const request = (async () => {
    const directory = await requestDirectory(providerContext, {}, signal);
    if (!directory.channels.length) {
      throw new Error("LiveTGTV: V1 site directory returned no valid channels");
    }
    const cached: CachedDirectory = { ...directory, time: Date.now() };
    channelCache.set(providerContext, cached);
    try {
      await providerContext.kvStore?.set(CACHE_KEY, cached);
    } catch {
      // The current request can still use the returned site catalogue.
    }
    return cached;
  })();

  channelRequests.set(providerContext, request);
  try {
    return await request;
  } finally {
    channelRequests.delete(providerContext);
  }
}

export async function channels(
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  return (await channelDirectory(providerContext, signal)).channels;
}

export async function channelsByCategory(
  category: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  try {
    const result = await requestDirectory(providerContext, { category }, signal);
    return result.channels;
  } catch {
    return (await channels(providerContext, signal)).filter((channel) =>
      channel.groups.some((group) => normalizeIdentityName(group) === normalizeIdentityName(category))
    );
  }
}

export async function channelsByLanguage(
  language: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  try {
    const result = await requestDirectory(providerContext, { lang: language }, signal);
    return result.channels;
  } catch {
    return (await channels(providerContext, signal)).filter((channel) =>
      normalizeIdentityName(channel.language) === normalizeIdentityName(language)
    );
  }
}

export async function searchChannels(
  query: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) return [];
  try {
    return (await requestDirectory(providerContext, { q: cleanQuery }, signal)).channels;
  } catch {
    const all = await channels(providerContext, signal);
    const normalized = normalizeIdentityName(cleanQuery);
    return all.filter((channel) =>
      normalizeIdentityName(channel.title).includes(normalized) ||
      channel.groups.some((group) => normalizeIdentityName(group).includes(normalized)) ||
      normalizeIdentityName(channel.language).includes(normalized)
    );
  }
}

export async function findChannel(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel | undefined> {
  const apiId = getChannelApiId(id);
  const all = await channels(providerContext, signal);
  const exact = all.find((channel) => channel.id === apiId);
  if (exact) return exact;
  const oldTitle = id.indexOf(":") >= 0 ? id.slice(id.indexOf(":") + 1) : "";
  return oldTitle
    ? all.find((channel) => normalizeIdentityName(channel.title) === normalizeIdentityName(oldTitle))
    : undefined;
}

/** Decode legacy Seroval responses while preferring the documented public API shape. */
export function decodeSiteResponseNode(
  node: any,
  refs: Map<number, any> = new Map(),
): any {
  if (node == null || typeof node !== "object") return node;
  switch (node.t) {
    case 0:
    case 1:
      return node.s;
    case 2:
      return [null, undefined, true, false, -0, Infinity, -Infinity, NaN][node.s];
    case 4:
      return refs.get(node.i);
    case 9: {
      const result: any[] = [];
      if (typeof node.i === "number") refs.set(node.i, result);
      for (const item of node.a || []) result.push(decodeSiteResponseNode(item, refs));
      return result;
    }
    case 10:
    case 11: {
      const result: Record<string, any> = node.t === 11 ? Object.create(null) : {};
      if (typeof node.i === "number") refs.set(node.i, result);
      const properties = node.p || { k: [], v: [] };
      for (let index = 0; index < properties.k.length; index++) {
        const rawKey = properties.k[index];
        const key = typeof rawKey === "string" ? rawKey : String(decodeSiteResponseNode(rawKey, refs));
        result[key] = decodeSiteResponseNode(properties.v[index], refs);
      }
      return result;
    }
    case 3:
      return BigInt(node.s);
    default:
      throw new Error("LiveTGTV: unsupported site player response node " + node.t);
  }
}

function normalizeClearKeys(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const result: Record<string, string> = {};
  for (const [kid, key] of Object.entries(value as Record<string, unknown>)) {
    if (/^[a-f\d]{32}$/i.test(kid) && /^[a-f\d]{32}$/i.test(String(key))) {
      result[kid.toLowerCase()] = String(key).toLowerCase();
    }
  }
  return Object.keys(result).length ? result : undefined;
}

export function parseSitePlayerResponse(data: unknown): SitePlayerConfig {
  let payload = typeof data === "string" ? JSON.parse(data) : data;
  if (payload && typeof payload === "object" && "t" in payload) {
    payload = decodeSiteResponseNode(payload);
  }
  const envelope = payload && typeof payload === "object" && "result" in payload
    ? (payload as any).result
    : payload;
  if (!envelope || typeof envelope !== "object" || (envelope as any).error) {
    throw new Error("LiveTGTV: site could not resolve this channel");
  }

  const config = envelope as Record<string, any>;
  const sourceList = Array.isArray(config.sources)
    ? config.sources
    : Array.isArray(config.urls)
      ? config.urls
      : [];
  const urls = sourceList.filter((url: unknown): url is string =>
    typeof url === "string" && /^https?:\/\//i.test(url)
  );
  if (!urls.length) {
    throw new Error("LiveTGTV: this V1 channel currently has no playable source on the site");
  }

  const drmInfo = config.drm && typeof config.drm === "object" ? config.drm : {};
  const clearKeys = normalizeClearKeys(config.clearKeys) || normalizeClearKeys(drmInfo.clearKeys) ||
    normalizeClearKeys(
      drmInfo.keyId && drmInfo.key ? { [drmInfo.keyId]: drmInfo.key } : undefined
    );

  return {
    id: String(config.id || ""),
    name: String(config.name || ""),
    category: typeof config.category === "string" ? config.category : undefined,
    urls,
    cookie: typeof config.cookie === "string" ? config.cookie : undefined,
    clearKeys,
    backups: Array.isArray(config.backups) ? config.backups.map((backup: any) => ({
      label: typeof backup?.label === "string" ? backup.label : undefined,
      urls: Array.isArray(backup?.urls)
        ? backup.urls.filter((url: unknown): url is string =>
          typeof url === "string" && /^https?:\/\//i.test(url)
        )
        : [],
      keyId: typeof backup?.keyId === "string" ? backup.keyId : undefined,
      key: typeof backup?.key === "string" ? backup.key : undefined,
      cookie: typeof backup?.cookie === "string" ? backup.cookie : undefined,
      clearKeys: normalizeClearKeys(backup?.clearKeys),
    })) : [],
  };
}

export async function getSitePlayerConfig(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<SitePlayerConfig> {
  if (!id) throw new Error("LiveTGTV: invalid channel ID");
  const url = channelsUrl + "/" + encodeURIComponent(id);
  const response = await providerContext.axios.get(url, {
    responseType: "json",
    headers: {
      ...providerContext.commonHeaders,
      Accept: "application/json",
      Referer: website + "/watch/" + encodeURIComponent(id),
    },
    timeout: 20000,
    ...(signal ? { signal } : {}),
  });
  const config = parseSitePlayerResponse(response.data);
  if (config.id && config.id !== id) {
    throw new Error("LiveTGTV: site returned a different channel");
  }
  return config;
}

export function getSiteStreamDrm(
  clearKeys?: Record<string, string>,
  keyId?: string,
  key?: string,
): StreamDrm | undefined {
  const normalized = clearKeys || normalizeClearKeys(
    keyId && key ? { [keyId]: key } : undefined
  );
  return normalized ? { type: "clearkey", clearKeys: normalized } : undefined;
}

export function signedPlayerUrl(url: string, cookie?: string): string {
  if (!cookie || url.includes("allinonereborn")) return url;
  return url.indexOf("?") >= 0 ? url + "&" + cookie : url + "?" + cookie;
}
