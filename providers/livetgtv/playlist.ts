import { ProviderContext, StreamDrm } from "../types";

export const playlistUrl = "https://livetgtv.lovable.app/api/public/playlist.m3u";
const channelPrefix = "livetgtv://channel/";
const CACHE_MS = 30000;

export interface PlaylistSource {
  url: string;
  type: string;
  headers?: Record<string, string>;
  drm?: StreamDrm;
}

export interface Channel {
  id: string;
  tvgId: string;
  tvgIds: string[];
  title: string;
  image: string;
  logos: string[];
  category: string;
  tags: string[];
  groups: string[];
  sources: PlaylistSource[];
}

type RawEntry = {
  tvgId: string;
  tvgName: string;
  logo: string;
  group: string;
  displayName: string;
  urls: string[];
  headers: Record<string, string>;
  manifestType: string;
  licenseType: string;
  licenseKey: string;
};

type CacheValue = { time: number; channels: Channel[] };
const channelCache = new WeakMap<ProviderContext, CacheValue>();
const channelRequests = new WeakMap<ProviderContext, Promise<Channel[]>>();

function cleanM3uValue(value: string): string {
  return String(value || "")
    .replace(/\uFEFF/g, "")
    .replace(/\\_/g, "_")
    .replace(/\\([\\",])/g, "$1")
    .replace(/&amp;/gi, "&")
    .trim();
}

function normalizeName(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

function channelIdentity(tvgId: string, title: string): string {
  const normalized = normalizeName(title);
  return normalized ? "name:" + normalized : "id:" + tvgId;
}

function readAttribute(value: string, name: string): string {
  const pattern = new RegExp("(?:^|\\s)" + name + "=(?:\"([^\"]*)\"|'([^']*)'|([^\\s]+))", "i");
  const match = value.match(pattern);
  return cleanM3uValue(match ? (match[1] ?? match[2] ?? match[3] ?? "") : "");
}

function findExtInfComma(line: string): number {
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    if (line[index] === '"' && line[index - 1] !== "\\") quoted = !quoted;
    else if (line[index] === "," && !quoted) return index;
  }
  return -1;
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const cleanName = cleanM3uValue(name);
  const cleanValue = cleanM3uValue(value);
  if (!cleanName || !cleanValue) return;
  for (const existing of Object.keys(headers)) {
    if (existing.toLowerCase() === cleanName.toLowerCase()) delete headers[existing];
  }
  headers[cleanName] = cleanValue;
}

function headerNameFromOption(name: string): string {
  const value = name.toLowerCase().replace(/^http-/, "");
  if (value === "user-agent") return "User-Agent";
  if (value === "referer" || value === "referrer") return "Referer";
  if (value === "origin") return "Origin";
  if (value === "cookie") return "Cookie";
  return value.replace(/(^|-)[a-z]/g, (part) => part.toUpperCase());
}

function parseVlcOption(line: string, headers: Record<string, string>): void {
  const option = line.slice("#EXTVLCOPT:".length);
  const separator = option.indexOf("=");
  if (separator < 0) return;
  const name = option.slice(0, separator).trim().toLowerCase();
  const value = option.slice(separator + 1);
  if (name === "http-header") {
    const innerSeparator = value.indexOf("=");
    if (innerSeparator > 0) {
      setHeader(headers, value.slice(0, innerSeparator), value.slice(innerSeparator + 1));
    } else {
      const colon = value.indexOf(":");
      if (colon > 0) setHeader(headers, value.slice(0, colon), value.slice(colon + 1));
    }
    return;
  }
  if (name.startsWith("http-")) {
    setHeader(headers, headerNameFromOption(name), value);
  }
}

function parseExtHttp(line: string, headers: Record<string, string>): void {
  const raw = line.slice("#EXTHTTP:".length).trim();
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const candidates = value.headers && typeof value.headers === "object"
      ? value.headers
      : value;
    for (const [name, item] of Object.entries(candidates as Record<string, unknown>)) {
      if (typeof item !== "string") continue;
      const normalized = name.toLowerCase();
      if (normalized === "cookie" || normalized === "user-agent" ||
          normalized === "referer" || normalized === "referrer" ||
          normalized === "origin" || normalized.startsWith("x-")) {
        setHeader(headers, headerNameFromOption("http-" + normalized), item);
      }
    }
  } catch {
    // Ignore malformed optional header metadata without discarding the channel.
  }
}

function parseClearKeys(value: string): Record<string, string> | undefined {
  const result: Record<string, string> = {};
  for (const pair of value.split(",")) {
    const separator = pair.indexOf(":");
    if (separator < 0) continue;
    const keyId = pair.slice(0, separator).trim().toLowerCase();
    const key = pair.slice(separator + 1).trim().toLowerCase();
    if (/^[a-f0-9]{32}$/.test(keyId) && /^[a-f0-9]{32}$/.test(key)) {
      result[keyId] = key;
    }
  }
  return Object.keys(result).length ? result : undefined;
}

function sourceType(url: string, manifestType: string): string {
  let pathname = "";
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.toLowerCase();
  }
  if (/\.mpd$/.test(pathname)) return "mpd";
  if (/\.m3u8?$/.test(pathname)) return "m3u8";
  if (/\.(mp4|m4v)$/.test(pathname)) return "mp4";
  const declared = manifestType.toLowerCase();
  if (declared === "mpd" || declared.includes("dash")) return "mpd";
  if (declared === "m3u8" || declared === "hls") return "m3u8";
  return "m3u8";
}

function absoluteHttpUrl(value: string): string {
  const url = cleanM3uValue(value);
  if (!/^https?:\/\//i.test(url)) return "";
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : "";
  } catch {
    return "";
  }
}

function emptyEntry(): RawEntry {
  return {
    tvgId: "",
    tvgName: "",
    logo: "",
    group: "",
    displayName: "",
    urls: [],
    headers: {},
    manifestType: "",
    licenseType: "",
    licenseKey: "",
  };
}

function addEntry(
  raw: RawEntry | undefined,
  result: Map<string, Channel>,
): void {
  if (!raw || !raw.urls.length) return;
  const title = raw.tvgName || raw.displayName || raw.tvgId || "Live TV";
  // The same channel may be listed by more than one upstream provider with
  // different tvg-id values. Use its normalized display name as the card key.
  const id = channelIdentity(raw.tvgId, title);
  const category = raw.group || "Other";
  const clearKeys = /clearkey/i.test(raw.licenseType) || raw.licenseKey
    ? parseClearKeys(raw.licenseKey)
    : undefined;
  const drm: StreamDrm | undefined = clearKeys
    ? { type: "clearkey", clearKeys }
    : undefined;

  const sources = raw.urls.map((url) => ({
    url,
    type: sourceType(url, raw.manifestType),
    ...(Object.keys(raw.headers).length ? { headers: { ...raw.headers } } : {}),
    ...(drm ? { drm } : {}),
  }));
  const existing = result.get(id);
  if (existing) {
    if (raw.tvgId && !existing.tvgIds.includes(raw.tvgId)) {
      existing.tvgIds.push(raw.tvgId);
    }
    if (raw.logo && !existing.logos.includes(raw.logo)) {
      existing.logos.push(raw.logo);
    }
    existing.groups = Array.from(new Set([...existing.groups, category]));
    existing.tags = Array.from(new Set([...existing.tags, category]));
    if (!existing.image && raw.logo) existing.image = raw.logo;

    // Do not discard alternate provider URLs or provider-specific auth/DRM.
    // Exact duplicate records are collapsed to avoid duplicate server buttons.
    const seen = new Set(existing.sources.map((source) =>
      JSON.stringify([source.url, source.headers || null, source.drm || null])
    ));
    for (const source of sources) {
      const fingerprint = JSON.stringify([source.url, source.headers || null, source.drm || null]);
      if (!seen.has(fingerprint)) {
        seen.add(fingerprint);
        existing.sources.push(source);
      }
    }
    return;
  }

  result.set(id, {
    id,
    tvgId: raw.tvgId,
    tvgIds: raw.tvgId ? [raw.tvgId] : [],
    title,
    image: raw.logo,
    logos: raw.logo ? [raw.logo] : [],
    category,
    tags: [category],
    groups: [category],
    sources,
  });
}

export function parsePlaylist(data: unknown): Channel[] {
  const text = typeof data === "string" ? data : "";
  if (!text.trim()) throw new Error("LiveTGTV: playlist response is empty");

  const result = new Map<string, Channel>();
  let current: RawEntry | undefined;

  for (const originalLine of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = originalLine.trim();
    if (!line) continue;

    if (line.startsWith("#EXTINF:")) {
      addEntry(current, result);
      current = emptyEntry();
      const comma = findExtInfComma(line);
      const attributes = comma >= 0 ? line.slice(0, comma) : line;
      current.tvgId = readAttribute(attributes, "tvg-id");
      current.tvgName = readAttribute(attributes, "tvg-name");
      current.logo = readAttribute(attributes, "tvg-logo");
      current.group = readAttribute(attributes, "group-title");
      current.displayName = comma >= 0 ? cleanM3uValue(line.slice(comma + 1)) : "";
      continue;
    }

    if (!current || !line.startsWith("#")) {
      if (current && !line.startsWith("#")) {
        const url = absoluteHttpUrl(line);
        if (url) current.urls.push(url);
      }
      continue;
    }

    if (line.startsWith("#EXTGRP:")) {
      current.group = cleanM3uValue(line.slice("#EXTGRP:".length)) || current.group;
    } else if (line.startsWith("#EXTVLCOPT:")) {
      parseVlcOption(line, current.headers);
    } else if (line.startsWith("#EXTHTTP:")) {
      parseExtHttp(line, current.headers);
    } else if (line.startsWith("#KODIPROP:")) {
      const property = line.slice("#KODIPROP:".length);
      const separator = property.indexOf("=");
      if (separator < 0) continue;
      const name = property.slice(0, separator).trim().toLowerCase();
      const value = cleanM3uValue(property.slice(separator + 1));
      if (name.endsWith("manifest_type")) current.manifestType = value;
      else if (name.endsWith("license_type")) current.licenseType = value;
      else if (name.endsWith("license_key")) current.licenseKey = value;
    }
  }

  addEntry(current, result);
  const channels = Array.from(result.values());
  if (!channels.length) throw new Error("LiveTGTV: playlist contains no valid channel entries");
  return channels;
}

export const channelLink = (id: string): string =>
  channelPrefix + encodeURIComponent(id);

export function channelId(link: string): string {
  if (link.startsWith(channelPrefix)) {
    try {
      return decodeURIComponent(link.slice(channelPrefix.length));
    } catch {
      throw new Error("LiveTGTV: invalid channel link");
    }
  }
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

export async function channels(
  providerContext: ProviderContext,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<Channel[]> {
  if (!forceRefresh) {
    const cached = channelCache.get(providerContext);
    if (cached && Date.now() - cached.time < CACHE_MS) return cached.channels;
    const pending = channelRequests.get(providerContext);
    if (pending) return pending;
  }

  const request = (async () => {
    const response = await providerContext.axios.get(playlistUrl, {
      responseType: "text",
      headers: {
        ...providerContext.commonHeaders,
        Accept: "application/vnd.apple.mpegurl, application/x-mpegURL, audio/x-mpegurl, text/plain, */*",
        "Cache-Control": "no-cache",
      },
      timeout: 20000,
      ...(signal ? { signal } : {}),
    });
    const parsed = parsePlaylist(response.data);
    channelCache.set(providerContext, { time: Date.now(), channels: parsed });
    return parsed;
  })();

  if (!forceRefresh) channelRequests.set(providerContext, request);
  try {
    return await request;
  } finally {
    if (!forceRefresh) channelRequests.delete(providerContext);
  }
}

export async function channelsByCategory(
  category: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  const value = normalizeName(category);
  return (await channels(providerContext, signal)).filter((channel) =>
    channel.groups.some((group) => normalizeName(group) === value)
  );
}

export async function channelsByLanguage(
  language: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  return channelsByCategory(language, providerContext, signal);
}

export async function searchChannels(
  query: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  const value = normalizeName(query);
  if (!value) return [];
  return (await channels(providerContext, signal)).filter((channel) =>
    normalizeName(channel.title).includes(value) ||
    normalizeName(channel.tvgId).includes(value) ||
    channel.groups.some((group) => normalizeName(group).includes(value))
  );
}

export async function findChannel(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<Channel | undefined> {
  const all = await channels(providerContext, signal, forceRefresh);
  const exact = all.find((channel) => channel.id === id);
  if (exact) return exact;

  const separator = id.indexOf(":");
  const tvgId = separator < 0 ? id : id.slice(0, separator);
  const title = separator < 0 ? "" : normalizeName(id.slice(separator + 1));
  const matches = all.filter((channel) =>
    channel.tvgId === tvgId || channel.tvgIds.includes(tvgId)
  );
  const exactTitle = matches.find((channel) => normalizeName(channel.title) === title);
  if (exactTitle) return exactTitle;
  if (matches.length === 1) return matches[0];
  return title
    ? all.find((channel) => normalizeName(channel.title) === title)
    : undefined;
}
