import { ProviderContext, StreamDrm } from "../types";

export const website = "https://livetgtv.lovable.app";
export const channelsUrl = website + "/api/public/channels";
export const channelDetailUrl = (id: string) => channelsUrl + "/" + encodeURIComponent(id);
export const playlistUrl = website + "/api/public/playlist.m3u";
export const alternativePlaylistUrl = "https://still-haze-50d5.lindahicks827.workers.dev/playlist.m3u";
export const HUB_PLAYLIST_URL = "https://tghub.lindahicks827.workers.dev/";
export const FALLBACK_PLAYLIST_URL = "https://hjh-545.pages.dev/";
// The TG TV playlist page publishes the Hub root as its second backup playlist.
export const playlistUrls = [playlistUrl, alternativePlaylistUrl, HUB_PLAYLIST_URL, FALLBACK_PLAYLIST_URL];
const channelPrefix = "livetgtv://channel/";

export interface Channel {
  id: string;
  apiId: string;
  tvgId: string;
  title: string;
  image: string;
  groups: string[];
}

export interface Source {
  channel: Channel;
  group: string;
  url: string;
  headers: Record<string, string>;
  properties: Record<string, string>;
  drm?: StreamDrm;
  playlistUrl?: string;
}

type ApiDrm = {
  type?: unknown;
  keyId?: unknown;
  key?: unknown;
  clearKeys?: unknown;
  licenseServer?: unknown;
  licenseUrl?: unknown;
  headers?: unknown;
  multiDrm?: unknown;
  contentId?: unknown;
  certificateUrl?: unknown;
  base64Certificate?: unknown;
};

type ApiChannel = {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  group?: unknown;
  groups?: unknown;
  logo?: unknown;
  drm?: unknown;
  requiresDrm?: unknown;
  requiresAuthorization?: unknown;
};

type CacheValue = { time: number; channels: Channel[] };
const channelCache = new WeakMap<ProviderContext, CacheValue>();
const channelRequests = new WeakMap<ProviderContext, Promise<Channel[]>>();
const fallbackCache = new WeakMap<ProviderContext, { expiresAt: number; sources: Source[] }>();
const fallbackRequests = new WeakMap<ProviderContext, Promise<Source[]>>();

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

function normalizeIdentityName(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

function normalizeMatchName(value: string): string {
  return normalizeIdentityName(value)
    .replace(/\b(?:hd|fhd|uhd|4k)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function normalizeImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.trim().replace(/&amp;/gi, "&").split(String.fromCharCode(92) + "_").join("_");
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return website + raw;
  return "";
}

export function decodeResponseText(data: unknown): string {
  if (typeof data === "string") return data;
  let bytes: Uint8Array;
  if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data);
  } else if (ArrayBuffer.isView(data)) {
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } else if (Array.isArray(data)) {
    bytes = Uint8Array.from(data as number[]);
  } else {
    return String(data ?? "");
  }
  if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(bytes);
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    chunks.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192))));
  }
  try {
    return decodeURIComponent(escape(chunks.join("")));
  } catch {
    return chunks.join("");
  }
}

export function parseResponseJson(data: unknown): any {
  if (data && typeof data === "object" && !ArrayBuffer.isView(data) && !(data instanceof ArrayBuffer)) {
    return data;
  }
  return JSON.parse(decodeResponseText(data));
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const rawName = String(name || "").trim();
  const rawValue = String(value ?? "").trim();
  const aliases: Record<string, string> = {
    cookie: "Cookie",
    origin: "Origin",
    referer: "Referer",
    referrer: "Referer",
    "user-agent": "User-Agent",
    authorization: "Authorization",
  };
  const key = aliases[rawName.toLowerCase()] || rawName;
  if (!key || /[\r\n]/.test(key + rawValue)) return;
  const existing = Object.keys(headers).find((item) => item.toLowerCase() === key.toLowerCase());
  if (existing) delete headers[existing];
  if (rawValue) headers[key] = rawValue;
}

