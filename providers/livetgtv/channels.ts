import { ProviderContext, StreamDrm } from "../types";

export const playlistUrl = "https://livetvbytg.lovable.app/api/public/playlist.m3u";
export const channelDetailApiBase = "https://livetvbytg.lovable.app/api/public/channels/";

// Android 10 request profile from the supplied TG IPTV APK.
// APK WebView identity used for playlist/API retrieval (Chrome 120, not 126).
export const ANDROID_USER_AGENT = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
// TG Hub's Android stream profile is distinct from its playlist-fetching WebView UA.
export const PLAYBACK_USER_AGENT = "PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7";
export const PLAYLIST_SOURCE_SETTING_KEY = "livetgtv_playlist_source";
const PLAYLIST_SOURCES = [
  { id: "api", url: playlistUrl },
  { id: "playlist", url: "https://livetvbytg.lovable.app/playlist.m3u" },
  { id: "tv", url: "https://livetvbytg.lovable.app/tv.m3u" },
] as const;
const linkPrefix = "livetgtv://channel/";
const CACHE_MS = 5 * 1000;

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

export type ChannelSummary = Pick<
  Channel,
  "id" | "title" | "category" | "language" | "image" | "tvgId"
> & { groups: string[] };

type PlaylistSource = { id: string; url: string };
type PlaylistSourceConfig = { mode: string; sources: PlaylistSource[] };
type PlaylistTextEntry = { url: string; text: string };
type PlaylistTextCache = {
  time: number;
  mode: string;
  entries: PlaylistTextEntry[];
  complete: boolean;
};
type ChannelCache = {
  time: number;
  sourceMode: string;
  sourceUrl: string;
  items: Channel[];
  categories: string[];
  languages: string[];
};
type SummaryCache = { time: number; sourceMode: string; items: ChannelSummary[] };
type StoredSummaryCache = { expiresAt: number; items: ChannelSummary[] };
type PendingCache<T> = { mode: string; promise: Promise<T> };
const PLAYLIST_TEXT_CACHE_KEY = "__vegaLiveTgPlaylistTextCacheV2";
type CachedPlaylistContext = ProviderContext & { [key: string]: any };
const cache = new WeakMap<ProviderContext, ChannelCache>();
const pending = new WeakMap<ProviderContext, PendingCache<ChannelCache>>();
const playlistTextCache = new WeakMap<ProviderContext, PlaylistTextCache>();
const SUMMARY_CACHE_MS = 5 * 1000;
const SUMMARY_KV_CACHE_MS = 3 * 60 * 1000;
const SUMMARY_KV_CACHE_PREFIX = "channelSummariesV3_";
const summaryCache = new WeakMap<ProviderContext, SummaryCache>();
const summaryPending = new WeakMap<ProviderContext, PendingCache<SummaryCache>>();
let refreshSequence = 0;

async function getPlaylistSourceConfig(context: ProviderContext): Promise<PlaylistSourceConfig> {
  let mode = "auto";
  try {
    mode = String((await context.kvStore?.get<string>(PLAYLIST_SOURCE_SETTING_KEY)) || "auto").trim().toLowerCase();
  } catch { /* Default to automatic failover when settings are unavailable. */ }
  if (mode === "api" || mode === "playlist" || mode === "tv") {
    return { mode, sources: PLAYLIST_SOURCES.filter((source) => source.id === mode) };
  }
  return { mode: "auto", sources: [...PLAYLIST_SOURCES] };
}

function savePlaylistText(
  context: ProviderContext,
  entries: PlaylistTextEntry[],
  mode: string,
  complete: boolean,
): void {
  const value: PlaylistTextCache = { time: Date.now(), mode, entries, complete };
  playlistTextCache.set(context, value);
  try {
    Object.defineProperty(context, PLAYLIST_TEXT_CACHE_KEY, {
      configurable: true, enumerable: false, writable: true, value,
    });
  } catch { /* Frozen contexts retain the local WeakMap fallback. */ }
}

