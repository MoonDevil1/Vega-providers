import { ProviderContext, StreamDrm } from "../types";

export const PLAYLIST_URL_SETTING_KEY = "livetgtv2_playlist_url";
export const SITE_METADATA_PLAYLIST = "https://livetvbytg.lovable.app/api/public/playlist.m3u";

const INDEX_CACHE_KEY = "livetgtv2_metadata_index_v1";
const INDEX_CACHE_MS = 5 * 60 * 1000;
const RANGE_SIZE = 1024 * 1024;
const MAX_PLAYLIST_BYTES = 32 * 1024 * 1024;
const MAX_FULL_PLAYLIST_BYTES = 7 * 1024 * 1024;

export interface LiveTg2Channel {
  id: string;
  name: string;
  category: string;
  categories: string[];
  language: string;
  logo: string;
  tvgId: string;
}

export interface LiveTg2Query {
  category?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface LiveTg2Page {
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  items: LiveTg2Channel[];
}

export interface LiveTg2StreamEntry {
  id: string;
  title: string;
  category: string;
  language: string;
  url: string;
  headers: Record<string, string>;
  manifestType: string;
  drm?: StreamDrm;
  drmUnsupported?: boolean;
  requiresAuthorization?: boolean;
}

interface ParsedSummary {
  id: string;
  tvgId: string;
  name: string;
  groups: string[];
  language: string;
  logo: string;
}

interface PendingEntry {
  id: string;
  tvgId: string;
  name: string;
  attrs: Record<string, string>;
  group: string;
  headers: Record<string, string>;
  properties: Record<string, string>;
  authRequired: boolean;
}

function clean(value: unknown): string {
  return String(value ?? "").trim();
}

function normalize(value: string): string {
  return clean(value).toLowerCase().replace(/\s+/g, " ");
}

function identity(tvgId: string, title: string): string {
  return tvgId.trim() ? "id:" + normalize(tvgId) : "name:" + normalize(title);
}

export function channelLink(id: string): string {
  return "livetgtv2://channel/" + encodeURIComponent(id);
}

export function channelId(link: string): string {
  const prefix = "livetgtv2://channel/";
  if (!String(link || "").startsWith(prefix)) throw new Error("LiveTGTV 2: invalid channel link");
  try {
    return decodeURIComponent(String(link).slice(prefix.length));
  } catch {
    return String(link).slice(prefix.length);
  }
}

export async function getPlaylistUrl(context: ProviderContext): Promise<string> {
  let value = "";
  try {
    value = clean(await context.kvStore?.get<string>(PLAYLIST_URL_SETTING_KEY));
  } catch {
    // The setting is optional on older hosts; fail with a useful message below.
  }
  if (!value) {
    throw new Error("LiveTGTV 2: add your own M3U playlist URL in the provider settings first.");
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("LiveTGTV 2: the playlist URL is invalid.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("LiveTGTV 2: the playlist URL must use HTTP or HTTPS.");
  }
  return parsed.href;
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
  for (let index = 8; index < line.length; index++) {
    if (line[index] === '"') quoted = !quoted;
    else if (line[index] === "," && !quoted) {
      return { attributes: line.slice(8, index), title: line.slice(index + 1).trim() };
    }
  }
  return { attributes: line.slice(8), title: "" };
}

function normalizeLogo(value: string, baseUrl: string): string {
  const raw = clean(value)
    .replace(/\\\//g, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/\\_/g, "_")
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

function decodePart(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, "%20"));
  } catch {
    return value;
  }
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const rawName = clean(name);
  const aliases: Record<string, string> = {
    "user-agent": "User-Agent",
    referer: "Referer",
    referrer: "Referer",
    origin: "Origin",
    cookie: "Cookie",
    authorization: "Authorization",
  };
  const key = aliases[rawName.toLowerCase()] || rawName;
  const content = clean(value);
  if (!key || !content || /[\r\n]/.test(key) || /[\r\n]/.test(content)) return;
  const existing = Object.keys(headers).find((item) => item.toLowerCase() === key.toLowerCase());
  headers[existing || key] = content;
}

function splitHeaderPairs(value: string): string[] {
  return value.split(/&|;(?=\s*[\w-]+\s*=)/);
}

function parseHeaderPayload(raw: string, headers: Record<string, string>): void {
  const value = clean(raw);
  if (!value) return;
  try {
    const parsed = JSON.parse(value.replace(/\\_/g, "_"));
    const source = parsed && typeof parsed === "object" && parsed.headers && typeof parsed.headers === "object"
      ? parsed.headers
      : parsed;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const [key, item] of Object.entries(source)) {
        if (typeof item === "string" || typeof item === "number") setHeader(headers, key, String(item));
      }
      return;
    }
  } catch {
    // Some playlists encode headers as URL query pairs.
  }
  for (const pair of splitHeaderPairs(value)) {
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    setHeader(headers, decodePart(pair.slice(0, index)), decodePart(pair.slice(index + 1)));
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

function parseClearKey(value: string): Record<string, string> {
  const keys: Record<string, string> = {};
  const raw = clean(value);
  if (!raw) return keys;
  try {
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed?.keys) ? parsed.keys : [];
    for (const entry of entries) {
      if (entry?.kty !== "oct" || typeof entry.kid !== "string" || typeof entry.k !== "string") continue;
      const decode = (input: string) => {
        try {
          const binary = atob(input.replace(/-/g, "+").replace(/_/g, "/"));
          return Array.from(binary).map((char) => ("0" + char.charCodeAt(0).toString(16)).slice(-2)).join("");
        } catch {
          return "";
        }
      };
      const kid = /^[a-f\d]{32}$/i.test(entry.kid) ? entry.kid : decode(entry.kid);
      const key = /^[a-f\d]{32}$/i.test(entry.k) ? entry.k : decode(entry.k);
      if (/^[a-f\d]{32}$/i.test(kid) && /^[a-f\d]{32}$/i.test(key)) {
        keys[kid.toLowerCase()] = key.toLowerCase();
      }
    }
  } catch {
    // Also support Kodi's KID:KEY form below.
  }
  for (const pair of raw.split(",")) {
    const match = pair.trim().match(/^([a-f\d]{32}):([a-f\d]{32})$/i);
    if (match) keys[match[1].toLowerCase()] = match[2].toLowerCase();
  }
  return keys;
}

