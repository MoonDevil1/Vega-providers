import { ProviderContext, StreamDrm } from "../types";

export const SITE_METADATA_URL = "https://livetvbytg.lovable.app/api/public/playlist.m3u";
export const DEFAULT_PLAYLIST_URL = SITE_METADATA_URL;
export const PLAYLIST_SETTING_KEY = "livetgtv2_playlist_url";

const METADATA_CACHE_KEY = "livetgtv2_site_metadata_v1";
const METADATA_CACHE_MS = 3 * 60 * 1000;

export interface SiteChannel {
  id: string;
  tvgId: string;
  title: string;
  category: string;
  language: string;
  logo: string;
}

export interface ResolvedChannelSource {
  url: string;
  headers: Record<string, string>;
  manifestType: string;
  drm?: StreamDrm;
  drmUnsupported?: boolean;
  title: string;
  category: string;
}

type StoredMetadata = { expiresAt: number; playlistUrl: string; items: SiteChannel[] };
let playlistRefreshSequence = 0;

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

function normalize(value: string): string {
  return clean(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\b(?:uhd|fhd|hd|sd|4k|1080p|720p)\b/g, "")
    .replace(/[^a-z0-9]+/g, "");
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

function parseAttributes(value: string): Record<string, string> {
  const result: Record<string, string> = {};
  const re = /([\w-]+)=(?:"([^"]*)"|'([^']*)'|([^\s,]*))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    result[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return result;
}

