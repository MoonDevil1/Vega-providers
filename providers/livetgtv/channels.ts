import { ProviderContext, StreamDrm } from "../types";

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
  headers: Record<string, string>;
  manifestType: string;
  drm?: StreamDrm;
  drmUnsupported?: boolean;
  requiresAuthorization?: boolean;
}

type ChannelCache = { time: number; items: Channel[]; categories: string[]; languages: string[] };
export type HomeChannel = Pick<Channel, "id" | "title" | "category" | "language" | "image" | "tvgId">;
type SharedHomeCache = { time: number; items: HomeChannel[] };
type SharedProviderState = { __livetgtvHomePostsCacheV1?: SharedHomeCache };
declare const providerGlobal: SharedProviderState | undefined;
const HOME_CACHE_KEY = "__livetgtvHomePostsCacheV1";
const cache = new WeakMap<ProviderContext, ChannelCache>();
const pending = new WeakMap<ProviderContext, Promise<ChannelCache>>();

function sharedState(): SharedProviderState {
  return typeof providerGlobal !== "undefined" && providerGlobal
    ? providerGlobal
    : globalThis as SharedProviderState;
}

function saveSharedHomeChannels(result: ChannelCache): void {
  const items: HomeChannel[] = result.items.map((item) => ({
    id: item.id, title: item.title, category: item.category,
    language: item.language, image: item.image, tvgId: item.tvgId,
  }));
  const snapshot = { time: result.time, items };
  // Keep the shared provider state well below Vega Desktop's 1 MB state cap.
  if (JSON.stringify(snapshot).length <= 750_000) {
    sharedState()[HOME_CACHE_KEY] = snapshot;
  }
}

export async function postChannels(context: ProviderContext, signal?: AbortSignal): Promise<HomeChannel[]> {
  const local = cache.get(context);
  if (local && Date.now() - local.time < CACHE_MS) return local.items;

  const shared = sharedState()[HOME_CACHE_KEY];
  if (shared && Date.now() - shared.time < CACHE_MS && Array.isArray(shared.items)) {
    return shared.items;
  }
  return channels(context, signal);
}

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

function normalize(value: string): string {
  return clean(value).toLowerCase().replace(/\s+/g, " ");
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const rawName = clean(name);
  const aliases: Record<string, string> = {
    "user-agent": "User-Agent", referer: "Referer", referrer: "Referer",
    origin: "Origin", cookie: "Cookie", authorization: "Authorization",
  };
  const key = aliases[rawName.toLowerCase()] || rawName;
  const content = clean(value);
  if (!key || !content || /[\r\n]/.test(key) || /[\r\n]/.test(content)) return;
  const existing = Object.keys(headers).find((item) => item.toLowerCase() === key.toLowerCase());
  headers[existing || key] = content;
}

function decodeHeaderPart(value: string): string {
  try { return decodeURIComponent(value.replace(/\+/g, "%20")); } catch { return value; }
}

function splitHeaderPairs(value: string): string[] {
  // Do not split on every semicolon: User-Agent values commonly contain
  // semicolons (for example, "Linux; Android 14; ...").
  return value.split(/&|;(?=\s*[\w-]+\s*=)/);
}

function parseHeaderPayload(raw: string, headers: Record<string, string>): void {
  const value = clean(raw);
  if (!value) return;
  try {
    const parsed = JSON.parse(value.replace(/\\_/g, "_"));
    const source = parsed && typeof parsed === "object" && parsed.headers && typeof parsed.headers === "object"
      ? parsed.headers : parsed;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const [key, item] of Object.entries(source)) {
        if (typeof item === "string" || typeof item === "number") setHeader(headers, key, String(item));
      }
      return;
    }
  } catch { /* Some M3U sources use URL-encoded header pairs instead of JSON. */ }
  for (const pair of splitHeaderPairs(value)) {
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    setHeader(headers, decodeHeaderPart(pair.slice(0, index)), decodeHeaderPart(pair.slice(index + 1)));
  }
}

function parseVlcOption(raw: string, headers: Record<string, string>): void {
  const index = raw.indexOf("=");
  if (index < 0) return;
  const option = raw.slice(0, index).trim().toLowerCase();
  let value = raw.slice(index + 1).trim();
  if (option === "http-extra-headers") {
    value = value.replace(/\\r\\n|\\n/g, "\n").replace(/%0d%0a/gi, "\n");
    for (const line of value.split(/\r?\n/)) {
      const colon = line.indexOf(":");
      if (colon > 0) setHeader(headers, line.slice(0, colon), line.slice(colon + 1));
    }
    return;
  }
  const names: Record<string, string> = {
    "http-user-agent": "User-Agent", "http-referrer": "Referer",
    "http-referer": "Referer", "http-origin": "Origin",
    "http-cookie": "Cookie", "http-authorization": "Authorization",
  };
  if (names[option]) setHeader(headers, names[option], value);
}