function parseHeaderPayload(raw: string, headers: Record<string, string>): void {
  const value = raw.trim();
  if (!value) return;
  try {
    const parsed = JSON.parse(value);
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
    // Some M3U providers encode the same headers as query-string pairs.
  }
  for (const pair of value.split(/[&;]/)) {
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    try {
      setHeader(
        headers,
        decodeURIComponent(pair.slice(0, index).trim()),
        decodeURIComponent(pair.slice(index + 1).trim()),
      );
    } catch {
      // Ignore malformed optional header pairs.
    }
  }
}

function buildSourceUrl(rawUrl: string, headers: Record<string, string>): string {
  const pipe = rawUrl.indexOf("|");
  const url = (pipe < 0 ? rawUrl : rawUrl.slice(0, pipe)).trim();
  if (pipe >= 0) parseHeaderPayload(rawUrl.slice(pipe + 1), headers);

  // DASH segment requests do not inherit query strings from the MPD URL.
  // Preserve Jio's signed token as a cookie for the media requests.
  const signed = url.match(/^https?:\/\/([^/?#]+)[^?#]*\?([^#]*)/i);
  if (signed && /(?:^|\.)cdn\.jio\.com$/i.test(signed[1])) {
    const token = new URLSearchParams(signed[2]).get("__hdnea__");
    if (token) {
      const cookieKey = Object.keys(headers).find((key) => key.toLowerCase() === "cookie");
      const cookies = cookieKey ? headers[cookieKey] : "";
      if (!/(?:^|;\s*)__hdnea__=/.test(cookies)) {
        setHeader(headers, "Cookie", (cookies ? cookies + "; " : "") + "__hdnea__=" + token);
      }
    }
  }
  return url;
}

function normalizeDrm(value: unknown): StreamDrm | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const drm = value as ApiDrm;
  const kind = typeof drm.type === "string" ? drm.type.trim().toLowerCase() : "";
  if (!kind) return undefined;

  if (kind === "clearkey" || kind === "org.w3.clearkey") {
    const clearKeys: Record<string, string> = {};
    if (drm.clearKeys && typeof drm.clearKeys === "object" && !Array.isArray(drm.clearKeys)) {
      for (const [kid, key] of Object.entries(drm.clearKeys as Record<string, unknown>)) {
        if (/^[a-f\d]{32}$/i.test(kid) && /^[a-f\d]{32}$/i.test(String(key))) {
          clearKeys[kid.toLowerCase()] = String(key).toLowerCase();
        }
      }
    } else if (typeof drm.keyId === "string" && typeof drm.key === "string" &&
      /^[a-f\d]{32}$/i.test(drm.keyId) && /^[a-f\d]{32}$/i.test(drm.key)) {
      clearKeys[drm.keyId.toLowerCase()] = drm.key.toLowerCase();
    }
    return Object.keys(clearKeys).length ? { type: "clearkey", clearKeys } : undefined;
  }

  if (["widevine", "playready", "fairplay"].includes(kind)) {
    const licenseServer = typeof drm.licenseServer === "string"
      ? drm.licenseServer
      : typeof drm.licenseUrl === "string" ? drm.licenseUrl : "";
    if (!licenseServer) return undefined;
    const headers: Record<string, string> = {};
    if (drm.headers && typeof drm.headers === "object" && !Array.isArray(drm.headers)) {
      for (const [key, item] of Object.entries(drm.headers as Record<string, unknown>)) {
        if (typeof item === "string") setHeader(headers, key, item);
      }
    }
    return {
      type: kind as StreamDrm["type"],
      licenseServer,
      ...(Object.keys(headers).length ? { headers } : {}),
      ...(drm.multiDrm === true ? { multiDrm: true } : {}),
      ...(typeof drm.contentId === "string" ? { contentId: drm.contentId } : {}),
      ...(typeof drm.certificateUrl === "string" ? { certificateUrl: drm.certificateUrl } : {}),
      ...(drm.base64Certificate === true ? { base64Certificate: true } : {}),
    };
  }
  return undefined;
}

function applyDrmProperties(value: unknown, properties: Record<string, string>): void {
  if (value == null) return;
  if (typeof value !== "object" || Array.isArray(value)) {
    properties["inputstream.adaptive.license_type"] = "invalid";
    return;
  }
  const drm = value as ApiDrm;
  const kind = typeof drm.type === "string" ? drm.type.trim() : "";
  properties["inputstream.adaptive.license_type"] = kind || "invalid";
  if (drm.clearKeys && typeof drm.clearKeys === "object" && !Array.isArray(drm.clearKeys)) {
    properties["inputstream.adaptive.license_key"] = Object.entries(drm.clearKeys as Record<string, unknown>)
      .map(([kid, key]) => String(kid) + ":" + String(key))
      .join(",");
  } else if (drm.keyId !== undefined || drm.key !== undefined) {
    properties["inputstream.adaptive.license_key"] = String(drm.keyId ?? "") + ":" + String(drm.key ?? "");
  } else {
    properties["inputstream.adaptive.license_key"] = "";
  }
}

function extractLiveId(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.searchParams.get("liveid") || "";
  } catch {
    return "";
  }
}

function channelIdentity(rawId: string, title: string): string {
  const cleanId = rawId.trim();
  const slug = normalizeIdentityName(title);
  return (cleanId || "name") + ":" + slug;
}

function parseAttributes(line: string): Record<string, string> {
  const values: Record<string, string> = {};
  const expression = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(line))) {
    values[match[1].toLowerCase()] = String(match[2] ?? match[3] ?? match[4] ?? "").trim();
  }
  return values;
}

