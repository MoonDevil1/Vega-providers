
import { Post, ProviderContext } from "../types";
import { getBaseUrl } from "../getBaseUrl";
import { throwProviderError } from "../providerErrors";

// ─── Request defaults ──────────────────────────────────────────────────
const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
};

const PAGE_SIZE = 10;
const POST_CACHE_TTL_MS = 5 * 60 * 1000;
const POST_CACHE_KEY = "multiCatalogPostsV1";
const MAX_SOURCE_PAGES_PER_CALL = 10;
const MAX_CONCURRENT_LISTINGS = 4;

type CachedCatalogPosts = {
  expiresAt: number;
  pages: Post[][];
  exhausted: boolean;
};

type ListingQueue = { active: number; waiting: Array<() => void> };
const listingQueues = new WeakMap<ProviderContext, ListingQueue>();

async function withListingSlot<T>(context: ProviderContext, task: () => Promise<T>): Promise<T> {
  let queue = listingQueues.get(context);
  if (!queue) {
    queue = { active: 0, waiting: [] };
    listingQueues.set(context, queue);
  }
  if (queue.active >= MAX_CONCURRENT_LISTINGS) {
    await new Promise<void>((resolve) => queue!.waiting.push(resolve));
  } else {
    queue.active += 1;
  }
  try {
    return await task();
  } finally {
    const next = queue.waiting.shift();
    if (next) next();
    else queue.active -= 1;
  }
}

function uniquePosts(pages: Post[][]): Post[] {
  const seen = new Set<string>();
  const result: Post[] = [];
  for (const post of pages.flat()) {
    const key = normaliseContentLink(post.link);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(post);
  }
  return result;
}

function isCachedCatalogPosts(value: unknown): value is CachedCatalogPosts {
  if (!value || typeof value !== "object") return false;
  const cached = value as CachedCatalogPosts;
  return Number.isFinite(cached.expiresAt) &&
    Array.isArray(cached.pages) &&
    cached.pages.every(Array.isArray) &&
    typeof cached.exhausted === "boolean";
}

async function getCatalogPage({
  route,
  page,
  providerContext,
  baseUrl,
  urlObject,
  signal,
  headers,
  axios,
  cheerio,
}: {
  route: string;
  page: number;
  providerContext: ProviderContext;
  baseUrl: string;
  urlObject: URL;
  signal?: AbortSignal;
  headers: Record<string, string>;
  axios: ProviderContext["axios"];
  cheerio: ProviderContext["cheerio"];
}): Promise<Post[]> {
  const requestedPage = Math.max(1, Math.floor(Number(page) || 1));
  const fetchPage = (sourcePage: number) => {
    const sourceUrl = new URL(urlObject.href);
    sourceUrl.searchParams.set("page", String(sourcePage));
    return withListingSlot(providerContext, () =>
      posts(baseUrl, sourceUrl.href, signal, headers, axios, cheerio, route, sourceUrl),
    );
  };

  const kvStore = providerContext.kvStore;
  if (!kvStore) return fetchPage(requestedPage);

  const key = `${POST_CACHE_KEY}:${encodeURIComponent(route)}`;
  let cached: CachedCatalogPosts = {
    expiresAt: Date.now() + POST_CACHE_TTL_MS,
    pages: [],
    exhausted: false,
  };
  try {
    const stored = await kvStore.get<unknown>(key);
    if (isCachedCatalogPosts(stored) && stored.expiresAt > Date.now()) cached = stored;
  } catch (error) {
    console.warn("[MultiMovies] Could not read cached catalog posts:", error);
  }

  const end = requestedPage * PAGE_SIZE;
  let requests = 0;
  while (uniquePosts(cached.pages).length < end &&
    !cached.exhausted &&
    requests < MAX_SOURCE_PAGES_PER_CALL) {
    const sourcePage = cached.pages.length + 1;
    const sourcePosts = await fetchPage(sourcePage);
    cached.pages.push(sourcePosts);
    if (!sourcePosts.length) {
      if (cached.pages.length > 1) cached.exhausted = true;
      else cached.expiresAt = Date.now();
    }
    requests += 1;
  }
  try {
    await kvStore.set(key, cached);
  } catch (error) {
    console.warn("[MultiMovies] Could not cache catalog posts:", error);
  }

  return uniquePosts(cached.pages).slice((requestedPage - 1) * PAGE_SIZE, end);
}

