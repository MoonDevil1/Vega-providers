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
  category: string;
  language: string;
  tags: string[];
  groups: string[];
}

type ApiChannel = {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  group?: unknown;
  groups?: unknown;
  language?: unknown;
  tags?: unknown;
  logo?: unknown;
};

type CacheValue = { time: number; channels: Channel[] };
const channelCache = new WeakMap<ProviderContext, CacheValue>();
const channelRequests = new WeakMap<ProviderContext, Promise<Channel[]>>();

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

export const channelLink = (id: string): string => channelPrefix + encodeURIComponent(id);

export function channelId(link: string): string {
  if (link.startsWith(channelPrefix)) return decodeURIComponent(link.slice(channelPrefix.length));
  try {
    const parsed = new URL(link);
    if (parsed.protocol === "livetgtv:" && parsed.hostname === "channel") {
      return decodeURIComponent(parsed.pathname.slice(1));
    }
  } catch {
    // Fall through to the provider-specific error.
  }
  throw new Error("LiveTGTV: invalid channel link");
}

export function getChannelApiId(id: string): string {
  const firstColon = id.indexOf(":");
  return firstColon < 0 ? id : id.slice(0, firstColon);
}

function channelTitleFromId(id: string): string {
  const firstColon = id.indexOf(":");
  return firstColon < 0 ? "" : id.slice(firstColon + 1);
}

function normalizeIdentityName(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

function channelIdentity(rawId: string, title: string): string {
  return rawId.trim() + ":" + normalizeIdentityName(title);
}

function normalizeImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.trim().replace(/&amp;/gi, "&").split(String.fromCharCode(92) + "_").join("_");
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return website + raw;
  return "";
}

export function parseChannelsApi(data: unknown): Channel[] {
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  const records = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { channels?: unknown[] }).channels)
      ? (payload as { channels: unknown[] }).channels
      : [];
  const merged = new Map<string, Channel>();

  for (const item of records) {
    if (!item || typeof item !== "object") continue;
    const record = item as ApiChannel;
    const rawId = typeof record.id === "string" || typeof record.id === "number"
      ? String(record.id).trim()
      : "";
    const title = typeof record.name === "string" ? record.name.trim() : "";
    if (!rawId || !title) continue;

    const category = typeof record.category === "string" && record.category.trim()
      ? record.category.trim()
      : typeof record.group === "string" && record.group.trim()
        ? record.group.trim()
        : "Other";
    const language = typeof record.language === "string" ? record.language.trim() : "";
    const asStrings = (value: unknown): string[] => Array.isArray(value)
      ? value.filter((entry): entry is string =>
        typeof entry === "string" && !!entry.trim()
      ).map((entry) => entry.trim())
      : [];
    const tags = Array.from(new Set([
      ...asStrings(record.tags),
      ...asStrings(record.groups),
      category,
      ...(language ? [language] : []),
    ]));
    const id = channelIdentity(rawId, title);
    const image = normalizeImage(record.logo);
    const existing = merged.get(id);
    if (existing) {
      existing.tags = Array.from(new Set([...existing.tags, ...tags]));
      if (!existing.image && image) existing.image = image;
      if (!existing.language && language) existing.language = language;
    } else {
      merged.set(id, {
        id,
        apiId: rawId,
        tvgId: rawId,
        title,
        image,
        category,
        language,
        tags,
        groups: [category],
      });
    }
  }

  if (!merged.size) throw new Error("LiveTGTV: site channel directory returned no valid channels");
  return Array.from(merged.values());
}

type ChannelFilters = { q?: string; category?: string; lang?: string };

async function requestFilteredChannels(
  filters: ChannelFilters,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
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
    timeout: 15000,
    ...(signal ? { signal } : {}),
  });
  return parseChannelsApi(response.data);
}

export async function channelsByCategory(
  category: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  try {
    return await requestFilteredChannels({ category }, providerContext, signal);
  } catch {
    return (await channels(providerContext, signal)).filter((channel) =>
      channel.category.toLowerCase() === category.toLowerCase()
    );
  }
}