function getFreshPlaylistText(context: ProviderContext, mode: string): PlaylistTextCache | undefined {
  const cached = (context as CachedPlaylistContext)[PLAYLIST_TEXT_CACHE_KEY] as PlaylistTextCache | undefined;
  const value = cached || playlistTextCache.get(context);
  if (!value || value.mode !== mode) return undefined;
  if (Date.now() - value.time >= CACHE_MS) {
    playlistTextCache.delete(context);
    try { delete (context as CachedPlaylistContext)[PLAYLIST_TEXT_CACHE_KEY]; } catch { /* Ignore immutable contexts. */ }
    return undefined;
  }
  return value;
}

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

export function decodeResponseText(data: unknown): string {
  if (typeof data === "string") return data;
  let bytes: Uint8Array;
  if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
  else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  else if (Array.isArray(data)) bytes = Uint8Array.from(data as number[]);
  else return String(data ?? "");
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    chunks.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192))));
  }
  const binary = chunks.join("");
  try { return decodeURIComponent(escape(binary)); } catch { return binary; }
}

function compactSummaries(items: ChannelSummary[]): ChannelSummary[] {
  return items.map((item) => ({
    id: item.id, title: item.title, category: item.category,
    language: item.language, image: item.image, tvgId: item.tvgId,
    groups: Array.from(new Set([...(item.groups || []), item.category].map(clean).filter(Boolean))),
  }));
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

function logoUrl(value: string, baseUrl: string): string {
  const raw = clean(value)
    .replace(/\\\//g, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/&amp;/gi, "&");
  if (!raw) return "";
  try {
    const decoded = /^https?%3a%2f%2f/i.test(raw) ? decodeURIComponent(raw) : raw;
    const url = new URL(decoded, baseUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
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

function summaryLogo(value: string, baseUrl: string): string {
  const raw = clean(value).replace(/\\\//g, "/").replace(/\\u0026/gi, "&").replace(/&amp;/gi, "&");
  if (!raw) return "";
  try {
    const decoded = /^https?%3a%2f%2f/i.test(raw) ? decodeURIComponent(raw) : raw;
    if (/^https?:\/\//i.test(decoded)) return decoded;
    if (decoded.startsWith("//")) return "https:" + decoded;
    const url = new URL(decoded, baseUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export function parsePlaylistSummaries(text: string, baseUrl = playlistUrl): ChannelSummary[] {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  const items: ChannelSummary[] = [];
  let pending: ChannelSummary | undefined;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) {
      const parts = extInfParts(line);
      const attrs = parseAttributes(parts.attributes);
      const title = clean(parts.title || attrs["tvg-name"] || attrs["tvg-id"]) || "Channel " + (items.length + 1);
      const tvgId = clean(attrs["tvg-id"]);
      pending = {
        id: tvgId ? encodeURIComponent(tvgId) : ":" + encodeURIComponent(normalize(title)),
        title,
        category: clean(attrs["group-title"]) || "Other",
        language: clean(attrs["tvg-language"] || attrs.language),
        image: summaryLogo(attrs["tvg-logo"] || attrs.logo || "", baseUrl),
        tvgId,
        groups: [clean(attrs["group-title"]) || "Other"],
      };
      continue;
    }
    if (!pending) continue;
    if (/^#EXTGRP:/i.test(line)) {
      pending.category = clean(line.slice(line.indexOf(":") + 1)) || pending.category;
      pending.groups = [pending.category];
    } else if (!line.startsWith("#")) {
      const pipe = line.indexOf("|");
      const url = (pipe < 0 ? line : line.slice(0, pipe)).trim();
      if (url) {
        items.push({ ...pending });
      }
      pending = undefined;
    }
  }
  return items;
}

function mediaUrl(raw: string, headers: Record<string, string>, baseUrl: string): string {
  const pipe = raw.indexOf("|");
  // M3U playlists may escape URL characters for Kodi compatibility.
  // In URLs, "\\_" must become "_" before URL parsing; otherwise the
  // backslash is treated as a path separator or becomes part of the query key
  // (for example, the signed "__hdnea__" CDN token parameter).
  const address = (pipe < 0 ? raw : raw.slice(0, pipe)).trim()
    .replace(/\\_/g, "_")
    .replace(/\\\//g, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/&amp;/gi, "&");
  if (pipe >= 0) parseHeaderPayload(raw.slice(pipe + 1), headers);
  const url = new URL(address, baseUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported stream URL");

  // The previous official provider preserved Jio's signed query token and
  // mirrored it into Cookie for relative DASH/HLS child requests. Some M3Us
  // carry the same token only in #EXTHTTP, so restore it to the manifest URL.
  if (/(?:^|\.)cdn\.jio\.com$/i.test(url.hostname) && !url.searchParams.has("__hdnea__")) {
    const cookieKey = Object.keys(headers).find((key) => key.toLowerCase() === "cookie");
    const cookie = cookieKey ? headers[cookieKey] : "";
    const token = cookie.match(/(?:^|;\s*)__hdnea__=([^;]+)/i)?.[1];
    if (token) url.search += (url.search ? "&" : "?") + "__hdnea__=" + token;
  }
  return url.href;
}

export function parsePlaylist(text: string, baseUrl = playlistUrl, targetId?: string): Channel[] {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  const items: Channel[] = [];
  let pending: {
    title: string; attrs: Record<string, string>; group: string;
    headers?: Record<string, string>; properties?: Record<string, string>; authRequired: boolean;
    id: string; tvgId: string; selected: boolean;
  } | undefined;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) {
      const parts = extInfParts(line);
      const attrs = parseAttributes(parts.attributes);
      const title = clean(parts.title || attrs["tvg-name"] || attrs["tvg-id"]) || "Channel " + (items.length + 1);
      const tvgId = clean(attrs["tvg-id"]);
      const id = tvgId ? encodeURIComponent(tvgId) : ":" + encodeURIComponent(normalize(title));
      let selected = !targetId || id === targetId;
      if (!selected && targetId) {
        const separator = targetId.indexOf(":");
        if (separator > 0) {
          let legacyId = targetId.slice(0, separator);
          try { legacyId = decodeURIComponent(legacyId); } catch { /* Keep original. */ }
          selected = normalize(legacyId) === normalize(tvgId);
        }
      }
      pending = {
        title, attrs, group: clean(attrs["group-title"]) || "Other",
        headers: selected ? {} : undefined,
        properties: selected ? {} : undefined,
        authRequired: false, id, tvgId, selected,
      };
      continue;
    }
    if (!pending) continue;
    if (/^#EXTGRP:/i.test(line)) {
      pending.group = clean(line.slice(line.indexOf(":") + 1)) || pending.group;
    } else if (/^#EXTHTTP:/i.test(line)) {
      if (pending.selected) {
        const rawHeaders = line.slice(line.indexOf(":") + 1);
        pending.authRequired ||= /cookie|authorization/i.test(rawHeaders);
        parseHeaderPayload(rawHeaders, pending.headers!);
      }
    } else if (/^#KODIPROP:/i.test(line)) {
      if (pending.selected) {
        const value = line.slice(line.indexOf(":") + 1);
        const equal = value.indexOf("=");
        if (equal > 0) {
          const key = value.slice(0, equal).replace(/\\_/g, "_").trim().toLowerCase();
          const property = value.slice(equal + 1).replace(/\\_/g, "_").trim();
          pending.properties![key] = property;
          if (key.endsWith(".stream_headers")) parseHeaderPayload(property, pending.headers!);
          if (/cookie|authorization/i.test(key)) pending.authRequired = true;
        }
      }
    } else if (/^#EXTVLCOPT:/i.test(line)) {
      if (pending.selected) {
        const option = line.slice(line.indexOf(":") + 1);
        pending.authRequired ||= /^http-(?:cookie|authorization)=/i.test(option);
        parseVlcOption(option, pending.headers!);
      }
    } else if (!line.startsWith("#")) {
      if (pending.selected) try {
        const url = mediaUrl(line, pending.headers!, baseUrl);
        const attrs = pending.attrs;
        const title = pending.title;
        const tvgId = pending.tvgId;
        const language = clean(attrs["tvg-language"] || attrs.language);
        const category = pending.group || "Other";
        const image = logoUrl(attrs["tvg-logo"] || attrs.logo || "", baseUrl);
        const id = pending.id;
        const drm = getDrm(pending.properties!);
        const hasAuth = Object.keys(pending.headers!).some((key) => /^(cookie|authorization)$/i.test(key));
        const manifestType = clean(pending.properties!["inputstream.adaptive.manifest_type"]).toLowerCase();
        items.push({
          id, title, category, language, image,
          tags: Array.from(new Set([category, language].filter(Boolean))),
          status: "LIVE", url, tvgId, headers: { ...pending.headers! },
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

async function requestPlaylistText(
  context: ProviderContext,
  source: PlaylistSource,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<string> {
  let requestUrl = source.url;
  if (forceRefresh) {
    requestUrl += (requestUrl.includes("?") ? "&" : "?") +
      "_vega_refresh=" + Date.now() + "-" + (++refreshSequence);
  }
  const response = await context.axios.get(requestUrl, {
    headers: {
      ...context.commonHeaders,
      "User-Agent": ANDROID_USER_AGENT,
      Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*",
      ...(forceRefresh ? { "Cache-Control": "no-cache, no-store, max-age=0", Pragma: "no-cache" } : {}),
    },
    responseType: "arraybuffer",
    timeout: 30000,
    maxRedirects: 5,
    ...(signal ? { signal } : {}),
  });
  const text = decodeResponseText(response.data);
  if (!text.replace(/^\\uFEFF/, "").trimStart().startsWith("#EXTM3U")) {
    throw new Error("response is not a valid M3U playlist");
  }
  return text;
}

function sourceFailureMessage(errors: Array<{ url: string; error: unknown }>): string {
  const details = errors.map(({ url, error }) =>
    url + ": " + (error instanceof Error ? error.message : String(error)),
  ).join(" | ");
  return "LiveTGTV: all selected playlist sources failed. " + details;
}

async function load(context: ProviderContext, signal?: AbortSignal, forceRefresh = false): Promise<ChannelCache> {
  const config = await getPlaylistSourceConfig(context);
  const cached = cache.get(context);
  if (!forceRefresh && cached && cached.sourceMode === config.mode && Date.now() - cached.time < CACHE_MS) return cached;
  const active = pending.get(context);
  if (!forceRefresh && active?.mode === config.mode) return active.promise;

  const request = (async () => {
    const errors: Array<{ url: string; error: unknown }> = [];
    for (const source of config.sources) {
      try {
        const text = await requestPlaylistText(context, source, forceRefresh ? signal : undefined, forceRefresh);
        const items = parsePlaylist(text, source.url);
        if (!items.length) throw new Error("playlist contains no valid channel entries");
        const result: ChannelCache = {
          time: Date.now(),
          sourceMode: config.mode,
          sourceUrl: source.url,
          items,
          categories: Array.from(new Set(items.map((item) => item.category))).sort(),
          languages: Array.from(new Set(items.map((item) => item.language).filter(Boolean))).sort(),
        };
        savePlaylistText(context, [{ url: source.url, text }], config.mode, false);
        cache.set(context, result);
        return result;
      } catch (error) {
        errors.push({ url: source.url, error });
        console.warn("[LiveTGTV] Playlist source failed; trying the next source:", source.url, error);
        if (signal?.aborted) throw error;
      }
    }
    if (!forceRefresh && cached?.sourceMode === config.mode && cached.items.length) {
      console.warn("[LiveTGTV] Using in-memory channel data after all playlist sources failed.");
      return cached;
    }
    throw sourceFailureMessage(errors);
  })();

  if (!forceRefresh) pending.set(context, { mode: config.mode, promise: request });
  try { return await request; }
  finally {
    if (!forceRefresh && pending.get(context)?.promise === request) pending.delete(context);
  }
}

async function loadSummaries(context: ProviderContext): Promise<SummaryCache> {
  const config = await getPlaylistSourceConfig(context);
  const cached = summaryCache.get(context);
  if (cached && cached.sourceMode === config.mode && Date.now() - cached.time < SUMMARY_CACHE_MS) return cached;
  const active = summaryPending.get(context);
  if (active?.mode === config.mode) return active.promise;

  const request = (async () => {
    const cacheKey = SUMMARY_KV_CACHE_PREFIX + config.mode;
    let stale: StoredSummaryCache | undefined;
    if (context.kvStore) {
      try {
        await context.kvStore.delete("channelMetadataV1");
        await context.kvStore.delete("channelSummariesV1");
      } catch { /* Older clients may not expose cache deletion reliably. */ }
      try {
        const stored = await context.kvStore.get<StoredSummaryCache>(cacheKey);
        if (stored && Array.isArray(stored.items)) {
          // Persisted summaries are fallback-only: always refresh the live M3U
          // when the provider is opened so changed channels/logos are applied.
          stale = { ...stored, items: compactSummaries(stored.items) };
        }
      } catch (error) {
        console.warn("[LiveTGTV] Could not read cached channel summaries:", error);
      }
    }

    const errors: Array<{ url: string; error: unknown }> = [];
    for (const source of config.sources) {
      try {
        const text = await requestPlaylistText(context, source);
        const items = compactSummaries(parsePlaylistSummaries(text, source.url));
        if (!items.length) throw new Error("playlist contains no valid channel entries");
        savePlaylistText(context, [{ url: source.url, text }], config.mode, false);
        const result: SummaryCache = { time: Date.now(), sourceMode: config.mode, items };
        summaryCache.set(context, result);
        if (context.kvStore) {
          try {
            await context.kvStore.set(cacheKey, {
              expiresAt: Date.now() + SUMMARY_KV_CACHE_MS,
              items,
            } satisfies StoredSummaryCache);
          } catch (error) {
            console.warn("[LiveTGTV] Could not cache channel summaries:", error);
          }
        }
        return result;
      } catch (error) {
        errors.push({ url: source.url, error });
        console.warn("[LiveTGTV] Metadata source failed; trying the next playlist:", source.url, error);
      }
    }
    if (stale?.items.length) {
      const result: SummaryCache = { time: Date.now(), sourceMode: config.mode, items: stale.items };
      summaryCache.set(context, result);
      console.warn("[LiveTGTV] Using saved channel summaries after all playlist sources failed.");
      return result;
    }
    throw sourceFailureMessage(errors);
  })();

  summaryPending.set(context, { mode: config.mode, promise: request });
  try { return await request; }
  finally {
    if (summaryPending.get(context)?.promise === request) summaryPending.delete(context);
  }
}

export async function channelSummaries(context: ProviderContext): Promise<ChannelSummary[]> {
  return (await loadSummaries(context)).items;
}

export async function channelSummariesByCategory(category: string, context: ProviderContext): Promise<ChannelSummary[]> {
  const value = normalize(category);
  return (await channelSummaries(context)).filter((item) =>
    (item.groups || [item.category]).some((group) => normalize(group) === value));
}

export async function channelSummariesByLanguage(language: string, context: ProviderContext): Promise<ChannelSummary[]> {
  const value = normalize(language);
  return (await channelSummaries(context)).filter((item) => normalize(item.language) === value);
}

export async function searchChannelSummaries(query: string, context: ProviderContext): Promise<ChannelSummary[]> {
  const value = normalize(query);
  if (!value) return [];
  return (await channelSummaries(context)).filter((item) =>
    normalize(item.title).includes(value) ||
    normalize(item.tvgId).includes(value) ||
    normalize(item.category).includes(value) ||
    normalize(item.language).includes(value));
}

export async function channels(context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  return (await load(context, signal)).items;
}
export async function refreshChannels(context: ProviderContext, signal?: AbortSignal): Promise<Channel[]> {
  return (await load(context, signal, true)).items;
}
export async function categories(context?: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  if (!context) return [];
  return Array.from(new Set((await channelSummaries(context)).flatMap((item) => item.groups || [item.category]))).sort();
}
export async function languages(context?: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  if (!context) return [];
  return Array.from(new Set((await channelSummaries(context)).map((item) => item.language).filter(Boolean))).sort();
}
export function channelLink(id: string): string { return linkPrefix + encodeURIComponent(id); }
export function channelId(link: string): string {
  if (!String(link || "").startsWith(linkPrefix)) throw new Error("LiveTGTV: invalid channel link");
  try { return decodeURIComponent(link.slice(linkPrefix.length)); } catch { return link.slice(linkPrefix.length); }
}
export async function findChannels(
  id: string,
  context: ProviderContext,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<Channel[]> {
  const config = await getPlaylistSourceConfig(context);
  const cached = forceRefresh ? undefined : getFreshPlaylistText(context, config.mode);
  if (cached?.complete) {
    return cached.entries.flatMap((entry) => parsePlaylist(entry.text, entry.url, id));
  }
  const entries: PlaylistTextEntry[] = cached ? [...cached.entries] : [];
  const byUrl = new Map<string, PlaylistTextEntry>(
    entries.map((entry) => [entry.url, entry] as [string, PlaylistTextEntry]),
  );
  const errors: Array<{ url: string; error: unknown }> = [];

  // Resume from the earliest successful cached URL. This avoids retrying an
  // already-failed earlier endpoint after the catalogue has fallen back.
  const cachedIndexes = entries
    .map((entry) => config.sources.findIndex((source) => source.url === entry.url))
    .filter((index) => index >= 0);
  const startIndex = cachedIndexes.length ? Math.min(...cachedIndexes) : 0;

  // A successful cached source is enough. Only walk to the next playlist when
  // this source is unavailable, malformed, empty, or lacks the selected ID.
  for (const source of config.sources.slice(startIndex)) {
    let entry = byUrl.get(source.url);
    if (!entry) {
      try {
        const text = await requestPlaylistText(context, source, signal, forceRefresh);
        entry = { url: source.url, text };
        entries.push(entry);
        byUrl.set(source.url, entry);
      } catch (error) {
        errors.push({ url: source.url, error });
        console.warn("[LiveTGTV] Playback source failed; trying the next playlist:", source.url, error);
        if (signal?.aborted) throw error;
        continue;
      }
    }

    const matches = parsePlaylist(entry.text, entry.url, id);
    if (matches.length) {
      savePlaylistText(context, entries, config.mode, false);
      return matches;
    }
  }

  // Mark the cache complete only after every configured source was checked.
  if (entries.length) {
    savePlaylistText(context, entries, config.mode, true);
    return [];
  }
  if (errors.length) throw sourceFailureMessage(errors);
  return [];
}
export async function findChannel(id: string, context: ProviderContext, signal?: AbortSignal): Promise<ChannelSummary | undefined> {
  const items = await channelSummaries(context);
  const exact = items.filter((item) => item.id === id);
  if (exact.length) return exact.find((item) => item.image) || exact[0];
  const separator = id.indexOf(":");
  if (separator > 0) {
    let legacyTvgId = id.slice(0, separator);
    try { legacyTvgId = decodeURIComponent(legacyTvgId); } catch { /* Keep opaque ID. */ }
    const matches = items.filter((item) => normalize(item.tvgId) === normalize(legacyTvgId));
    return matches.find((item) => item.image) || matches[0];
  }
  return undefined;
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
