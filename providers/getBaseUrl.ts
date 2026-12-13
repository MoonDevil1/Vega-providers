const urlsEndpoint = "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/refs/heads/main/urls.json";
const fallbackUrl = "https://m1.multimovies.bar";
const cacheTtl = 10 * 60 * 1000;

type ProviderUrls = Record<string, { url: string }>;
type AxiosLike = { get: (url: string, config?: any) => Promise<{ data: any }> };
type CacheState = {
  __vegaProviderBaseUrlCache__?: {
    data?: ProviderUrls;
    expiresAt: number;
    request?: Promise<ProviderUrls>;
  };
};
declare const providerGlobal: CacheState | undefined;

function getCache() {
  const state =
    typeof providerGlobal !== "undefined" && providerGlobal
      ? providerGlobal
      : (globalThis as typeof globalThis & CacheState);
  state.__vegaProviderBaseUrlCache__ ??= { expiresAt: 0 };
  return state.__vegaProviderBaseUrlCache__;
}

function normaliseSiteUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.origin.replace(/\/$/, "");
  } catch {
    return "";
  }
}

async function fetchProviderUrls(): Promise<ProviderUrls> {
  const cache = getCache();
  if (cache.data && Date.now() < cache.expiresAt) return cache.data;
  if (cache.request) return cache.request;

  const request = fetch(urlsEndpoint)
    .then(async (response) => {
      if (!response.ok) throw new Error("URL config HTTP " + response.status);
      const data = (await response.json()) as ProviderUrls;
      cache.data = data;
      cache.expiresAt = Date.now() + cacheTtl;
      return data;
    })
    .catch((error) => {
      if (cache.data) return cache.data;
      console.warn("[MultiMovies] URL config fallback unavailable", error);
      return {} as ProviderUrls;
    })
    .finally(() => { cache.request = undefined; });
  cache.request = request;
  return request;
}

export const getBaseUrl = async (
  providerValue: string,
  _axios?: AxiosLike,
  _cheerio?: any,
): Promise<string> => {
  if (providerValue === "multi") return fallbackUrl;

  const urls = await fetchProviderUrls();
  if (providerValue === "multi2") {
    return normaliseSiteUrl(urls.multi?.url || "") || "https://m1.multimovies.courses";
  }
  return normaliseSiteUrl(urls[providerValue]?.url || "");
};