function readDrm(properties: Record<string, string>): { drm?: StreamDrm; unsupported: boolean } {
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

function resolveStreamUrl(raw: string, headers: Record<string, string>, baseUrl: string): string {
  const pipe = raw.indexOf("|");
  const address = (pipe < 0 ? raw : raw.slice(0, pipe)).trim();
  if (pipe >= 0) parseHeaderPayload(raw.slice(pipe + 1), headers);
  const url = new URL(address, baseUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Unsupported stream URL");
  }
  return url.href;
}

function createParser(baseUrl: string, mode: "metadata" | "streams", targetId?: string) {
  const result: Array<ParsedSummary | LiveTg2StreamEntry> = [];
  let lineBuffer = "";
  let sawHeader = false;
  let pending: PendingEntry | undefined;

  const finishEntry = (rawUrl: string) => {
    if (!pending) return;
    const entry = pending;
    pending = undefined;
    if (mode === "metadata") {
      result.push({
        id: entry.id,
        tvgId: entry.tvgId,
        name: entry.name,
        groups: [entry.group || "Other"],
        language: clean(entry.attrs["tvg-language"] || entry.attrs.language),
        logo: normalizeLogo(entry.attrs["tvg-logo"] || entry.attrs.logo || "", baseUrl),
      });
      return;
    }
    if (targetId && entry.id !== targetId) return;
    try {
      const url = resolveStreamUrl(rawUrl, entry.headers, baseUrl);
      const drm = readDrm(entry.properties);
      const hasAuth = Object.keys(entry.headers).some((key) => /^(cookie|authorization)$/i.test(key));
      result.push({
        id: entry.id,
        title: entry.name,
        category: entry.group || "Other",
        language: clean(entry.attrs["tvg-language"] || entry.attrs.language),
        url,
        headers: { ...entry.headers },
        manifestType: clean(entry.properties["inputstream.adaptive.manifest_type"]).toLowerCase(),
        ...(drm.drm ? { drm: drm.drm } : {}),
        ...(drm.unsupported ? { drmUnsupported: true } : {}),
        ...(entry.authRequired && !hasAuth ? { requiresAuthorization: true } : {}),
      });
    } catch {
      // Ignore malformed media URLs and continue with the remaining playlist entries.
    }
  };

  const processLine = (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    if (/^#EXTM3U/i.test(line)) {
      sawHeader = true;
      return;
    }
    if (/^#EXTINF:/i.test(line)) {
      const parts = extInfParts(line);
      const attrs = parseAttributes(parts.attributes);
      const name = clean(parts.title || attrs["tvg-name"] || attrs["tvg-id"]);
      if (!name) {
        pending = undefined;
        return;
      }
      const tvgId = clean(attrs["tvg-id"]);
      pending = {
        id: identity(tvgId, name),
        tvgId,
        name,
        attrs,
        group: clean(attrs["group-title"]) || "Other",
        headers: {},
        properties: {},
        authRequired: false,
      };
      return;
    }
    if (!pending) return;
    if (/^#EXTGRP:/i.test(line)) {
      pending.group = clean(line.slice(line.indexOf(":") + 1)) || pending.group;
    } else if (/^#EXTHTTP:/i.test(line)) {
      const rawHeaders = line.slice(line.indexOf(":") + 1);
      pending.authRequired ||= /cookie|authorization/i.test(rawHeaders);
      if (mode === "streams") parseHeaderPayload(rawHeaders, pending.headers);
    } else if (/^#KODIPROP:/i.test(line)) {
      if (mode === "streams") {
        const value = line.slice(line.indexOf(":") + 1);
        const equal = value.indexOf("=");
        if (equal > 0) {
          const key = value.slice(0, equal).replace(/\\_/g, "_").trim().toLowerCase();
          const property = value.slice(equal + 1).replace(/\\_/g, "_").trim();
          pending.properties[key] = property;
          if (key.endsWith(".stream_headers")) {
            pending.authRequired ||= /cookie|authorization/i.test(property);
            parseHeaderPayload(property, pending.headers);
          }
        }
      }
    } else if (/^#EXTVLCOPT:/i.test(line)) {
      const option = line.slice(line.indexOf(":") + 1);
      pending.authRequired ||= /^http-(?:cookie|authorization)=/i.test(option);
      if (mode === "streams") parseVlcOption(option, pending.headers);
    } else if (!line.startsWith("#")) {
      finishEntry(line);
    }
  };

  return {
    push(chunk: string) {
      lineBuffer += chunk;
      let boundary = lineBuffer.indexOf("\n");
      while (boundary >= 0) {
        processLine(lineBuffer.slice(0, boundary).replace(/\r$/, ""));
        lineBuffer = lineBuffer.slice(boundary + 1);
        boundary = lineBuffer.indexOf("\n");
      }
    },
    finish() {
      if (lineBuffer) processLine(lineBuffer);
      lineBuffer = "";
      if (!sawHeader) throw new Error("Response is not a valid M3U playlist (missing #EXTM3U).");
      if (!result.length) throw new Error("Playlist contains no matching channel entries.");
      return result;
    },
  };
}

function asBytes(data: unknown): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return Uint8Array.from(data as number[]);
  if (typeof data === "string") {
    const encoder = new TextEncoder();
    return encoder.encode(data);
  }
  return new Uint8Array(0);
}