function parseClearKey(value: string): Record<string, string> {
  const keys: Record<string, string> = {};
  const raw = clean(value);
  if (!raw) return keys;
  try {
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed?.keys) ? parsed.keys : [];
    for (const entry of entries) {
      if (entry?.kty !== "oct" || typeof entry.kid !== "string" || typeof entry.k !== "string") continue;
      const kid = entry.kid.replace(/-/g, "+").replace(/_/g, "/");
      const key = entry.k.replace(/-/g, "+").replace(/_/g, "/");
      const decode = (input: string) => {
        try {
          const binary = typeof atob === "function" ? atob(input) : "";
          return Array.from(binary).map((char) => ("0" + char.charCodeAt(0).toString(16)).slice(-2)).join("");
        } catch { return ""; }
      };
      const idHex = /^[a-f\d]{32}$/i.test(entry.kid) ? entry.kid : decode(kid);
      const keyHex = /^[a-f\d]{32}$/i.test(entry.k) ? entry.k : decode(key);
      if (/^[a-f\d]{32}$/i.test(idHex) && /^[a-f\d]{32}$/i.test(keyHex)) {
        keys[idHex.toLowerCase()] = keyHex.toLowerCase();
      }
    }
  } catch { /* Kodi's common KID:KEY comma-separated form is handled below. */ }
  for (const pair of raw.split(",")) {
    const match = pair.trim().match(/^([a-f\d]{32}):([a-f\d]{32})$/i);
    if (match) keys[match[1].toLowerCase()] = match[2].toLowerCase();
  }
  return keys;
}

function getDrm(properties: Record<string, string>): { drm?: StreamDrm; unsupported: boolean } {
  const kind = clean(properties["inputstream.adaptive.license_type"]).toLowerCase();
  const license = clean(properties["inputstream.adaptive.license_key"]);
  if (!kind && !license) return { unsupported: false };
  if (kind === "clearkey" || kind === "org.w3.clearkey") {
    const clearKeys = parseClearKey(license);
    return Object.keys(clearKeys).length
      ? { drm: { type: "clearkey", clearKeys }, unsupported: false }
      : { unsupported: true };
  }
  return { unsupported: true };
}

function parseAttributes(value: string): Record<string, string> {
  const result: Record<string, string> = {};
  const re = /([\w-]+)=(?:"([^"]*)"|'([^']*)'|([^\s,]*))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    result[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return result;
}

function extInfParts(line: string): { attributes: string; title: string } {
  let quoted = false;
  for (let i = 8; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === "," && !quoted) {
      return { attributes: line.slice(8, i), title: line.slice(i + 1).trim() };
    }
  }
  return { attributes: line.slice(8), title: "" };
}

