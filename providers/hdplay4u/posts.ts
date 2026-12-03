import { Post, ProviderContext } from "../types";

const BASE = "https://hdplay4u.tv";
const HEADERS = {
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,hi;q=0.7",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

function absoluteUrl(value: string, base: string): string {
  const raw = String(value || "").trim();
  if (!raw || /^(data:|blob:|javascript:)/i.test(raw)) return "";
  try { return new URL(raw, base).toString(); } catch { return ""; }
}

function bestSrcSet(value: string): string {
  const candidates = String(value || "").split(",").map((part) => {
    const match = part.trim().match(/^(\S+)(?:\s+(\d+)(?:w|x))?$/i);
    return match ? { url: match[1], size: Number(match[2] || 0) } : null;
  }).filter((item): item is { url: string; size: number } => !!item);
  candidates.sort((a, b) => b.size - a.size);
  return candidates[0]?.url || "";
}

function parseCards(html: string, pageUrl: string, cheerio: any): Post[] {
  const $ = cheerio.load(html);
  const posts: Post[] = [];
  const seen = new Set<string>();
  $("article.poster-card").each((_index: number, node: any) => {
    const card = $(node);
    const anchor = card.find("a.poster-link").first();
    const href = absoluteUrl(String(anchor.attr("href") || ""), pageUrl);
    if (!href || !/\/(?:movie|series)\//i.test(new URL(href).pathname) || seen.has(href)) return;
    const img = card.find("img").first();
    const title = String(card.attr("data-title") || img.attr("alt") || anchor.attr("aria-label") || "").replace(/\s+/g, " ").trim();
    if (!title) return;
    const image = absoluteUrl(
      String(img.attr("data-src") || img.attr("data-lazy-src") || bestSrcSet(String(img.attr("data-srcset") || img.attr("srcset") || "")) || img.attr("src") || ""),
      pageUrl,
    );
    seen.add(href);
    posts.push({ title, link: href, image, tag: new URL(href).pathname.indexOf("/series/") === 0 ? "Series" : "Movie" });
  });
  return posts;
}

function listingUrl(filter: string, page: number, query?: string): string {
  const url = new URL(BASE + "/");
  if (query) url.searchParams.set("q", query.trim());
  else if (filter === "movies" || filter === "movie") url.searchParams.set("type", "movie");
  else if (filter === "series" || filter === "tv") url.searchParams.set("type", "series");
  if (page > 1) url.searchParams.set("page", String(Math.max(1, page)));
  return url.toString();
}

export async function getPosts({
  filter = "movies",
  page = 1,
  signal,
  providerContext,
}: {
  filter?: string;
  page?: number;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const url = listingUrl(filter, page);
  const response = await providerContext.axios.get(url, {
    headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: BASE + "/" },
    signal,
    timeout: 15000,
    maxRedirects: 5,
  });
  return parseCards(String(response.data || ""), url, providerContext.cheerio).slice(0, 100);
}

export async function getSearchPosts({
  searchQuery,
  page = 1,
  signal,
  providerContext,
}: {
  searchQuery: string;
  page?: number;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const query = String(searchQuery || "").trim();
  if (!query) return [];
  const url = listingUrl("", page, query);
  const response = await providerContext.axios.get(url, {
    headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: BASE + "/" },
    signal,
    timeout: 15000,
    maxRedirects: 5,
  });
  return parseCards(String(response.data || ""), url, providerContext.cheerio).slice(0, 100);
}