function normalizeLogo(value: string, baseUrl: string): string {
  const raw = clean(value).replace(/\\\//g, "/").replace(/\\u0026/gi, "&").replace(/&amp;/gi, "&");
  if (!raw) return "";
  try {
    const decoded = /^https?%3a%2f%2f/i.test(raw) ? decodeURIComponent(raw) : raw;
    const url = new URL(decoded, baseUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export function decodePlaylistText(data: unknown): string {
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

/** Parse only website artwork metadata. Stream URLs, cookies and DRM data are discarded. */
export function parseSiteMetadataPlaylist(text: string, baseUrl = SITE_METADATA_URL): SiteChannel[] {
  const source = String(text || "").replace(/^\uFEFF/, "");
  if (!source.trimStart().startsWith("#EXTM3U")) throw new Error("LiveTGTV2: site metadata is not a valid M3U playlist");

  const byId = new Map<string, SiteChannel>();
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!/^#EXTINF:/i.test(line)) continue;
    const parts = extInfParts(line);
    const attrs = parseAttributes(parts.attributes);
    const tvgId = clean(attrs["tvg-id"]);
    const title = clean(parts.title || attrs["tvg-name"] || tvgId);
    if (!title) continue;
    const key = (tvgId || normalize(title)).toLowerCase();
    if (!key) continue;
    const item: SiteChannel = {
      id: tvgId || key,
      tvgId,
      title,
      category: clean(attrs["group-title"]) || "Other",
      language: clean(attrs["tvg-language"] || attrs.language),
      logo: normalizeLogo(attrs["tvg-logo"] || attrs.logo || "", baseUrl),
    };
    const existing = byId.get(key);
    if (!existing) byId.set(key, item);
    else {
      if (!existing.logo && item.logo) existing.logo = item.logo;
      if (!existing.language && item.language) existing.language = item.language;
      if (existing.category === "Other" && item.category !== "Other") existing.category = item.category;
    }
  }
  return Array.from(byId.values());
}

function headerName(name: string): string {
  const aliases: Record<string, string> = {
    "user-agent": "User-Agent",
    referer: "Referer",
    referrer: "Referer",
    origin: "Origin",
    cookie: "Cookie",
    authorization: "Authorization",
  };
  return aliases[name.trim().toLowerCase()] || name.trim();
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const key = headerName(name);
  const content = clean(value);
  if (!key || !content || /[\r\n]/.test(key) || /[\r\n]/.test(content)) return;
  const existing = Object.keys(headers).find((item) => item.toLowerCase() === key.toLowerCase());
  headers[existing || key] = content;
}

function decodeHeaderPart(value: string): string {
  try { return decodeURIComponent(value.replace(/\+/g, "%20")); } catch { return value; }
}

function parseHeaderPayload(raw: string, headers: Record<string, string>): void {
  const value = clean(raw);
  if (!value) return;
  try {
    const parsed = JSON.parse(value);
    const source = parsed && typeof parsed === "object" && parsed.headers && typeof parsed.headers === "object"
      ? parsed.headers : parsed;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const [key, item] of Object.entries(source)) {
        if (typeof item === "string" || typeof item === "number") setHeader(headers, key, String(item));
      }
      return;
    }
  } catch { /* Some M3U files use URL-encoded header pairs. */ }
  for (const pair of value.split(/&|;(?=\s*[\w-]+\s*=)/)) {
    const index = pair.indexOf("=");
    if (index > 0) setHeader(headers, decodeHeaderPart(pair.slice(0, index)), decodeHeaderPart(pair.slice(index + 1)));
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
    "http-user-agent": "User-Agent",
    "http-referrer": "Referer",
    "http-referer": "Referer",
    "http-origin": "Origin",
    "http-cookie": "Cookie",
    "http-authorization": "Authorization",
  };
  if (names[option]) setHeader(headers, names[option], value);
}

function parseClearKeys(value: string): Record<string, string> {
  const result: Record<string, string> = {};
  const raw = clean(value);
  try {
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed?.keys) ? parsed.keys : [];
    const decodeHex = (input: string) => {
      try {
        let encoded = input.replace(/-/g, "+").replace(/_/g, "/");
        encoded += "=".repeat((4 - encoded.length % 4) % 4);
        const binary = atob(encoded);
        return Array.from(binary).map((char) => ("0" + char.charCodeAt(0).toString(16)).slice(-2)).join("");
      } catch { return ""; }
    };
    for (const entry of entries) {
      if (entry?.kty !== "oct" || typeof entry.kid !== "string" || typeof entry.k !== "string") continue;
      const kid = /^[a-f\d]{32}$/i.test(entry.kid) ? entry.kid : decodeHex(entry.kid);
      const key = /^[a-f\d]{32}$/i.test(entry.k) ? entry.k : decodeHex(entry.k);
      if (/^[a-f\d]{32}$/i.test(kid) && /^[a-f\d]{32}$/i.test(key)) {
        result[kid.toLowerCase()] = key.toLowerCase();
      }
    }
  } catch { /* Kodi's KID:KEY form is handled below. */ }
  for (const pair of raw.split(",")) {
    const match = pair.trim().match(/^([a-f\d]{32}):([a-f\d]{32})$/i);
    if (match) result[match[1].toLowerCase()] = match[2].toLowerCase();
  }
  return result;
}
function parseDrm(properties: Record<string, string>): { drm?: StreamDrm; unsupported: boolean } {
  const kind = clean(properties["inputstream.adaptive.license_type"]).toLowerCase();
  const license = clean(properties["inputstream.adaptive.license_key"]);
  if (!kind && !license) return { unsupported: false };
  if (kind === "clearkey" || kind === "org.w3.clearkey") {
    const clearKeys = parseClearKeys(license);
    return Object.keys(clearKeys).length
      ? { drm: { type: "clearkey", clearKeys }, unsupported: false }
      : { unsupported: true };
  }
  return { unsupported: true };
}

function matchesTarget(tvgId: string, names: string[], target: SiteChannel): boolean {
  if (target.tvgId && tvgId && target.tvgId.toLowerCase() === tvgId.toLowerCase()) return true;
  const wanted = normalize(target.title);
  return wanted.length >= 4 && names.some((name) => normalize(name) === wanted);
}

/** Find only the selected channel in the user's playlist; never use the site's stream URLs. */
export function parseUserPlaylistForChannel(
  text: string,
  playlistUrl: string,
  target: SiteChannel,
): ResolvedChannelSource[] {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  const result: ResolvedChannelSource[] = [];
  let pending: {
    tvgId: string;
    names: string[];
    category: string;
    headers: Record<string, string>;
    properties: Record<string, string>;
  } | undefined;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) {
      const parts = extInfParts(line);
      const attrs = parseAttributes(parts.attributes);
      pending = {
        tvgId: clean(attrs["tvg-id"]),
        names: [clean(parts.title), clean(attrs["tvg-name"])].filter(Boolean),
        category: clean(attrs["group-title"]) || target.category,
        headers: {},
        properties: {},
      };
      continue;
    }
    if (!pending) continue;

    if (/^#EXTHTTP:/i.test(line)) {
      parseHeaderPayload(line.slice(line.indexOf(":") + 1), pending.headers);
    } else if (/^#EXTVLCOPT:/i.test(line)) {
      parseVlcOption(line.slice(line.indexOf(":") + 1), pending.headers);
    } else if (/^#KODIPROP:/i.test(line)) {
      const value = line.slice(line.indexOf(":") + 1);
      const equal = value.indexOf("=");
      if (equal > 0) {
        const key = value.slice(0, equal).replace(/\\_/g, "_").trim().toLowerCase();
        pending.properties[key] = value.slice(equal + 1).replace(/\\_/g, "_").trim();
        if (key.endsWith(".stream_headers")) parseHeaderPayload(pending.properties[key], pending.headers);
      }
    } else if (!line.startsWith("#")) {
      const pipe = line.indexOf("|");
      const rawUrl = (pipe < 0 ? line : line.slice(0, pipe)).trim();
      if (pipe >= 0) parseHeaderPayload(line.slice(pipe + 1), pending.headers);
      if (matchesTarget(pending.tvgId, pending.names, target)) {
        try {
          const url = new URL(rawUrl, playlistUrl);
          if (url.protocol === "http:" || url.protocol === "https:") {
            const drm = parseDrm(pending.properties);
            const manifestType = clean(pending.properties["inputstream.adaptive.manifest_type"]).toLowerCase();
            result.push({
              url: url.href,
              headers: { ...pending.headers },
              manifestType,
              ...(drm.drm ? { drm: drm.drm } : {}),
              ...(drm.unsupported ? { drmUnsupported: true } : {}),
              title: target.title,
              category: target.category,
            });
          }
        } catch { /* Ignore malformed URLs and continue looking for alternate entries. */ }
      }
      pending = undefined;
    }
  }
  return result;
}