function mediaUrl(raw: string, headers: Record<string, string>, baseUrl: string): string {
  const pipe = raw.indexOf("|");
  const address = pipe < 0 ? raw : raw.slice(0, pipe);
  if (pipe >= 0) parseHeaderPayload(raw.slice(pipe + 1), headers);
  const url = new URL(address.trim(), baseUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported stream URL");
  return url.href;
}

export function parsePlaylist(text: string, baseUrl = playlistUrl): Channel[] {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  const items: Channel[] = [];
  let pending: {
    title: string; attrs: Record<string, string>; group: string;
    headers: Record<string, string>; properties: Record<string, string>; authRequired: boolean;
  } | undefined;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) {
      const parts = extInfParts(line);
      const attrs = parseAttributes(parts.attributes);
      const title = clean(parts.title || attrs["tvg-name"] || attrs["tvg-id"]) || "Channel " + (items.length + 1);
      pending = {
        title, attrs, group: clean(attrs["group-title"]) || "Other",
        headers: {}, properties: {}, authRequired: false,
      };
      continue;
    }
    if (!pending) continue;
    if (/^#EXTGRP:/i.test(line)) {
      pending.group = clean(line.slice(line.indexOf(":") + 1)) || pending.group;
    } else if (/^#EXTHTTP:/i.test(line)) {
      const rawHeaders = line.slice(line.indexOf(":") + 1);
      pending.authRequired ||= /cookie|authorization/i.test(rawHeaders);
      parseHeaderPayload(rawHeaders, pending.headers);
    } else if (/^#KODIPROP:/i.test(line)) {
      const value = line.slice(line.indexOf(":") + 1);
      const equal = value.indexOf("=");
      if (equal > 0) {
        const key = value.slice(0, equal).replace(/\\_/g, "_").trim().toLowerCase();
        const property = value.slice(equal + 1).replace(/\\_/g, "_").trim();
        pending.properties[key] = property;
        if (key.endsWith(".stream_headers")) parseHeaderPayload(property, pending.headers);
        if (/cookie|authorization/i.test(key)) pending.authRequired = true;
      }
    } else if (/^#EXTVLCOPT:/i.test(line)) {
      const option = line.slice(line.indexOf(":") + 1);
      pending.authRequired ||= /^http-(?:cookie|authorization)=/i.test(option);
      parseVlcOption(option, pending.headers);
    } else if (!line.startsWith("#")) {
      try {
        const url = mediaUrl(line, pending.headers, baseUrl);
        const attrs = pending.attrs;
        const title = pending.title;
        const tvgId = clean(attrs["tvg-id"]);
        const language = clean(attrs["tvg-language"] || attrs.language);
        const category = pending.group || "Other";
        const imageRaw = clean(attrs["tvg-logo"] || attrs.logo);
        let image = "";
        if (imageRaw) {
          try {
            const logo = new URL(imageRaw, baseUrl);
            if (logo.protocol === "http:" || logo.protocol === "https:") image = logo.href;
          } catch { /* No valid logo supplied. */ }
        }
        const stableTitle = encodeURIComponent(normalize(title));
        const id = encodeURIComponent(tvgId) + ":" + stableTitle;
        const drm = getDrm(pending.properties);
        const hasAuth = Object.keys(pending.headers).some((key) => /^(cookie|authorization)$/i.test(key));
        const manifestType = clean(pending.properties["inputstream.adaptive.manifest_type"]).toLowerCase();
        items.push({
          id, title, category, language, image,
          tags: Array.from(new Set([category, language].filter(Boolean))),
          status: "LIVE", url, tvgId, headers: { ...pending.headers },
          manifestType, ...(drm.drm ? { drm: drm.drm } : {}),
          ...(drm.unsupported ? { drmUnsupported: true } : {}),
          ...(pending.authRequired && !hasAuth ? { requiresAuthorization: true } : {}),
        });
      } catch { /* Ignore malformed stream URLs, not the remaining playlist entries. */ }
      pending = undefined;
    }
  }
  return items;
}

async function load(context: ProviderContext, signal?: AbortSignal, forceRefresh = false): Promise<ChannelCache> {
  const cached = cache.get(context);
  if (!forceRefresh && cached && Date.now() - cached.time < CACHE_MS) return cached;
  const inFlight = !forceRefresh ? pending.get(context) : undefined;
  if (inFlight) return inFlight;
  const request = (async () => {
    const response = await context.axios.get(playlistUrl, {
      headers: {
        ...context.commonHeaders,
        Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*",
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
      responseType: "text", timeout: 30000, maxRedirects: 5,
      ...(signal ? { signal } : {}),
    });
    const text = typeof response.data === "string" ? response.data : String(response.data ?? "");
    if (!text.replace(/^\uFEFF/, "").trimStart().startsWith("#EXTM3U")) {
      throw new Error("LiveTGTV: TG Hub did not return a valid M3U playlist");
    }
    const items = parsePlaylist(text);
    if (!items.length) throw new Error("LiveTGTV: TG Hub playlist contains no valid channels");
    const result = {
      time: Date.now(), items,
      categories: Array.from(new Set(items.map((item) => item.category))).sort(),
      languages: Array.from(new Set(items.map((item) => item.language).filter(Boolean))).sort(),
    };
    cache.set(context, result);
    saveSharedHomeChannels(result);
    return result;
  })();
  if (!forceRefresh) pending.set(context, request);
  try { return await request; }
  finally { if (!forceRefresh) pending.delete(context); }
}

export async function channels(context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  return (await load(context, signal)).items;
}
export async function refreshChannels(context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  return (await load(context, signal, true)).items;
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
export async function findChannels(id: string, context: ProviderContext, signal?: AbortSignal, forceRefresh = false): Promise<Channel[]> {
  const items = forceRefresh ? await refreshChannels(context, signal) : await channels(context, signal);
  return items.filter((item) => item.id === id);
}
export async function findChannel(id: string, context: ProviderContext, signal?: AbortSignal): Promise<Channel | undefined> {
  const matches = await findChannels(id, context, signal);
  return matches.find((item) => item.image) || matches[0];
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
