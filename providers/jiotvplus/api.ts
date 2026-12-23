import { ProviderContext } from "../types";

export interface BridgeCatalog {
  id: string;
  type: string;
  name?: string;
  extra?: { name: string; options?: string[] }[];
}
export interface BridgeManifest {
  id?: string;
  name?: string;
  version?: string;
  resources?: string[];
  catalogs?: BridgeCatalog[];
}
export interface BridgeMeta {
  id: string;
  type?: string;
  name?: string;
  poster?: string;
  background?: string;
  posterShape?: string;
  description?: string;
  behaviorHints?: any;
}
export interface BridgeStream {
  name?: string;
  title?: string;
  url?: string;
  externalUrl?: string;
  type?: string;
  quality?: string;
  headers?: Record<string, string>;
  subtitles?: any[];
  drm?: any;
  behaviorHints?: any;
}

export const DEFAULT_MANIFEST_URL =
  "https://cncverse.dpdns.org/u/p_dldomgt4el0003/manifest.json";
const PREVIOUS_DEFAULT_MANIFEST_URL =
  "https://cncverse.dpdns.org/u/p_nt9abn9ebjjgaf/manifest.json";
export const MANIFEST_SETTING_KEY = "jiotvplus_manifest_url";

const CACHE_TTL = 60 * 1000;
const FALLBACK_GENRES = [
  "News", "Sports", "Entertainment", "Movies", "Music", "Educational",
  "Devotional", "Comedy", "Infotainment", "Business", "Kids", "Lifestyle",
  "Shopping", "Business News",
];

let manifestCache:
  | { url: string; at: number; value: BridgeManifest; baseUrl: string }
  | undefined;
const catalogCache = new Map<string, { at: number; metas: BridgeMeta[] }>();

function parseJson(value: any): any {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return value;
}

function unwrap(value: any): any {
  let data = parseJson(value);
  if (data && data.data && !data.catalogs && !data.meta && !data.streams) {
    data = parseJson(data.data);
  }
  return data;
}

function normalizeManifestUrl(value: unknown): string {
  const raw = String(value || DEFAULT_MANIFEST_URL).trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Jio TV Plus: enter a valid CNCVerse manifest URL");
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "cncverse.dpdns.org" ||
    !/^\/u\/[A-Za-z0-9_-]+\/manifest\.json$/.test(url.pathname)
  ) {
    throw new Error(
      "Jio TV Plus: use the full HTTPS CNCVerse profile /manifest.json URL",
    );
  }
  url.search = "";
  url.hash = "";
  return url.href;
}

async function getManifestUrl(ctx: ProviderContext): Promise<string> {
  let configured: string | undefined;
  try {
    configured = await ctx.kvStore?.get<string>(MANIFEST_SETTING_KEY);
  } catch {
    configured = undefined;
  }
  // Migrate users who still have the previous built-in profile saved, while
  // preserving any manifest URL they explicitly configured themselves.
  const selected = !configured || configured.trim() === PREVIOUS_DEFAULT_MANIFEST_URL
    ? DEFAULT_MANIFEST_URL
    : configured;
  return normalizeManifestUrl(selected);
}

function baseFromManifestUrl(url: string): string {
  return url.slice(0, url.lastIndexOf("/"));
}

export async function getBridgeManifest(
  ctx: ProviderContext,
  signal?: AbortSignal,
): Promise<{ manifest: BridgeManifest; baseUrl: string; catalog: BridgeCatalog }> {
  const manifestUrl = await getManifestUrl(ctx);
  const now = Date.now();
  if (
    manifestCache &&
    manifestCache.url === manifestUrl &&
    now - manifestCache.at < CACHE_TTL
  ) {
    const value = manifestCache.value;
    const catalog = findJioCatalog(value);
    return { manifest: value, baseUrl: manifestCache.baseUrl, catalog };
  }

  const response = await ctx.axios.get(manifestUrl, {
    headers: {
      ...ctx.commonHeaders,
      Accept: "application/json",
      "Cache-Control": "no-cache",
    },
    responseType: "json",
    timeout: 25000,
    ...(signal ? { signal } : {}),
  });
  const manifest = unwrap(response?.data) as BridgeManifest;
  if (!manifest || !Array.isArray(manifest.catalogs)) {
    throw new Error("Jio TV Plus: CNCVerse returned an invalid manifest");
  }
  const catalog = findJioCatalog(manifest);
  const baseUrl = baseFromManifestUrl(manifestUrl);
  manifestCache = { url: manifestUrl, at: now, value: manifest, baseUrl };
  return { manifest, baseUrl, catalog };
}

function findJioCatalog(manifest: BridgeManifest): BridgeCatalog {
  const catalogs = Array.isArray(manifest.catalogs) ? manifest.catalogs : [];
  const match = catalogs.find((item) => {
    const value = (String(item.id || "") + " " + String(item.name || "")).toLowerCase();
    return item.type === "tv" && (value.includes("jiotv") || value.includes("jio tv"));
  });
  const selected = match || catalogs.find((item) => item.type === "tv");
  if (!selected?.id || !selected.type) {
    throw new Error("Jio TV Plus: no TV catalogue was found in the CNCVerse manifest");
  }
  return selected;
}