function responseHeader(headers: unknown, name: string): string {
  if (!headers || typeof headers !== "object") return "";
  const source = headers as Record<string, unknown> & { get?: (key: string) => string | null };
  if (typeof source.get === "function") return clean(source.get(name));
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? clean(source[key]) : "";
}

function parseContentRange(value: string): { start: number; end: number; total: number | null } | undefined {
  const match = value.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!match) return undefined;
  return {
    start: Number(match[1]),
    end: Number(match[2]),
    total: match[3] === "*" ? null : Number(match[3]),
  };
}

async function scanPlaylist(
  url: string,
  context: ProviderContext,
  mode: "metadata" | "streams",
  targetId?: string,
  signal?: AbortSignal,
): Promise<Array<ParsedSummary | LiveTg2StreamEntry>> {
  const parser = createParser(url, mode, targetId);
  const decoder = new TextDecoder("utf-8");
  let decoderCarry = new Uint8Array(0);
  const processBytes = (data: unknown, final = false) => {
    const incoming = asBytes(data);
    const bytes = new Uint8Array(decoderCarry.length + incoming.length);
    bytes.set(decoderCarry, 0);
    bytes.set(incoming, decoderCarry.length);
    let safeEnd = bytes.length;
    if (!final && safeEnd > 0) {
      let lead = safeEnd - 1;
      while (lead >= 0 && (bytes[lead] & 0xc0) === 0x80) lead--;
      if (lead >= 0) {
        const firstByte = bytes[lead];
        const expected = firstByte < 0x80 ? 1 : firstByte < 0xe0 ? 2 : firstByte < 0xf0 ? 3 : 4;
        if (safeEnd - lead < expected) safeEnd = lead;
      }
    }
    parser.push(decoder.decode(bytes.subarray(0, safeEnd)));
    decoderCarry = bytes.slice(safeEnd);
  };
  const request = (start: number, end: number) => context.axios.get(url, {
    headers: {
      ...context.commonHeaders,
      Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*",
      Range: "bytes=" + start + "-" + end,
    },
    responseType: "arraybuffer",
    timeout: 30000,
    maxRedirects: 5,
    ...(signal ? { signal } : {}),
  });

  const first = await request(0, RANGE_SIZE - 1);
  const status = Number(first.status || 200);
  if (status < 200 || status >= 300) throw new Error("Playlist request failed with HTTP " + status + ".");
  const firstBytes = asBytes(first.data);
  if (status !== 206) {
    if (firstBytes.byteLength > MAX_FULL_PLAYLIST_BYTES) {
      throw new Error("This playlist server does not support byte-range requests and its full response is too large for Vega Desktop. Use a playlist host that supports HTTP Range requests.");
    }
    processBytes(first.data, true);
    parser.push(decoder.decode());
    return parser.finish();
  }

  let range = parseContentRange(responseHeader(first.headers, "content-range"));
  if (!range || range.start !== 0 || range.end < 0) {
    throw new Error("Playlist server returned an invalid byte-range response.");
  }
  let consumed = 0;
  processBytes(first.data);
  consumed += firstBytes.byteLength;
  let next = range.end + 1;
  let total = range.total;
  let lastChunkSize = firstBytes.byteLength;

  if (total !== null && total > MAX_PLAYLIST_BYTES) {
    throw new Error("Playlist exceeds the Windows-safe 32 MB scan limit.");
  }

  while ((total !== null && next < total) || (total === null && lastChunkSize === RANGE_SIZE)) {
    if (consumed >= MAX_PLAYLIST_BYTES) throw new Error("Playlist exceeds the Windows-safe 32 MB scan limit.");
    const end = Math.min(next + RANGE_SIZE - 1, total === null ? next + RANGE_SIZE - 1 : total - 1);
    const response = await request(next, end);
    const nextStatus = Number(response.status || 200);
    if (nextStatus !== 206) {
      throw new Error("Playlist server stopped supporting byte-range requests at byte " + next + ".");
    }
    range = parseContentRange(responseHeader(response.headers, "content-range"));
    if (!range || range.start !== next || range.end < range.start) {
      throw new Error("Playlist server returned an inconsistent byte range.");
    }
    const bytes = asBytes(response.data);
    if (!bytes.byteLength) break;
    processBytes(response.data);
    consumed += bytes.byteLength;
    lastChunkSize = bytes.byteLength;
    next = range.end + 1;
    if (range.total !== null) total = range.total;
    else if (bytes.byteLength < RANGE_SIZE) total = next;
    if (total !== null && total > MAX_PLAYLIST_BYTES) {
      throw new Error("Playlist exceeds the Windows-safe 32 MB scan limit.");
    }
  }

  processBytes(new Uint8Array(0), true);
  return parser.finish();
}