function findUnquotedComma(value: string): number {
  let quote = "";
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if ((character === '"' || character === "'") && (!quote || quote === character)) {
      quote = quote ? "" : character;
    } else if (character === "," && !quote) {
      return index;
    }
  }
  return -1;
}

function makeChannel(id: string, apiId: string, tvgId: string, title: string, image: string, group: string): Channel {
  return { id, apiId, tvgId, title, image, groups: [group || "Other"] };
}

export function parseChannelsApi(data: unknown): Channel[] {
  const payload = parseResponseJson(data) as { channels?: unknown[] } | unknown[];
  const records = Array.isArray(payload)
    ? payload
    : payload && Array.isArray((payload as { channels?: unknown[] }).channels)
      ? (payload as { channels: unknown[] }).channels
      : [];
  const merged = new Map<string, Channel>();

  for (const item of records) {
    if (!item || typeof item !== "object") continue;
    const record = item as ApiChannel;
    const rawId = typeof record.id === "string" || typeof record.id === "number" ? String(record.id).trim() : "";
    const title = typeof record.name === "string" ? record.name.trim() : "";
    if (!rawId || !title) continue;

    const rawGroups = Array.isArray(record.groups)
      ? record.groups.filter((group): group is string => typeof group === "string" && !!group.trim())
      : [];
    const group = typeof record.category === "string" && record.category.trim()
      ? record.category.trim()
      : typeof record.group === "string" && record.group.trim() ? record.group.trim() : rawGroups[0] || "Other";
    const id = channelIdentity(rawId, title);
    const image = normalizeImage(record.logo);
    const existing = merged.get(id);
    if (existing) {
      const groups = rawGroups.concat([group]);
      for (const itemGroup of groups) {
        if (!existing.groups.includes(itemGroup.trim())) existing.groups.push(itemGroup.trim());
      }
      if (!existing.image && image) existing.image = image;
    } else {
      const channel = makeChannel(id, rawId, rawId, title, image, group);
      for (const itemGroup of rawGroups) {
        if (itemGroup.trim() && !channel.groups.includes(itemGroup.trim())) channel.groups.push(itemGroup.trim());
      }
      merged.set(id, channel);
    }
  }

  if (!merged.size) throw new Error("LiveTGTV: channels API returned no valid channels");
  return Array.from(merged.values());
}