// ─── Helpers ────────────────────────────────────────────────────────────
function resolveUrl(href: string | undefined, baseUrl: string): string {
  const raw = String(href || "").trim().replace(/&amp;/gi, "&");
  if (!raw || /^(?:data|blob|javascript):/i.test(raw)) return "";
  try {
    const url = new URL(raw, baseUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function resolveImageUrl(href: string | undefined, baseUrl: string): string {
  const raw = String(href || "").trim().replace(/&amp;/gi, "&");
  if (!raw || /^(?:data|blob|javascript):/i.test(raw)) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return resolveUrl(raw, baseUrl);
}

function srcSetUrl(value: string): string {
  const candidates = String(value || "").split(",").map((part) => {
    const match = part.trim().match(/^(\S+)(?:\s+([\d.]+)(w|x))?$/i);
    return match ? { url: match[1], score: match[2] ? Number(match[2]) : 0 } : undefined;
  }).filter((item): item is { url: string; score: number } => !!item);
  candidates.sort((x, y) => y.score - x.score);
  return candidates[0]?.url || "";
}

function cssBackgroundUrl(style: string): string {
  const match = String(style || "").match(/background(?:-image)?\s*:[^;]*url\(\s*['"]?([^'")]+)['"]?\s*\)/i);
  return match?.[1]?.trim() || "";
}

function getPosterSrc(imgElement: any, cardElement?: any): string {
  const candidates: string[] = [];
  const add = (value: unknown) => {
    const clean = String(value || "").trim().replace(/&amp;/gi, "&");
    if (!clean || /^(?:data|blob|javascript):/i.test(clean)) return;
    try {
      const parsed = new URL(clean, "https://multimovies.invalid/");
      if (parsed.protocol === "http:" || parsed.protocol === "https:") candidates.push(clean);
    } catch {
      // Ignore malformed lazy-image placeholders; keep trying other attributes.
    }
  };

  if (imgElement?.length) {
    // Prefer the actual rendered image like Vega's reference provider. Use
    // lazy attributes only when src is absent or a known placeholder.
    const src = String(imgElement.attr("src") || "").trim();
    const isPlaceholder = /placeholder|transparent|blank\.gif|no[-_]?image|spacer\.gif/i.test(src);
    if (src && !isPlaceholder) add(src);

    for (const attr of ["data-src", "data-lazy-src", "data-original", "data-lazy", "data-image", "data-poster"]) {
      add(imgElement.attr(attr));
    }
    add(srcSetUrl(imgElement.attr("srcset") || ""));
    add(srcSetUrl(imgElement.attr("data-srcset") || ""));

    const picture = imgElement.parent();
    if (picture?.length) {
      picture.find("source").each((_index: number, node: any) => {
        add(srcSetUrl(node.attribs?.srcset || ""));
        add(srcSetUrl(node.attribs?.["data-srcset"] || ""));
        add(node.attribs?.src || "");
      });
    }
    if (isPlaceholder) add(src);
  }

  if (!candidates.length && cardElement?.length) {
    cardElement.find("[style*='background']").each((_index: number, node: any) => {
      add(cssBackgroundUrl(node.attribs?.style || ""));
    });
    if (!candidates.length) add(cssBackgroundUrl(cardElement.attr("style") || ""));
  }
  return candidates[0] || "";
}

function isContentLink(link: string): boolean {
  if (!link) return false;
  if (link.includes("#")) return false;
  if (link.includes("/genre/")) return false;
  if (link.includes("/category/")) return false;
  if (link.includes("/tag/")) return false;
  if (link.includes("/provider/")) return false;
  if (link.includes("/collection/")) return false;
  if (link.includes("/watchlist")) return false;
  if (link.includes("/contact")) return false;
  if (link.includes("/dmca")) return false;
  if (link.includes("/privacy")) return false;
  return true;
}

function normaliseTitle(t: string): string {
  return String(t || "").replace(/\s+/g, " ").replace("Download", "").trim();
}

function normaliseContentLink(link: string): string {
  try {
    const url = new URL(link);
    url.hash = "";
    // Ignore tracking parameters, but preserve meaningful parameters such as season/episode.
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^(utm_.+|fbclid|gclid|ref|source)$/i.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    url.searchParams.sort();
    return url.toString();
  } catch {
    return link.trim();
  }
}

// =====================================================================
//  getPosts (catalog / browse)
// =====================================================================
async function posts(
  baseUrl: string,
  url: string,
  signal: AbortSignal | undefined,
  headers: Record<string, string>,
  axios: ProviderContext["axios"],
  cheerio: ProviderContext["cheerio"],
  route: string,
  urlObject: URL,
): Promise<Post[]> {
  try {
    const res = await axios.get(url, {
      headers: { ...headers, Referer: baseUrl },
      signal,
      timeout: 15000,
      maxRedirects: 5,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status} | URL ${url}`);
    }
    const $ = cheerio.load(String(res.data || ""));
    const posts: Post[] = [];
    
    // The /episodes listing uses .episode-preview anchors instead of poster cards.
    // Parse it explicitly so Desktop does not stay on empty poster skeletons.
    if (route === "episodes") {
      $("a.episode-preview[href*='/season/'][href*='/episode/']").each((_i: number, node: any) => {
        const card = $(node);
        const rawHref = String(card.attr("href") || "").trim();
        if (!rawHref) return;
        const link = resolveUrl(rawHref, baseUrl);
        if (!link || posts.some((post) => normaliseContentLink(post.link) === normaliseContentLink(link))) return;
        const showTitle = normaliseTitle(card.find("h3").first().text());
        const episodeNumber = card.find("span").first().text().replace(/\s+/g, " ").trim();
        const episodeTitle = normaliseTitle(card.find("p").first().text());
        const title = [showTitle, episodeNumber, episodeTitle].filter(Boolean).join(" - ");
        const image = resolveImageUrl(getPosterSrc(card.find("img").first(), card), baseUrl);
        if (title) posts.push({ title, link, image });
      });
    }

    // ── Primary: poster-card grid ──
    $("article.poster-card").each((_: number, element: any) => {
      const card = $(element);
      const linkA = card.find("a.poster-art").first();
      const captionA = card.find(".poster-caption a").first();

      const rawHref = linkA.attr("href") || captionA.attr("href");
      if (!rawHref || !isContentLink(rawHref)) return;

      const link = resolveUrl(rawHref, baseUrl);
      if (!link || posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;

      const img = card.find("img").first();
      const title = normaliseTitle(
        captionA.text() || img.attr("alt") || "",
      );
      if (!title) return;

      const image = resolveImageUrl(getPosterSrc(img, card), baseUrl);
      posts.push({ title, link, image });
    });

    // ── Fallback 1: hero slides ──
    if (posts.length === 0) {
      console.log("[MultiMovies] No poster-card found, trying hero slides...");
      $("article.cinema-slide").each((_: number, element: any) => {
        const slide = $(element);
        const linkA = slide.find("a.button-light, a.button-glass").first();
        const rawHref = linkA.attr("href");
        if (!rawHref || !isContentLink(rawHref)) return;

        const link = resolveUrl(rawHref, baseUrl);
        if (!link || posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;

        const img = slide.find("img.cinema-backdrop").first();
        const title = normaliseTitle(
          slide.find("h1").first().text() || img.attr("alt") || "",
        );
        if (!title) return;

        const image = resolveImageUrl(getPosterSrc(img, slide), baseUrl);
        posts.push({ title, link, image });
      });
    }

    // ── Fallback 2: generic selector ──
    if (posts.length === 0) {
      console.log("[MultiMovies] Trying generic fallback selector...");
      $("article, .poster-card, .item").each((_: number, element: any) => {
        const card = $(element);
        const rawHref = card.find("a[href]").first().attr("href");
        if (!rawHref || !isContentLink(rawHref)) return;

        const link = resolveUrl(rawHref, baseUrl);
        if (!link || posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;

        const img = card.find("img").first();
        const title = normaliseTitle(
          card.find("h1, h2, h3, .poster-caption a").first().text() ||
            img.attr("alt") ||
            "",
        );
        if (!title) return;

        const image = resolveImageUrl(getPosterSrc(img, card), baseUrl);
        posts.push({ title, link, image });
      });
    }

    if (posts.length === 0) {
      $("a[href*='/movie/'], a[href*='/series/']").each((_i: number, node: any) => {
        const anchor = $(node);
        const rawHref = String(anchor.attr("href") || "");
        const link = resolveUrl(rawHref, baseUrl);
        if (!rawHref || !link || !/\/(movie|series)\//i.test(new URL(link).pathname)) return;
        if (posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;
        const card = anchor.closest("article, li, .item, .card, .poster, div");
        const img = anchor.find("img").first().length ? anchor.find("img").first() : card.find("img").first();
        const title = normaliseTitle(anchor.attr("title") || anchor.text() || img.attr("alt") || "");
        if (title) posts.push({ title, link, image: resolveImageUrl(getPosterSrc(img, card), baseUrl) });
      });
    }
    if (posts.length === 0) {
      const fallback = new URL(urlObject.href);
      try {
        const retry = await axios.get(fallback.href, {
          headers: { ...headers, Referer: baseUrl },
          signal,
          timeout: 12000,
          maxRedirects: 5,
        });
        if (retry.status < 200 || retry.status >= 300) {
          throw new Error(`HTTP ${retry.status}`);
        }
        const $fallback = cheerio.load(String(retry.data || ""));
        $fallback("a[href*='/movie/'], a[href*='/series/']").each((_i: number, node: any) => {
          const anchor = $fallback(node);
          const rawHref = String(anchor.attr("href") || "");
          const link = resolveUrl(rawHref, baseUrl);
          if (!rawHref || !link || !/\/(movie|series)\//i.test(new URL(link).pathname)) return;
          if (posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;
          const card = anchor.closest("article, li, .item, .card, .poster, div");
          const img = anchor.find("img").first().length ? anchor.find("img").first() : card.find("img").first();
          const title = normaliseTitle(anchor.attr("title") || anchor.text() || img.attr("alt") || "");
          if (title) posts.push({ title, link, image: resolveUrl(getPosterSrc(img, card), baseUrl) });
        });
      } catch (error: any) { console.warn("[MultiMovies] listing fallback failed:", error?.message || error); }
    }

    console.log(`[MultiMovies] Found ${posts.length} posts for ${route}`);
    return posts.slice(0, 100);
  } catch (error) {
    throwProviderError("MultiMovies", "posts", error);
  }
}

export async function getPosts({
  filter,
  page = 1,
  signal,
  providerValue,
  providerContext,
}: {
  filter?: string;
  page?: number;
  signal?: AbortSignal;
  providerValue?: string;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const { axios, cheerio } = providerContext;
  const headers = { ...DEFAULT_HEADERS, ...(providerContext.commonHeaders || {}) };

  
  const baseUrl = (await getBaseUrl("multi", axios, cheerio)).replace(/\/+$/, "");

  const route = (filter || "featured").replace(/^\/+/, "").replace(/\/+$/, "");
  const urlObject = new URL(`${baseUrl}/catalog`);

  // These routes match the current MultiMovies site instead of mapping
  // every catalog category to a generic genre query.
  if (route === "latest-movies") {
    urlObject.searchParams.set("type", "movie");
    urlObject.searchParams.set("sort", "latest");
  } else if (route === "latest-series") {
    urlObject.searchParams.set("type", "tv");
    urlObject.searchParams.set("sort", "latest");
  } else if (route === "most-watched") {
    urlObject.searchParams.set("sort", "views");
  } else if (route === "top-rated") {
    urlObject.searchParams.set("sort", "rating");
  } else if (route === "featured") {
    urlObject.searchParams.set("featured", "1");
  } else if (route === "movies") {
    urlObject.pathname = "/movies";
  } else if (route === "series") {
    urlObject.pathname = "/series";
  } else if (route === "top-imdb-movies") {
    urlObject.pathname = "/movies";
    urlObject.searchParams.set("sort", "imdb");
    urlObject.searchParams.set("top", "1");
  } else if (route === "top-imdb-series") {
    urlObject.pathname = "/series";
    urlObject.searchParams.set("sort", "imdb");
    urlObject.searchParams.set("top", "1");
  } else if (route.startsWith("genre/")) {
    urlObject.pathname = "/" + route;
  } else if (route === "trending") {
    urlObject.pathname = "/trending";
  } else {
    urlObject.pathname = "/" + route.replace(/^\/+/, "");
  }
  urlObject.searchParams.set("page", String(Math.max(1, page)));
  const url = urlObject.href;
  console.log(`[MultiMovies] Fetching: ${url}`);

  return getCatalogPage({
    route,
    page,
    providerContext,
    baseUrl,
    urlObject,
    signal,
    headers,
    axios,
    cheerio,
  });
}

// =====================================================================
//  getSearchPosts
// =====================================================================
export async function getSearchPosts({
  searchQuery,
  page = 1,
  signal,
  providerValue,
  providerContext,
}: {
  searchQuery: string;
  page?: number;
  signal?: AbortSignal;
  providerValue?: string;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const { axios, cheerio } = providerContext;
  const headers = { ...DEFAULT_HEADERS, ...(providerContext.commonHeaders || {}) };

  const baseUrl = (await getBaseUrl("multi", axios, cheerio)).replace(/\/+$/, "");

  // The live site paginates search through /catalog with q + sort + page.
  // Use the canonical endpoint on every page to avoid later pages falling
  // back to the first page.
  const searchUrl = new URL(`${baseUrl}/catalog`);
  searchUrl.searchParams.set("q", searchQuery.trim());
  searchUrl.searchParams.set("sort", "latest");
  searchUrl.searchParams.set("page", String(Math.max(1, page)));
  const url = searchUrl.href;

  console.log(`[MultiMovies] Searching: ${url}`);

  try {
    const res = await axios.get(url, {
      headers: { ...headers, Referer: baseUrl },
      signal,
      timeout: 15000,
      maxRedirects: 5,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status} | URL ${url}`);
    }
    const $ = cheerio.load(String(res.data || ""));
    const posts: Post[] = [];

    // ── Primary: poster-card ──
    $("article.poster-card").each((_: number, element: any) => {
      const card = $(element);
      const linkA = card.find("a.poster-art").first();
      const captionA = card.find(".poster-caption a").first();

      const rawHref = linkA.attr("href") || captionA.attr("href");
      if (!rawHref || !isContentLink(rawHref)) return;

      const link = resolveUrl(rawHref, baseUrl);
      if (!link || posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;

      const img = card.find("img").first();
      const title = normaliseTitle(
        captionA.text() || img.attr("alt") || "",
      );
      if (!title) return;

      const image = resolveImageUrl(getPosterSrc(img, card), baseUrl);
      posts.push({ title, link, image });
    });

    // ── Fallback ──
    if (posts.length === 0) {
      console.log("[MultiMovies] No poster-card in search, trying fallback...");
      $("article, .result-item, .item").each((_: number, element: any) => {
        const card = $(element);
        const rawHref = card.find("a[href]").first().attr("href");
        if (!rawHref || !isContentLink(rawHref)) return;

        const link = resolveUrl(rawHref, baseUrl);
        if (!link || posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;

        const img = card.find("img").first();
        const title = normaliseTitle(
          card.find("h1, h2, h3, .poster-caption a, .title a").first().text() ||
            img.attr("alt") ||
            "",
        );
        if (!title) return;

        const image = resolveUrl(getPosterSrc(img, card), baseUrl);
        posts.push({ title, link, image });
      });
    }

    if (posts.length === 0) {
      const fallback = new URL(baseUrl + "/search");
      fallback.searchParams.set("q", String(searchQuery || "").trim());
      fallback.searchParams.set("page", String(Math.max(1, page)));
      try {
        const retry = await axios.get(fallback.href, {
          headers: { ...headers, Referer: baseUrl },
          signal,
          timeout: 12000,
          maxRedirects: 5,
        });
        if (retry.status < 200 || retry.status >= 300) {
          throw new Error(`HTTP ${retry.status}`);
        }
        const $fallback = cheerio.load(String(retry.data || ""));
        $fallback("article, .result-item, .item, a[href*='/movie/'], a[href*='/series/']").each((_i: number, node: any) => {
          const card = $fallback(node);
          const anchor = card.is("a") ? card : card.find("a[href*='/movie/'], a[href*='/series/']").first();
          const rawHref = String(anchor.attr("href") || "");
          const link = resolveUrl(rawHref, baseUrl);
          if (!rawHref || !link || !/\/(movie|series)\//i.test(new URL(link).pathname)) return;
          if (posts.some((p) => normaliseContentLink(p.link) === normaliseContentLink(link))) return;
          const img = anchor.find("img").first().length ? anchor.find("img").first() : card.find("img").first();
          const title = normaliseTitle(anchor.attr("title") || card.find("h1, h2, h3, .title").first().text() || anchor.text() || img.attr("alt") || "");
          if (title) posts.push({ title, link, image: resolveImageUrl(getPosterSrc(img, card), baseUrl) });
        });
      } catch (error: any) { console.warn("[MultiMovies] /search fallback failed:", error?.message || error); }
    }

    console.log(
      `[MultiMovies] Search found ${posts.length} results for "${searchQuery}"`,
    );
    return posts.slice(0, 100);
  } catch (error) {
    throwProviderError("MultiMovies", "search posts", error);
  }
}