function isMoviesOrKids(value: string): boolean {
  const key = normalize(value);
  return key === "movie" || key === "movies" || key === "kid" || key === "kids" ||
    key === "children" || key === "children's";
}

function wantedCategory(value: string, category: string): boolean {
  const a = normalize(value);
  const b = normalize(category);
  if (b === "movies") return a === "movie" || a === "movies";
  if (b === "kids") return a === "kid" || a === "kids" || a === "children" || a === "children's";
  return a === b;
}

function logoNameKey(value: string): string {
  return normalize(value)
    .replace(/\b(?:hd|sd|fhd|uhd|4k|1080p)\b/g, "")
    .replace(/[^\w\u0900-\u097f]+/g, " ")
    .trim();
}

function mergeSummaries(items: ParsedSummary[], logos: ParsedSummary[]): LiveTg2Channel[] {
  const logoById = new Map<string, string>();
  const logoByName = new Map<string, string>();
  for (const item of logos) {
    if (!item.logo) continue;
    if (!logoById.has(item.id)) logoById.set(item.id, item.logo);
    const nameKey = normalize(item.name);
    const looseKey = logoNameKey(item.name);
    if (nameKey && !logoByName.has(nameKey)) logoByName.set(nameKey, item.logo);
    if (looseKey && !logoByName.has(looseKey)) logoByName.set(looseKey, item.logo);
  }

  const map = new Map<string, LiveTg2Channel>();
  for (const item of items) {
    const groups = (item.groups || []).map(clean).filter(Boolean);
    const categories = Array.from(new Set(groups.filter(isMoviesOrKids)));
    if (!categories.length) continue;
    const previous = map.get(item.id);
    const siteLogo = logoById.get(item.id) || logoByName.get(normalize(item.name)) || logoByName.get(logoNameKey(item.name)) || "";
    const logo = siteLogo || item.logo;
    if (previous) {
      previous.categories = Array.from(new Set([...previous.categories, ...categories]));
      if (!previous.logo && logo) previous.logo = logo;
      if (!previous.language && item.language) previous.language = item.language;
      continue;
    }
    map.set(item.id, {
      id: item.id,
      name: item.name,
      category: categories[0],
      categories,
      language: item.language,
      logo,
      tvgId: item.tvgId,
    });
  }
  return Array.from(map.values());
}

