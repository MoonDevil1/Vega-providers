import { ProviderContext } from "../types";

export const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
export const CNCVERSE_BASE = "https://cncverse.dpdns.org/u/p_dldomgt4el0003";

export type CinemetaMeta = {
  id?: string;
  imdb_id?: string;
  type?: string;
  name?: string;
  poster?: string;
  background?: string;
  logo?: string;
  description?: string;
  year?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genre?: string[];
  genres?: string[];
  cast?: string[];
  director?: string[];
  videos?: Array<{
    id?: string;
    title?: string;
    name?: string;
    season?: number;
    episode?: number;
    number?: number;
    overview?: string;
    thumbnail?: string;
  }>;
};

export type CinemetaCatalogItem = CinemetaMeta & {
  imdb_id?: string;
};

export type CncStream = {
  name?: string;
  title?: string;
  url?: string;
  externalUrl?: string;
  behaviorHints?: {
    notWebReady?: boolean;
    filename?: string;
    proxyHeaders?: { request?: Record<string, string> };
  };
  subtitles?: any[];
  drm?: any;
  quality?: string;
};

function cleanId(id: string): string {
  return String(id || "").trim().replace(/%3A/gi, ":");
}

export async function requestJson(
  providerContext: ProviderContext,
  url: string,
  signal?: AbortSignal,
): Promise<any> {
  const response = await providerContext.axios.get(url, {
    headers: {
      ...providerContext.commonHeaders,
      Accept: "application/json",
      "User-Agent": "Vega-MultiMovie/1.0",
    },
    signal,
  });
  return response.data;
}

export async function getCatalogMetas(
  providerContext: ProviderContext,
  type: "movie" | "series",
  page = 1,
  searchQuery = "",
  signal?: AbortSignal,
): Promise<CinemetaCatalogItem[]> {
  const skip = (Math.max(1, page) - 1) * 30;
  const search = searchQuery.trim()
    ? "/search=" + encodeURIComponent(searchQuery.trim())
    : "";
  const url = `${CINEMETA_BASE}/catalog/${type}/top${search}/skip=${skip}.json`;
  const data = await requestJson(providerContext, url, signal);
  return Array.isArray(data?.metas) ? data.metas : [];
}

export async function getCinemetaMeta(
  providerContext: ProviderContext,
  type: "movie" | "series",
  id: string,
  signal?: AbortSignal,
): Promise<CinemetaMeta> {
  const safeId = cleanId(id);
  const data = await requestJson(
    providerContext,
    `${CINEMETA_BASE}/meta/${type}/${encodeURIComponent(safeId)}.json`,
    signal,
  );
  return data?.meta || {};
}

export async function getCncStreams(
  providerContext: ProviderContext,
  type: "movie" | "series",
  id: string,
  signal?: AbortSignal,
): Promise<CncStream[]> {
  const safeId = cleanId(id).replace(/%3A/gi, ":");
  const encodedId = encodeURIComponent(safeId).replace(/%3A/gi, ":");
  const data = await requestJson(
    providerContext,
    `${CNCVERSE_BASE}/stream/${type}/${encodedId}.json`,
    signal,
  );
  return Array.isArray(data?.streams) ? data.streams : [];
}

export function toAbsoluteImage(value: unknown): string {
  const url = String(value || "").trim();
  return /^https?:\/\//i.test(url) ? url : "";
}