export function parseChannelDetail(id: string, data: unknown): Source[] {
  const payload = parseResponseJson(data) as {
    name?: unknown;
    category?: unknown;
    logo?: unknown;
    sources?: unknown[];
    drm?: unknown;
    headers?: unknown;
  };
  if (!payload || !Array.isArray(payload.sources)) {
    throw new Error("LiveTGTV: invalid channel detail response");
  }

  const fallbackTitle = id.slice(id.indexOf(":") + 1) || id;
  const title = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : fallbackTitle;
  const group = typeof payload.category === "string" && payload.category.trim() ? payload.category.trim() : "Live TV";
  const apiId = getChannelApiId(id);
  const channel: Channel = {
    id,
    apiId,
    tvgId: apiId,
    title,
    image: normalizeImage(payload.logo),
    groups: [group],
  };

  const baseHeaders: Record<string, string> = {};
  if (payload.headers && typeof payload.headers === "object" && !Array.isArray(payload.headers)) {
    for (const [key, value] of Object.entries(payload.headers as Record<string, unknown>)) {
      if (typeof value === "string") setHeader(baseHeaders, key, value);
    }
  }

  const baseProperties: Record<string, string> = {};
  applyDrmProperties(payload.drm, baseProperties);
  const baseDrm = normalizeDrm(payload.drm);
  const sources: Source[] = [];

  for (const item of payload.sources) {
    let rawUrl = "";
    let sourceDrmValue: unknown = payload.drm;
    const headers = { ...baseHeaders };
    const properties = { ...baseProperties };

    if (typeof item === "string") {
      rawUrl = item.trim();
    } else if (item && typeof item === "object") {
      const entry = item as { url?: unknown; headers?: unknown; drm?: unknown };
      if (typeof entry.url === "string") rawUrl = entry.url.trim();
      if (entry.headers && typeof entry.headers === "object" && !Array.isArray(entry.headers)) {
        for (const [key, value] of Object.entries(entry.headers as Record<string, unknown>)) {
          if (typeof value === "string") setHeader(headers, key, value);
        }
      }
      if ("drm" in entry) {
        sourceDrmValue = entry.drm;
        delete properties["inputstream.adaptive.license_type"];
        delete properties["inputstream.adaptive.license_key"];
        applyDrmProperties(entry.drm, properties);
      }
    }

    if (!/^https?:\/\//i.test(rawUrl.split("|")[0].trim())) continue;
    const url = buildSourceUrl(rawUrl, headers);
    const drm = sourceDrmValue === payload.drm ? baseDrm : normalizeDrm(sourceDrmValue);
    if (sourceDrmValue != null && !drm) {
      properties["inputstream.adaptive.license_type"] = "invalid";
    }
    sources.push({ channel, group, url, headers, properties, ...(drm ? { drm } : {}) });
  }

  return sources;
}

export function parsePlaylist(text: string): Source[] {
  const normalized = String(text || "").replace(/^\uFEFF/, "");
  if (!normalized.trimStart().startsWith("#EXTM3U")) {
    throw new Error("LiveTGTV: invalid M3U playlist response");
  }

  const sources: Source[] = [];
  let current: {
    info: string;
    attributes: Record<string, string>;
    properties: Record<string, string>;
    headers: Record<string, string>;
  } | undefined;

  const finish = (rawUrl: string) => {
    if (!current) return;
    const title = current.attributes["tvg-name"] ||
      (findUnquotedComma(current.info) >= 0
        ? current.info.slice(findUnquotedComma(current.info) + 1).trim()
        : "");
    if (!title || !/^https?:\/\//i.test(rawUrl.split("|")[0].trim())) {
      current = undefined;
      return;
    }

    const tvgId = current.attributes["tvg-id"] || "";
    const liveId = extractLiveId(rawUrl);
    // The wrapped LiveTGTV ID is the stream API ID; tvg-id is EPG identity.
    const apiId = liveId || tvgId;
    const id = channelIdentity(apiId, title);
    const group = current.attributes["group-title"] || "Other";
    const channel = makeChannel(
      id,
      apiId,
      tvgId,
      title,
      normalizeImage(current.attributes["tvg-logo"]),
      group,
    );
    const url = buildSourceUrl(rawUrl, current.headers);
    sources.push({
      channel,
      group,
      url,
      headers: { ...current.headers },
      properties: { ...current.properties },
    });
    current = undefined;
  };

  for (const rawLine of normalized.split(/\r?\n/)) {
    // The upstream M3U escapes literal underscores as \\_. Normalize before
    // parsing Kodi property names, EXTHTTP JSON, logos and media URLs.
    const line = rawLine.trim().replace(/\\_/g, "_");
    if (!line) continue;

    if (/^#EXTINF:/i.test(line)) {
      current = {
        info: line,
        attributes: parseAttributes(line),
        properties: {},
        headers: {},
      };
    } else if (current && /^#KODIPROP:/i.test(line)) {
      const value = line.slice(line.indexOf(":") + 1);
      const equal = value.indexOf("=");
      if (equal > 0) current.properties[value.slice(0, equal).trim()] = value.slice(equal + 1).trim();
    } else if (current && /^#EXTHTTP:/i.test(line)) {
      parseHeaderPayload(line.slice(line.indexOf(":") + 1), current.headers);
    } else if (current && /^#EXTVLCOPT:/i.test(line)) {
      const value = line.slice(line.indexOf(":") + 1);
      const equal = value.indexOf("=");
      const key = equal < 0 ? value : value.slice(0, equal);
      const content = equal < 0 ? "" : value.slice(equal + 1);
      if (key === "http-extra-headers") {
        for (const headerLine of content.split(/\\r\\n|\\n|\r\n|\n/)) {
          const separator = headerLine.indexOf(":");
          if (separator > 0) setHeader(current.headers, headerLine.slice(0, separator), headerLine.slice(separator + 1));
        }
      } else if (["http-user-agent", "http-referrer", "http-cookie", "http-origin", "http-authorization"].includes(key)) {
        const headerName = key.slice(5);
        setHeader(current.headers, headerName, content);
      }
    } else if (current && /^https?:\/\//i.test(line)) {
      finish(line);
    }
  }

  if (!sources.length) throw new Error("LiveTGTV: M3U playlist contains no channel sources");
  return sources;
}

async function requestBuffer(
  url: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
  accept = "application/x-mpegURL, audio/x-mpegurl, text/plain, */*",
): Promise<unknown> {
  const response = await providerContext.axios.get(url, {
    responseType: "arraybuffer",
    headers: {
      ...providerContext.commonHeaders,
      Accept: accept,
      "Cache-Control": "no-cache, no-store",
      Pragma: "no-cache",
    },
    timeout: 12000,
    maxRedirects: 5,
    ...(signal ? { signal } : {}),
  });
  return response.data;
}

export async function loadSources(
  providerContext: ProviderContext,
  signal?: AbortSignal,
  url?: string,
): Promise<Source[]> {
  const endpoints = url ? [url] : playlistUrls;
  const errors: string[] = [];

  for (const endpoint of endpoints) {
    try {
      const body = decodeResponseText(await requestBuffer(endpoint, providerContext, signal));
      const parsed = parsePlaylist(body);
      if (!parsed.length) throw new Error("empty playlist");
      return parsed.map((source) => ({ ...source, playlistUrl: endpoint }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(endpoint + ": " + message);
      if (signal?.aborted) throw error;
    }
  }

  throw new Error("LiveTGTV: no usable M3U playlist was returned. " + errors.join(" | "));
}

function mergePlaylistChannels(sources: Source[]): Channel[] {
  const merged = new Map<string, Channel>();
  for (const source of sources) {
    const existing = merged.get(source.channel.id);
    if (existing) {
      if (!existing.groups.includes(source.group)) existing.groups.push(source.group);
      if (!existing.image && source.channel.image) existing.image = source.channel.image;
    } else {
      merged.set(source.channel.id, {
        ...source.channel,
        groups: [...source.channel.groups],
      });
    }
  }
  return Array.from(merged.values());
}

export function getChannelApiId(id: string): string {
  const firstColon = id.indexOf(":");
  if (firstColon < 0) return id.startsWith("name:") ? "" : id;
  const prefix = id.slice(0, firstColon);
  const rest = id.slice(firstColon + 1);
  if (prefix === "liveid" || prefix === "tvg") {
    return rest.includes(":") ? rest.slice(0, rest.indexOf(":")) : rest;
  }
  if (prefix === "name") return "";
  return prefix;
}

function channelTitleFromId(id: string): string {
  const parts = id.split(":");
  if (parts[0] === "name") return parts.slice(1).join(":");
  if ((parts[0] === "liveid" || parts[0] === "tvg") && parts.length > 2) {
    return parts.slice(2).join(":");
  }
  return parts.length > 1 ? parts.slice(1).join(":") : id;
}

function channelIdAliases(value: string): string[] {
  const id = String(value || "").trim().toLowerCase();
  const aliases = new Set([id]);
  if (id.startsWith("jo-")) aliases.add(id.slice(3));
  if (id.startsWith("jio-")) aliases.add(id.slice(4));
  return Array.from(aliases).filter(Boolean);
}

function sameChannelId(left: string, right: string): boolean {
  const rightAliases = new Set(channelIdAliases(right));
  return channelIdAliases(left).some((alias) => rightAliases.has(alias));
}

function matchChannelSources(sources: Source[], id: string): Source[] {
  const direct = sources.filter((source) => source.channel.id === id);
  if (direct.length) return direct;

  const apiId = getChannelApiId(id);
  const title = normalizeIdentityName(channelTitleFromId(id));
  const byId = apiId
    ? sources.filter((source) =>
      sameChannelId(source.channel.apiId, apiId) || sameChannelId(source.channel.tvgId, apiId)
    )
    : [];
  if (title) {
    const exactById = byId.filter((source) =>
      normalizeIdentityName(source.channel.title) === title
    );
    if (exactById.length) return exactById;
  }

  // Numeric IDs can be re-prefixed by the site (for example jo-460) while
  // the M3U keeps the bare tvg-id (460). Only use an ID-only match when it is
  // unambiguous, so HD and SD variants are never mixed.
  if (byId.length && new Set(byId.map((source) =>
    normalizeIdentityName(source.channel.title)
  )).size === 1) return byId;

  // The catalogue API and playlist can use different internal IDs. A title
  // match is the safe cross-source key, and includes the quality suffix.
  if (title) return sources.filter((source) =>
    normalizeIdentityName(source.channel.title) === title
  );
  return [];
}

export function channelMatchesId(channel: Channel, id: string): boolean {
  if (channel.id === id) return true;
  const title = normalizeIdentityName(channelTitleFromId(id));
  const rawId = getChannelApiId(id);
  if (rawId) {
    const idMatch = sameChannelId(channel.apiId, rawId) || sameChannelId(channel.tvgId, rawId);
    if (idMatch && (!title || normalizeIdentityName(channel.title) === title)) return true;
  }
  return !!title && normalizeIdentityName(channel.title) === title;
}

export async function findChannel(
  id: string,
  providerContext: ProviderContext,
): Promise<Channel | undefined> {
  const cached = (await channels(providerContext)).find((channel) => channelMatchesId(channel, id));
  if (cached) return cached;

  for (const endpoint of playlistUrls.slice(1)) {
    try {
      const sources = await loadSources(providerContext, undefined, endpoint);
      const match = matchChannelSources(sources, id)[0];
      if (match) return match.channel;
    } catch {
      // Keep checking the remaining playlist fallbacks.
    }
  }
  return undefined;
}

export async function loadChannelSources(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Source[]> {
  // Collect every matching stream variant from each valid M3U. This keeps the
  // alternative/backup links available when a primary stream URL is stale,
  // while preserving feed priority for Vega's playback selection.
  const attempts = await Promise.all(playlistUrls.map(async (endpoint) => {
    try {
      return { endpoint, sources: await loadSources(providerContext, signal, endpoint) };
    } catch (error) {
      return { endpoint, error };
    }
  }));

  const matched: Source[] = [];
  const errors: string[] = [];
  for (const attempt of attempts) {
    if ("sources" in attempt) {
      const entries = matchChannelSources(attempt.sources, id);
      matched.push(...entries);
      if (!entries.length) errors.push(attempt.endpoint + ": channel not present");
    } else {
      errors.push(attempt.endpoint + ": " +
        (attempt.error instanceof Error ? attempt.error.message : String(attempt.error)));
    }
  }

  if (signal?.aborted) throw new Error("LiveTGTV: playlist resolution was cancelled");
  if (matched.length) return matched;
  throw new Error("LiveTGTV: channel is unavailable in all configured playlists. " + errors.join(" | "));
}

export async function loadFallbackSources(
  channel: Channel,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Source[]> {
  const cached = fallbackCache.get(providerContext);
  if (cached && cached.expiresAt > Date.now()) {
    return matchFallbackSources(channel, cached.sources);
  }
  let request = fallbackRequests.get(providerContext);
  if (!request) {
    request = loadSources(providerContext, signal, FALLBACK_PLAYLIST_URL)
      .then((sources) => {
        fallbackCache.set(providerContext, { expiresAt: Date.now() + 60000, sources });
        return sources;
      })
      .finally(() => {
        fallbackRequests.delete(providerContext);
      });
    fallbackRequests.set(providerContext, request);
  }
  try {
    return matchFallbackSources(channel, await request);
  } catch {
    return [];
  }
}

function matchFallbackSources(channel: Channel, sources: Source[]): Source[] {
  const byId = channel.apiId
    ? sources.filter((source) => source.channel.apiId && source.channel.apiId === channel.apiId)
    : [];
  if (byId.length) return byId;
  const targetName = normalizeMatchName(channel.title);
  if (!targetName) return [];
  const matches = sources.filter((source) => normalizeMatchName(source.channel.title) === targetName);
  return matches;
}

export function sourceDrm(source: Source): StreamDrm | undefined {
  if (source.drm) return source.drm;
  const kind = source.properties["inputstream.adaptive.license_type"];
  const license = source.properties["inputstream.adaptive.license_key"];
  if (!kind && !license) return undefined;

  const normalizedKind = (kind || "").toLowerCase();
  if (normalizedKind !== "clearkey" && normalizedKind !== "org.w3.clearkey") {
    throw new Error("LiveTGTV: unsupported DRM configuration");
  }

  const clearKeys: Record<string, string> = {};
  for (const pair of (license || "").split(",")) {
    const match = pair.trim().match(/^([a-f\d]{32}):([a-f\d]{32})$/i);
    if (!match) throw new Error("LiveTGTV: invalid ClearKey configuration");
    clearKeys[match[1].toLowerCase()] = match[2].toLowerCase();
  }
  if (!Object.keys(clearKeys).length) throw new Error("LiveTGTV: invalid ClearKey configuration");
  return { type: "clearkey", clearKeys };
}

async function loadApiChannels(
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  return parseChannelsApi(await requestBuffer(
    channelsUrl,
    providerContext,
    signal,
    "application/json, text/plain, */*",
  ));
}

export async function channels(
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  // V4 caches the site catalogue independently from the M3U feeds. This is
  // important because the site's M3U endpoint can briefly return an empty
  // 502 playlist even while its channel directory is healthy.
  try {
    const cached = await providerContext.kvStore?.get<CacheValue>("channelMetadataV4");
    if (cached && Array.isArray(cached.channels) && Date.now() - cached.time < 120000) {
      return cached.channels;
    }
  } catch {
    // A cache failure must not prevent the live catalogue from loading.
  }

  const memoryCached = channelCache.get(providerContext);
  if (memoryCached && Date.now() - memoryCached.time < 120000) return memoryCached.channels;
  const pending = channelRequests.get(providerContext);
  if (pending) return pending;

  const request = (async () => {
    let result: Channel[];
    try {
      // The official directory supplies channel names, categories and the
      // original logo URLs. It is metadata only; getStream never uses it.
      result = await loadApiChannels(providerContext, signal);
    } catch (apiError) {
      try {
        // Keep the M3U as a catalogue fallback if the directory API is down.
        result = mergePlaylistChannels(await loadSources(providerContext, signal));
      } catch (playlistError) {
        const describe = (error: unknown) => error instanceof Error ? error.message : String(error);
        throw new Error(
          "LiveTGTV: catalogue API and M3U are unavailable. API: " +
          describe(apiError) + " | M3U: " + describe(playlistError)
        );
      }
    }

    if (!result.length) throw new Error("LiveTGTV: no channels found in the site directory");
    const value = { time: Date.now(), channels: result };
    channelCache.set(providerContext, value);
    try {
      await providerContext.kvStore?.set("channelMetadataV4", value);
    } catch {
      // Keep the in-memory result when persistent storage is unavailable.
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