export async function getChannelIndex(
  context: ProviderContext,
  signal?: AbortSignal,
): Promise<LiveTg2Channel[]> {
  const playlistUrl = await getPlaylistUrl(context);
  if (context.kvStore) {
    try {
      const cached = await context.kvStore.get<{ playlistUrl: string; expiresAt: number; items: LiveTg2Channel[] }>(INDEX_CACHE_KEY);
      if (cached && cached.playlistUrl === playlistUrl && cached.expiresAt > Date.now() && Array.isArray(cached.items)) {
        return cached.items;
      }
    } catch {
      // Cache misses are harmless; continue with the user's playlist.
    }
  }

  const userPromise = scanPlaylist(playlistUrl, context, "metadata", undefined, signal) as Promise<ParsedSummary[]>;
  let siteLogos: ParsedSummary[] = [];
  try {
    siteLogos = await scanPlaylist(SITE_METADATA_PLAYLIST, context, "metadata", undefined, signal) as ParsedSummary[];
  } catch (error) {
    console.warn("[LiveTGTV 2] Website artwork catalogue unavailable; using logos from the user's playlist.", error);
  }
  const userItems = await userPromise;
  const items = mergeSummaries(userItems, siteLogos);
  if (context.kvStore) {
    try {
      const serialized = JSON.stringify(items);
      if (serialized.length < 900000) {
        await context.kvStore.set(INDEX_CACHE_KEY, {
          playlistUrl,
          expiresAt: Date.now() + INDEX_CACHE_MS,
          items,
        });
      }
    } catch (error) {
      console.warn("[LiveTGTV 2] Could not persist the compact channel index.", error);
    }
  }
  return items;
}

export async function getChannelPage(
  context: ProviderContext,
  query: LiveTg2Query = {},
  signal?: AbortSignal,
): Promise<LiveTg2Page> {
  const page = Math.max(1, Math.floor(query.page || 1));
  const pageSize = Math.max(1, Math.min(40, Math.floor(query.pageSize || 10)));
  const category = clean(query.category);
  const search = normalize(query.search || "");
  const all = await getChannelIndex(context, signal);
  const filtered = all.filter((item) =>
    (!category || item.categories.some((value) => wantedCategory(value, category))) &&
    (!search || normalize(item.name).includes(search) ||
      normalize(item.tvgId).includes(search) ||
      item.categories.some((value) => normalize(value).includes(search)) ||
      normalize(item.language).includes(search)),
  );
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  return { page, pageSize, total: filtered.length, hasMore: start + items.length < filtered.length, items };
}

export async function getChannelRecord(
  context: ProviderContext,
  id: string,
  signal?: AbortSignal,
): Promise<LiveTg2Channel | undefined> {
  return (await getChannelIndex(context, signal)).find((item) => item.id === id);
}

export async function getChannelCategories(
  context: ProviderContext,
  signal?: AbortSignal,
): Promise<string[]> {
  return Array.from(new Set((await getChannelIndex(context, signal)).flatMap((item) => item.categories))).sort();
}

export async function getChannelStreams(
  context: ProviderContext,
  id: string,
  signal?: AbortSignal,
): Promise<LiveTg2StreamEntry[]> {
  const playlistUrl = await getPlaylistUrl(context);
  return await scanPlaylist(playlistUrl, context, "streams", id, signal) as LiveTg2StreamEntry[];
}

export function parsePlaylistMetadata(text: string, baseUrl: string): ParsedSummary[] {
  const parser = createParser(baseUrl, "metadata");
  parser.push(text);
  return parser.finish() as ParsedSummary[];
}

export function parsePlaylistStreams(text: string, baseUrl: string, targetId: string): LiveTg2StreamEntry[] {
  const parser = createParser(baseUrl, "streams", targetId);
  parser.push(text);
  return parser.finish() as LiveTg2StreamEntry[];
}
