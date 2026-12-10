import { ProviderContext } from "../types";

export interface HubCatalog {
  id: string;
  type: string;
  name?: string;
  extra?: { name: string; options?: string[] }[];
}
export interface HubManifest {
  id?: string;
  name?: string;
  version?: string;
  resources?: string[];
  catalogs?: HubCatalog[];
}
export interface HubMeta {
  id: string;
  type?: string;
  name?: string;
  poster?: string;
  background?: string;
  posterShape?: string;
  logo?: string;
  description?: string;
  releaseInfo?: string;
  year?: number;
  imdbRating?: string;
  genres?: string[];
  cast?: string[];
  videos?: any[];
}
export interface HubStream {
  name?: string;
  title?: string;
  url?: string;
  externalUrl?: string;
  quality?: string;
  headers?: Record<string, string>;
  subtitles?: any[];
  behaviorHints?: any;
}
export const DEFAULT_MANIFEST_URL = "https://cncverse.dpdns.org/u/p_9su4vx2fuziy4e/manifest.json";
const CACHE_TTL = 60_000;
let manifestCache: { at: number; value: HubManifest; baseUrl: string; catalog: HubCatalog } | undefined;
const catalogCache = new Map<string, { at: number; value: HubMeta[] }>();

function unwrap(value: any): any {
  let data = value;
  if (typeof data === "string") { try { data = JSON.parse(data); } catch { return undefined; } }
  if (data?.data && !data.catalogs && !data.metas && !data.meta && !data.streams) {
    data = typeof data.data === "string" ? JSON.parse(data.data) : data.data;
  }
  return data;
}
function baseUrlFromManifest(url: string): string { return url.slice(0, url.lastIndexOf("/")); }

export async function getBridge(ctx: ProviderContext, signal?: AbortSignal) {
  const now = Date.now();
  if (manifestCache && now - manifestCache.at < CACHE_TTL) return manifestCache;
  const response = await ctx.axios.get(DEFAULT_MANIFEST_URL, {
    headers: { ...ctx.commonHeaders, Accept: "application/json" },
    responseType: "json", timeout: 25000, ...(signal ? { signal } : {}),
  });
  const manifest = unwrap(response?.data) as HubManifest;
  if (!manifest || !Array.isArray(manifest.catalogs)) throw new Error("HDHub4u: invalid CNCVerse manifest");
  const catalog = manifest.catalogs.find(item => item.type === "other" && /hdhub4u/i.test((item.id || "") + " " + (item.name || "")));
  if (!catalog?.id) throw new Error("HDHub4u: catalog not found in CNCVerse manifest");
  manifestCache = { at: now, value: manifest, baseUrl: baseUrlFromManifest(DEFAULT_MANIFEST_URL), catalog };
  return manifestCache;
}

export async function getGenres(ctx: ProviderContext, signal?: AbortSignal): Promise<string[]> {
  const { catalog } = await getBridge(ctx, signal);
  const entry = catalog.extra?.find(item => item.name.toLowerCase() === "genre");
  return Array.isArray(entry?.options) ? Array.from(new Set(entry.options.map(x => String(x).trim()).filter(Boolean))) : [];
}

export async function getCatalogMetas(ctx: ProviderContext, genre?: string, search?: string, page = 1, signal?: AbortSignal): Promise<HubMeta[]> {
  const { baseUrl, catalog } = await getBridge(ctx, signal);
  const parts: string[] = [];
  if (genre) parts.push("genre=" + encodeURIComponent(genre));
  if (search) parts.push("search=" + encodeURIComponent(search));
  const offset = (Math.max(1, page) - 1) * 40;
  if (offset) parts.push("skip=" + offset);
  const url = baseUrl + "/catalog/" + encodeURIComponent(catalog.type) + "/" + encodeURIComponent(catalog.id) +
    (parts.length ? "/" + parts.join("/") : "") + ".json";
  const cached = catalogCache.get(url);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;
  const response = await ctx.axios.get(url, {
    headers: { ...ctx.commonHeaders, Accept: "application/json" },
    responseType: "json", timeout: 30000, ...(signal ? { signal } : {}),
  });
  const body = unwrap(response?.data);
  const metas = Array.isArray(body?.metas) ? body.metas : [];
  const normalized = metas.filter((item: any) => item && typeof item.id === "string" && item.id.startsWith("cnc:") && String(item.name || "").trim()) as HubMeta[];
  catalogCache.set(url, { at: Date.now(), value: normalized });
  if (catalogCache.size > 30) catalogCache.delete(catalogCache.keys().next().value as string);
  return normalized;
}

export function isCncId(value: string): boolean { return typeof value === "string" && value.startsWith("cnc:"); }

export async function getMetaDetail(ctx: ProviderContext, id: string, signal?: AbortSignal): Promise<HubMeta> {
  if (!isCncId(id)) throw new Error("HDHub4u: invalid title identifier");
  const { baseUrl } = await getBridge(ctx, signal);
  const response = await ctx.axios.get(baseUrl + "/meta/other/" + encodeURIComponent(id) + ".json", {
    headers: { ...ctx.commonHeaders, Accept: "application/json" }, responseType: "json", timeout: 25000, ...(signal ? { signal } : {}),
  });
  const meta = unwrap(response?.data)?.meta;
  if (!meta || !String(meta.name || "").trim()) throw new Error("HDHub4u: metadata unavailable");
  return meta as HubMeta;
}

export async function getStreamList(ctx: ProviderContext, id: string, signal?: AbortSignal): Promise<HubStream[]> {
  if (!isCncId(id)) throw new Error("HDHub4u: invalid title identifier");
  const { baseUrl } = await getBridge(ctx, signal);
  const response = await ctx.axios.get(baseUrl + "/stream/other/" + encodeURIComponent(id) + ".json", {
    headers: { ...ctx.commonHeaders, Accept: "application/json" }, responseType: "json", timeout: 30000, ...(signal ? { signal } : {}),
  });
  const streams = unwrap(response?.data)?.streams;
  return Array.isArray(streams) ? streams : [];
}