async function fetchPlaylistText(
  context: ProviderContext,
  url: string,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<string> {
  const requestUrl = forceRefresh
    ? (() => {
        const parsed = new URL(url);
        parsed.searchParams.set("_vega_refresh", Date.now() + "-" + (++playlistRefreshSequence));
        return parsed.href;
      })()
    : url;
  const response = await context.axios.get(requestUrl, {
    headers: {
      ...context.commonHeaders,
      Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*",
      ...(forceRefresh ? { "Cache-Control": "no-cache, no-store, max-age=0", Pragma: "no-cache" } : {}),
    },
    responseType: "arraybuffer",
    timeout: 30000,
    maxRedirects: 5,
    ...(signal ? { signal } : {}),
  });
  const text = decodePlaylistText(response.data);
  if (!text.replace(/^\uFEFF/, "").trimStart().startsWith("#EXTM3U")) {
    throw new Error("response is not a valid M3U playlist");
  }
  return text;
}

export async function getSiteChannels(context: ProviderContext, signal?: AbortSignal): Promise<SiteChannel[]> {
  const playlistUrl = await getUserPlaylistUrl(context);
  let stale: SiteChannel[] | undefined;
  if (context.kvStore) {
    try {
      const saved = await context.kvStore.get<StoredMetadata>(METADATA_CACHE_KEY);
      if (saved && saved.playlistUrl === playlistUrl && Array.isArray(saved.items)) {
        stale = saved.items;
        if (saved.expiresAt > Date.now()) return saved.items;
      }
    } catch { /* Continue with the live metadata feed. */ }
  }

  try {
    const playlist = await fetchPlaylistText(context, playlistUrl, signal);
    const items = parseSiteMetadataPlaylist(playlist);
    if (!items.length) throw new Error("site metadata feed contains no channel records");
    if (context.kvStore) {
      try {
        await context.kvStore.set(METADATA_CACHE_KEY, {
          expiresAt: Date.now() + METADATA_CACHE_MS,
          playlistUrl,
          items,
        } satisfies StoredMetadata);
      } catch { /* The live result remains usable if KV storage is unavailable. */ }
    }
    return items;
  } catch (error) {
    if (stale?.length) return stale;
    throw new Error("LiveTGTV2: could not load channels from the configured M3U playlist: " +
      (error instanceof Error ? error.message : String(error)));
  }
}

export async function getSiteChannel(
  context: ProviderContext,
  id: string,
  signal?: AbortSignal,
): Promise<SiteChannel | undefined> {
  const decoded = (() => { try { return decodeURIComponent(id); } catch { return id; } })();
  return (await getSiteChannels(context, signal)).find((item) =>
    item.id === decoded || item.tvgId === decoded || normalize(item.title) === normalize(decoded));
}

export async function getSiteChannelPage(
  context: ProviderContext,
  query: { category?: string; search?: string; page?: number; pageSize?: number } = {},
  signal?: AbortSignal,
): Promise<{ items: SiteChannel[]; total: number; page: number; pageSize: number; hasMore: boolean }> {
  const all = await getSiteChannels(context, signal);
  const category = clean(query.category).toLowerCase();
  const search = normalize(clean(query.search));
  const filtered = all.filter((item) =>
    (!category || item.category.toLowerCase() === category) &&
    (!search || normalize(item.title).includes(search) ||
      normalize(item.tvgId).includes(search) || normalize(item.category).includes(search)));
  const page = Math.max(1, Math.floor(query.page || 1));
  const pageSize = Math.max(1, Math.min(40, Math.floor(query.pageSize || 10)));
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  return { items, total: filtered.length, page, pageSize, hasMore: start + items.length < filtered.length };
}

export async function getUserPlaylistUrl(context: ProviderContext): Promise<string> {
  let value = DEFAULT_PLAYLIST_URL;
  try {
    value = clean(await context.kvStore?.get<string>(PLAYLIST_SETTING_KEY)) || DEFAULT_PLAYLIST_URL;
  } catch { /* Use the TG Hub default when settings storage is unavailable. */ }
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error("LiveTGTV2: enter a valid playlist URL in provider settings"); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("LiveTGTV2: playlist URL must use HTTP or HTTPS");
  }
  return parsed.href;
}

export async function getUserPlaylistSources(
  context: ProviderContext,
  channel: SiteChannel,
  signal?: AbortSignal,
): Promise<ResolvedChannelSource[]> {
  const playlistUrl = await getUserPlaylistUrl(context);
  const text = await fetchPlaylistText(context, playlistUrl, signal, true);
  return parseUserPlaylistForChannel(text, playlistUrl, channel);
}

export function channelLink(id: string): string {
  return "livetgtv2://channel/" + encodeURIComponent(id);
}

export function channelId(link: string): string {
  const prefix = "livetgtv2://channel/";
  if (!link.startsWith(prefix)) throw new Error("LiveTGTV2: invalid channel selection");
  const id = link.slice(prefix.length);
  try { return decodeURIComponent(id); } catch { return id; }
}
