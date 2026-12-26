import { ProviderContext, StreamDrm } from "../types";
import {
  Channel,
  ChannelSummary,
  ANDROID_USER_AGENT,
  channelSummaries,
  decodeResponseText,
  findChannels as findPlaylistChannels,
  playlistUrl,
} from "./channels";

export interface LiveTgChannelRecord {
  id: string;
  name: string;
  category: string;
  categories: string[];
  language: string;
  logo: string;
  tvgId: string;
}

export interface LiveTgChannelQuery {
  category?: string;
  language?: string;
  search?: string;
}

export interface LiveTgChannelPage {
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  items: LiveTgChannelRecord[];
}

type ApiDrmResult = { drm?: StreamDrm; unsupported: boolean };
type ApiChannelDetail = {
  id?: unknown;
  name?: unknown;
  category?: unknown;
  language?: unknown;
  logo?: unknown;
  headers?: unknown;
  drm?: unknown;
  sources?: unknown[];
};

const CHANNEL_DETAIL_BASE = new URL("/api/public/channels/", playlistUrl).href;
let detailRequestSequence = 0;

function normalize(value: string): string {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function toRecord(channel: ChannelSummary): LiveTgChannelRecord {
  const categories = Array.from(new Set([...(channel.groups || []), channel.category].map((item) => String(item || "").trim()).filter(Boolean)));
  return {
    id: channel.id,
    name: channel.title,
    category: categories[0] || channel.category || "Other",
    categories,
    language: channel.language,
    logo: channel.image,
    tvgId: channel.tvgId,
  };
}

function uniqueRecords(items: ChannelSummary[]): LiveTgChannelRecord[] {
  const unique = new Map<string, LiveTgChannelRecord>();
  for (const item of items) {
    const next = toRecord(item);
    const previous = unique.get(next.id);
    if (!previous) {
      unique.set(next.id, next);
      continue;
    }
    previous.categories = Array.from(new Set([...previous.categories, ...next.categories]));
    if (!previous.logo && next.logo) previous.logo = next.logo;
    if (!previous.language && next.language) previous.language = next.language;
    if (!previous.tvgId && next.tvgId) previous.tvgId = next.tvgId;
  }
  return Array.from(unique.values());
}

function filterRecords(items: LiveTgChannelRecord[], query: LiveTgChannelQuery): LiveTgChannelRecord[] {
  const category = normalize(query.category || "");
  const language = normalize(query.language || "");
  const search = normalize(query.search || "");
  return items.filter((item) =>
    (!category || item.categories.some((value) => normalize(value) === category)) &&
    (!language || normalize(item.language) === language) &&
    (!search || normalize(item.name).includes(search) ||
      normalize(item.tvgId).includes(search) ||
      item.categories.some((value) => normalize(value).includes(search)) ||
      normalize(item.language).includes(search)));
}

function stringValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function channelApiId(id: string): string {
  let value = String(id || "").trim();
  try { value = decodeURIComponent(value); } catch { /* Keep the original ID. */ }
  // This endpoint is keyed by the numeric Jio channel ID. Locally generated
  // title IDs and unrelated playlist IDs must continue to use the M3U fallback.
  return /^\d{1,20}$/.test(value) ? value : "";
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  const rawName = name.trim();
  const aliases: Record<string, string> = {
    "user-agent": "User-Agent",
    referer: "Referer",
    referrer: "Referer",
    origin: "Origin",
    cookie: "Cookie",
    authorization: "Authorization",
  };
  const key = aliases[rawName.toLowerCase()] || rawName;
  const content = value.trim();
  if (!key || !content || /[\r\n]/.test(key) || /[\r\n]/.test(content)) return;
  const existing = Object.keys(headers).find((item) => item.toLowerCase() === key.toLowerCase());
  headers[existing || key] = content;
}

function mergeHeaders(target: Record<string, string>, value: unknown): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const source = value as Record<string, unknown>;
  const record = source.headers && typeof source.headers === "object" && !Array.isArray(source.headers)
    ? source.headers as Record<string, unknown>
    : source;
  for (const [name, raw] of Object.entries(record)) {
    if (typeof raw === "string" || typeof raw === "number") setHeader(target, name, String(raw));
  }
}

function clearKeyMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const keys: Record<string, string> = {};
  for (const [rawId, rawKey] of Object.entries(value as Record<string, unknown>)) {
    const id = rawId.replace(/-/g, "").toLowerCase();
    const key = stringValue(rawKey).replace(/-/g, "").toLowerCase();
    if (/^[a-f\d]{32}$/.test(id) && /^[a-f\d]{32}$/.test(key)) keys[id] = key;
  }
  return keys;
}