export async function getCatalogMetas(
  ctx: ProviderContext,
  genre?: string,
  signal?: AbortSignal,
): Promise<BridgeMeta[]> {
  const { baseUrl, catalog } = await getBridgeManifest(ctx, signal);
  const selectedGenre = String(genre || "").trim();
  const suffix = selectedGenre ? "/genre=" + encodeURIComponent(selectedGenre) : "";
  const url =
    baseUrl +
    "/catalog/" +
    encodeURIComponent(catalog.type) +
    "/" +
    encodeURIComponent(catalog.id) +
    suffix +
    ".json";
  const cacheKey = url;
  const now = Date.now();
  const cached = catalogCache.get(cacheKey);
  if (cached && now - cached.at < CACHE_TTL) return cached.metas;

  const response = await ctx.axios.get(url, {
    headers: {
      ...ctx.commonHeaders,
      Accept: "application/json",
      "Cache-Control": "no-cache",
    },
    responseType: "json",
    timeout: 30000,
    ...(signal ? { signal } : {}),
  });
  const body = unwrap(response?.data);
  const metas = Array.isArray(body?.metas) ? body.metas : [];
  if (!metas.length) {
    if (selectedGenre) return [];
    throw new Error("Jio TV Plus: CNCVerse returned an empty channel catalogue");
  }
  const normalized = metas.filter(
    (item: any) =>
      item &&
      typeof item.id === "string" &&
      item.id.startsWith("cnc:") &&
      String(item.name || "").trim(),
  ) as BridgeMeta[];
  catalogCache.set(cacheKey, { at: now, metas: normalized });
  if (catalogCache.size > 20) {
    const oldest = Array.from(catalogCache.keys()).slice(0, 5);
    oldest.forEach((key) => catalogCache.delete(key));
  }
  return normalized;
}

export function isCncId(value: string): boolean {
  return typeof value === "string" && value.startsWith("cnc:");
}

/**
 * CNCVerse encodes the CloudStream provider payload in the channel ID.
 * Current JioTV Plus IDs decode to "JioTvPlus::[{\"nation\":\"News\", ...}]".
 */
export function decodeCncId(value: string): any[] {
  if (!isCncId(value)) return [];
  const encoded = value.slice(4).replace(/-/g, "+").replace(/_/g, "/");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const character of encoded) {
    if (character === "=") break;
    const digit = alphabet.indexOf(character);
    if (digit < 0) continue;
    buffer = (buffer << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  let decoded = "";
  try {
    decoded = decodeURIComponent(bytes.map((byte) => "%" + byte.toString(16).padStart(2, "0")).join(""));
  } catch {
    decoded = bytes.map((byte) => String.fromCharCode(byte)).join("");
  }

  // Strip the CloudStream provider namespace before parsing its JSON payload.
  const arrayStart = decoded.indexOf("[");
  const objectStart = decoded.indexOf("{");
  const jsonStart = arrayStart >= 0 ? arrayStart : objectStart;
  if (jsonStart >= 0) decoded = decoded.slice(jsonStart);
  const payload = parseJson(decoded);
  if (Array.isArray(payload)) return payload;
  return payload && typeof payload === "object" ? [payload] : [];
}

export function getChannelCategory(meta: BridgeMeta): string {
  const name = String(meta.name || "").trim();
  if (/\b(?:plus[\s_-]*)?test[\s_-]*\d+\b/i.test(name)) return "Other";

  const payload = decodeCncId(meta.id)[0] || {};
  const raw = String(
    payload.nation ||
    payload.category ||
    payload.genre ||
    payload.categoryName ||
    payload.channelCategory ||
    "",
  ).trim();
  if (!raw) return "Other";
  // Preserve CNCVerse's published category names exactly (e.g. Business News
  // is a separate shelf from Business). Normalize only case differences.
  const canonical = FALLBACK_GENRES.find((genre) => genre.toLowerCase() === raw.toLowerCase());
  return canonical || raw.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function getCatalogGenres(
  ctx: ProviderContext,
  signal?: AbortSignal,
): Promise<string[]> {
  const metas = await getCatalogMetas(ctx, undefined, signal);
  const found = new Set(metas.map(getChannelCategory).filter((category) => category !== "Other"));
  const ordered = FALLBACK_GENRES.filter((genre) => found.has(genre));
  const extras = Array.from(found).filter((genre) => !ordered.includes(genre)).sort();
  if (metas.some((meta) => getChannelCategory(meta) === "Other")) ordered.push("Other");
  return [...ordered, ...extras];
}

export function getChannelCategoryFromId(value: string): string {
  return getChannelCategory({ id: value });
}

export async function getMetaDetail(
  ctx: ProviderContext,
  id: string,
  signal?: AbortSignal,
): Promise<BridgeMeta> {
  if (!isCncId(id)) throw new Error("Jio TV Plus: invalid channel identifier");
  const { baseUrl } = await getBridgeManifest(ctx, signal);
  const url = baseUrl + "/meta/tv/" + encodeURIComponent(id) + ".json";
  const response = await ctx.axios.get(url, {
    headers: { ...ctx.commonHeaders, Accept: "application/json" },
    responseType: "json",
    timeout: 25000,
    ...(signal ? { signal } : {}),
  });
  const body = unwrap(response?.data);
  const meta = body?.meta;
  if (!meta || !String(meta.name || "").trim()) {
    throw new Error("Jio TV Plus: CNCVerse did not return channel metadata");
  }
  return meta as BridgeMeta;
}

export async function getStreamList(
  ctx: ProviderContext,
  id: string,
  signal?: AbortSignal,
): Promise<BridgeStream[]> {
  if (!isCncId(id)) throw new Error("Jio TV Plus: invalid channel identifier");
  const { baseUrl } = await getBridgeManifest(ctx, signal);
  const url = baseUrl + "/stream/tv/" + encodeURIComponent(id) + ".json";
  const response = await ctx.axios.get(url, {
    headers: {
      ...ctx.commonHeaders,
      Accept: "application/json",
      "Cache-Control": "no-cache",
    },
    responseType: "json",
    timeout: 30000,
    ...(signal ? { signal } : {}),
  });
  const body = unwrap(response?.data);
  return Array.isArray(body?.streams) ? (body.streams as BridgeStream[]) : [];
}