export async function channelsByLanguage(
  language: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  try {
    return await requestFilteredChannels({ lang: language }, providerContext, signal);
  } catch {
    return (await channels(providerContext, signal)).filter((channel) =>
      channel.language.toLowerCase() === language.toLowerCase()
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
    return await requestFilteredChannels({ q: cleanQuery }, providerContext, signal);
  } catch {
    const normalized = normalizeIdentityName(cleanQuery);
    return (await channels(providerContext, signal)).filter((channel) =>
      normalizeIdentityName(channel.title).includes(normalized)
    );
  }
}

export async function channels(
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  try {
    const cached = await providerContext.kvStore?.get<CacheValue>("channelMetadataV6");
    if (cached && Array.isArray(cached.channels) && Date.now() - cached.time < 120000) {
      return cached.channels;
    }
  } catch {
    // Ignore storage failures and refresh from the site.
  }

  const inMemory = channelCache.get(providerContext);
  if (inMemory && Date.now() - inMemory.time < 120000) return inMemory.channels;
  const pending = channelRequests.get(providerContext);
  if (pending) return pending;

  const request = (async () => {
    const response = await providerContext.axios.get(channelsUrl, {
      responseType: "json",
      headers: {
        ...providerContext.commonHeaders,
        Accept: "application/json, text/plain, */*",
        "Cache-Control": "no-cache",
      },
      timeout: 15000,
      ...(signal ? { signal } : {}),
    });
    const result = parseChannelsApi(response.data);
    const value = { time: Date.now(), channels: result };
    channelCache.set(providerContext, value);
    try {
      await providerContext.kvStore?.set("channelMetadataV6", value);
    } catch {
      // The in-memory catalogue remains usable.
    }
    return result;
  })();

  channelRequests.set(providerContext, request);
  try {
    return await request;
  } finally {
    channelRequests.delete(providerContext);
  }
}

export async function findChannel(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel | undefined> {
  const all = await channels(providerContext, signal);
  const exact = all.find((channel) => channel.id === id);
  if (exact) return exact;

  const apiId = getChannelApiId(id);
  const title = normalizeIdentityName(channelTitleFromId(id));
  if (apiId) {
    const matches = all.filter((channel) => channel.apiId === apiId);
    const exactTitle = matches.find((channel) =>
      normalizeIdentityName(channel.title) === title
    );
    if (exactTitle) return exactTitle;
    if (matches.length === 1) return matches[0];
  }
  return title
    ? all.find((channel) => normalizeIdentityName(channel.title) === title)
    : undefined;
}

/**
 * Decode the small Seroval tree used by TanStack Start server functions.
 * TG TV returns this format with the signed stream configuration from its
 * iframe player. Keeping the decoder local avoids depending on browser code.
 */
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

function absoluteMediaUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim(), website);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

// The current TG TV watch page calls this TanStack Start function for channel
// stream configuration. V1 channels such as Jio/sports may resolve through the
// public details API, while Sony channel IDs (sl-*) expose metadata there only.
const watchStreamFunctionId = "211ba18c9fcbaf4e68e5bb262905070b60b7ed4ffe802d16fbbed00150f1c024";

function watchStreamPayload(id: string): string {
  // Same Seroval envelope emitted by createServerFn's GET client.
  const dataNode = {
    t: 10,
    i: 0,
    p: {
      k: ["data"],
      v: [{
        t: 10,
        i: 1,
        p: { k: ["id"], v: [{ t: 1, s: id }] },
      }],
    },
  };
  return JSON.stringify({ t: dataNode, f: 127, m: [] });
}

async function getWatchPagePlayerConfig(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<SitePlayerConfig> {
  const url = new URL("/_serverFn/" + watchStreamFunctionId, website);
  url.searchParams.set("payload", watchStreamPayload(id));
  const response = await providerContext.axios.get(url.href, {
    responseType: "json",
    headers: {
      ...providerContext.commonHeaders,
      Accept: "application/x-ndjson, application/json",
      "X-TSR-ServerFn": "true",
      Origin: website,
      Referer: website + "/watch/" + encodeURIComponent(id),
      "Cache-Control": "no-cache",
    },
    timeout: 15000,
    ...(signal ? { signal } : {}),
  });
  const config = parseSitePlayerResponse(response.data);
  if (config.id && config.id !== id) {
    throw new Error("LiveTGTV: watch page returned a different channel stream");
  }
  return config;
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
  const urls = sourceList
    .map(absoluteMediaUrl)
    .filter((url: string) => !!url);
  if (!urls.length) {
    throw new Error("LiveTGTV: this V1 channel currently has no playable source on the site");
  }

  const drmInfo = config.drm && typeof config.drm === "object" ? config.drm : {};
  const clearKeys = normalizeClearKeys(config.clearKeys) ||
    normalizeClearKeys(drmInfo.clearKeys) ||
    normalizeClearKeys(drmInfo.keyId && drmInfo.key ? { [drmInfo.keyId]: drmInfo.key } : undefined);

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
        ? backup.urls.map(absoluteMediaUrl).filter((url: string) => !!url)
        : [],
      keyId: typeof backup?.keyId === "string" ? backup.keyId : undefined,
      key: typeof backup?.key === "string" ? backup.key : undefined,
      cookie: typeof backup?.cookie === "string" ? backup.cookie : undefined,
      clearKeys: normalizeClearKeys(backup?.clearKeys),
    })) : [],
  };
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

export async function getSitePlayerConfig(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<SitePlayerConfig> {
  if (!id) throw new Error("LiveTGTV: invalid channel ID");
  const url = channelsUrl + "/" + encodeURIComponent(id);
  try {
    const response = await providerContext.axios.get(url, {
      responseType: "json",
      headers: {
        ...providerContext.commonHeaders,
        Accept: "application/json",
        Referer: website + "/watch/" + encodeURIComponent(id),
      },
      timeout: 15000,
      ...(signal ? { signal } : {}),
    });
    const config = parseSitePlayerResponse(response.data);
    if (config.id && config.id !== id) {
      throw new Error("LiveTGTV: site returned a different channel");
    }
    return config;
  } catch (error) {
    // Some site-owned channels (notably Sony MAX HD) expose only metadata via
    // /api/public/channels/{id}. The website's own watch page resolves their
    // playable, signed HLS URLs through its TanStack Start server function.
    try {
      return await getWatchPagePlayerConfig(id, providerContext, signal);
    } catch (fallbackError: any) {
      const detail = fallbackError?.message || (error as any)?.message || "unknown resolver error";
      throw new Error("LiveTGTV: unable to resolve this channel through the site's public or watch-page resolver: " + detail);
    }
  }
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

/**
 * The site iframe adds its signed token to every DASH manifest/segment request.
 * Vega's native player accepts URL tokens and HTTP headers, so preserve the
 * token on the manifest URL and provide it as a Cookie for native request paths.
 */
export function signedPlayerUrl(url: string, _cookie?: string): string {
  // The site API returns already-signed source URLs. Replacing their query
  // string with a separate CDN cookie strips the signed token and causes 403.
  // Keep the URL intact; when present, the cookie is passed as an HTTP header.
  return url;
}