function parseApiDrm(value: unknown): ApiDrmResult {
  if (value == null) return { unsupported: false };
  if (typeof value !== "object" || Array.isArray(value)) return { unsupported: true };

  const raw = value as Record<string, unknown>;
  const type = stringValue(raw.type).toLowerCase();
  if (type === "clearkey" || type === "org.w3.clearkey") {
    let clearKeys = clearKeyMap(raw.clearKeys);
    if (!Object.keys(clearKeys).length && raw.keyId !== undefined && raw.key !== undefined) {
      clearKeys = clearKeyMap({ [stringValue(raw.keyId)]: raw.key });
    }
    return Object.keys(clearKeys).length
      ? { drm: { type: "clearkey", clearKeys }, unsupported: false }
      : { unsupported: true };
  }

  if (type === "widevine" || type === "playready" || type === "fairplay") {
    const licenseServer = stringValue(raw.licenseServer || raw.license_server);
    if (!/^https?:\/\//i.test(licenseServer)) return { unsupported: true };
    const licenseHeaders: Record<string, string> = {};
    mergeHeaders(licenseHeaders, raw.headers);
    return {
      drm: {
        type,
        licenseServer,
        ...(Object.keys(licenseHeaders).length ? { headers: licenseHeaders } : {}),
        ...(stringValue(raw.contentId) ? { contentId: stringValue(raw.contentId) } : {}),
        ...(stringValue(raw.certificateUrl) ? { certificateUrl: stringValue(raw.certificateUrl) } : {}),
        ...(raw.base64Certificate === true ? { base64Certificate: true } : {}),
        ...(raw.multiDrm === true ? { multiDrm: true } : {}),
      },
      unsupported: false,
    };
  }

  return { unsupported: true };
}

function signedToken(url: URL, headers: Record<string, string>): string {
  const queryToken = url.searchParams.get("__hdnea__");
  if (queryToken) return queryToken;
  const cookieKey = Object.keys(headers).find((key) => key.toLowerCase() === "cookie");
  const cookie = cookieKey ? headers[cookieKey] : "";
  return cookie.match(/(?:^|;\s*)__hdnea__=([^;]+)/i)?.[1] || "";
}

function signedTokenExpired(url: URL, headers: Record<string, string>): boolean {
  const token = signedToken(url, headers);
  const expiry = token.match(/(?:^|~)exp=(\d+)/)?.[1];
  return !!expiry && Number(expiry) <= Math.floor(Date.now() / 1000) + 60;
}

function addJioTokenCookie(url: URL, headers: Record<string, string>): void {
  if (!/(?:^|\.)cdn\.jio\.com$/i.test(url.hostname)) return;
  const token = url.searchParams.get("__hdnea__");
  if (!token) return;
  const cookieKey = Object.keys(headers).find((key) => key.toLowerCase() === "cookie");
  const cookie = cookieKey ? headers[cookieKey] : "";
  if (/(?:^|;\s*)__hdnea__=/i.test(cookie)) return;
  setHeader(headers, "Cookie", cookie ? cookie + "; __hdnea__=" + token : "__hdnea__=" + token);
}

function addPipeHeaders(raw: string, headers: Record<string, string>): string {
  const separator = raw.indexOf("|");
  if (separator < 0) return raw.trim();
  const address = raw.slice(0, separator).trim();
  const headerText = raw.slice(separator + 1).trim();
  try {
    const parsed = JSON.parse(headerText);
    mergeHeaders(headers, parsed);
  } catch {
    new URLSearchParams(headerText).forEach((value, key) => setHeader(headers, key, value));
  }
  return address;
}

function parseChannelDetail(
  id: string,
  data: unknown,
): Channel[] {
  let payload: ApiChannelDetail;
  try {
    if (data && typeof data === "object" && !ArrayBuffer.isView(data) && !(data instanceof ArrayBuffer)) {
      payload = data as ApiChannelDetail;
    } else {
      payload = JSON.parse(decodeResponseText(data)) as ApiChannelDetail;
    }
  } catch {
    return [];
  }
  if (!payload || !Array.isArray(payload.sources) || !payload.sources.length) return [];

  const title = stringValue(payload.name) || id;
  const category = stringValue(payload.category) || "Other";
  const language = stringValue(payload.language);
  const image = stringValue(payload.logo);
  const baseHeaders: Record<string, string> = {};
  mergeHeaders(baseHeaders, payload.headers);
  const results: Channel[] = [];

  for (const rawSource of payload.sources) {
    const source = rawSource && typeof rawSource === "object" && !Array.isArray(rawSource)
      ? rawSource as Record<string, unknown>
      : undefined;
    const headers = { ...baseHeaders };
    if (source) mergeHeaders(headers, source.headers);
    let rawUrl = typeof rawSource === "string" ? rawSource.trim() : stringValue(source?.url);
    if (!rawUrl) continue;
    rawUrl = addPipeHeaders(rawUrl, headers);

    let url: URL;
    try {
      url = new URL(rawUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    } catch {
      continue;
    }
    addJioTokenCookie(url, headers);
    if (signedTokenExpired(url, headers)) continue;

    const drmValue = source && Object.prototype.hasOwnProperty.call(source, "drm")
      ? source.drm
      : payload.drm;
    const drm = parseApiDrm(drmValue);
    if (drm.unsupported) return [];

    const path = url.pathname.toLowerCase();
    const manifestType = path.endsWith(".mpd") ? "mpd" : path.endsWith(".m3u8") ? "m3u8" : "";
    results.push({
      id,
      title,
      category: source ? stringValue(source.category) || category : category,
      language,
      image,
      tags: Array.from(new Set([category, language].filter(Boolean))),
      status: "LIVE",
      url: url.href,
      tvgId: id,
      headers,
      manifestType,
      ...(drm.drm ? { drm: drm.drm } : {}),
    });
  }
  return results;
}

/** Load the compact metadata index. Stream URLs and headers are never cached here. */
export async function getChannelIndex(
  providerContext: ProviderContext,
  query: LiveTgChannelQuery = {},
): Promise<LiveTgChannelRecord[]> {
  return filterRecords(uniqueRecords(await channelSummaries(providerContext)), query);
}

/** Return only the requested tile batch, matching Zenda's page-based catalogue contract. */
export async function getChannelPage(
  providerContext: ProviderContext,
  query: LiveTgChannelQuery & { page?: number; pageSize?: number } = {},
): Promise<LiveTgChannelPage> {
  const page = Math.max(1, Math.floor(query.page || 1));
  const pageSize = Math.max(1, Math.min(40, Math.floor(query.pageSize || 10)));
  const filtered = await getChannelIndex(providerContext, {
    category: query.category,
    language: query.language,
    search: query.search,
  });
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  return { page, pageSize, total: filtered.length, hasMore: start + items.length < filtered.length, items };
}

export async function getChannelRecord(
  providerContext: ProviderContext,
  id: string,
): Promise<LiveTgChannelRecord | undefined> {
  return (await getChannelIndex(providerContext)).find((item) => item.id === id);
}

/** Return categories without stream links, preserving groups from duplicate playlist entries. */
export async function getChannelCategories(providerContext: ProviderContext): Promise<string[]> {
  return Array.from(new Set((await getChannelIndex(providerContext)).flatMap((item) => item.categories))).sort();
}

export async function searchChannelIndex(
  providerContext: ProviderContext,
  search: string,
): Promise<LiveTgChannelRecord[]> {
  return getChannelIndex(providerContext, { search });
}

/**
 * Resolve through the site's per-channel API first, as the former official
 * LiveTGTV provider did. Reject expired signed URLs and fall back to a freshly
 * fetched M3U record so cached/partial API data cannot break playback.
 */
export async function resolveChannelRecords(
  id: string,
  providerContext: ProviderContext,
  signal?: AbortSignal,
): Promise<Channel[]> {
  const apiId = channelApiId(id);
  if (apiId) {
    try {
      const requestUrl = CHANNEL_DETAIL_BASE + encodeURIComponent(apiId) +
        "?_vega_refresh=" + Date.now() + "-" + (++detailRequestSequence);
      const response = await providerContext.axios.get(requestUrl, {
        headers: {
          ...providerContext.commonHeaders,
          "User-Agent": ANDROID_USER_AGENT,
          Accept: "application/json, text/plain, */*",
          "Cache-Control": "no-cache, no-store, max-age=0",
          Pragma: "no-cache",
        },
        responseType: "arraybuffer",
        timeout: 20000,
        maxRedirects: 5,
        ...(signal ? { signal } : {}),
      });
      const sources = parseChannelDetail(id, response.data);
      if (sources.length) return sources;
    } catch (error) {
      if (signal?.aborted) throw error;
      // The detail API is optional; the full playlist is the authoritative fallback.
    }
  }
  return findPlaylistChannels(id, providerContext, signal, true);
}
