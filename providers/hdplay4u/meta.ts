import { Info, Link, ProviderContext } from "../types";

const HEADERS = {
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,hi;q=0.7",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

function assignedObject(html: string, name: string): any {
  const startMatch = new RegExp("window\\." + name + "\\s*=\\s*").exec(html);
  if (!startMatch) return null;
  const start = html.indexOf("{", startMatch.index + startMatch[0].length);
  if (start < 0) return null;
  let depth = 0, quote = "", escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function seasonLink(origin: string, series: any, season: number): string {
  const imdb = String(series?.imdb_id || series?.slug || series?.key || "").trim();
  if (series?.path_style === "tt") {
    const url = new URL("/" + encodeURIComponent(imdb), origin);
    url.searchParams.set("s", String(season));
    url.searchParams.set("ep", "1");
    return url.toString();
  }
  const root = String(series?.root || "/series").replace(/\/$/, "");
  const slug = String(series?.slug || imdb);
  return new URL(root + "/" + encodeURIComponent(slug) + "/s-" + pad(season) + "/ep-01", origin).toString();
}

export async function getMeta({
  link,
  providerContext,
}: {
  link: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const empty: Info = { title: "", image: "", synopsis: "", imdbId: "", type: "movie", linkList: [] };
  try {
    const response = await providerContext.axios.get(link, {
      headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: "https://hdplay4u.tv/" },
      timeout: 15000,
      maxRedirects: 5,
    });
    const html = String(response.data || "");
    const $ = providerContext.cheerio.load(html);
    const play = assignedObject(html, "__PA_PLAY__");
    const series = assignedObject(html, "__PA_SERIES__");
    const item = play?.item || {};
    const origin = new URL(link).origin;
    const routeIsSeries = /\/series\//i.test(new URL(link).pathname);
    const isSeries = !!(item.is_series || series?.seasons || routeIsSeries);
    const title = String(series?.title || item.show_title || item.title || $('meta[property="og:title"]').attr("content") || $("h1").first().text() || "").trim();
    const image = String(item.poster_thumb || item.poster || item.thumbnail || $('meta[property="og:image"]').attr("content") || "");
    const synopsis = String(series?.overview || item.overview || $('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || "").trim();
    const imdbId = String(series?.imdb_id || item.imdb_id || (new URL(link).pathname.match(/(tt\d{5,})/i) || [])[1] || "");
    const tmdbId = String(series?.tmdb_id || item.tmdb_id || "");
    const linkList: Link[] = [];

    if (isSeries) {
      const seasons = series?.seasons || {};
      const keys = Object.keys(seasons).sort((a, b) => Number(a) - Number(b));
      for (const key of keys) {
        const seasonNumber = Number(key);
        if (!Number.isFinite(seasonNumber) || seasonNumber < 0) continue;
        const season = seasons[key] || {};
        const count = Object.keys(season.episodes || {}).length;
        const year = season.year ? " · " + season.year : "";
        linkList.push({
          title: String(season.name || "Season " + seasonNumber) + year + (count ? " · " + count + " episodes" : ""),
          episodesLink: seasonLink(origin, series, seasonNumber),
          directLinks: [],
        });
      }
      if (!linkList.length) linkList.push({ title: "Episodes", episodesLink: link, directLinks: [] });
    } else {
      linkList.push({ title: title || "Play", directLinks: [{ title: title || "Play", link, type: "movie" }] });
    }

    return {
      title: title || "HDPlay4U",
      image: image ? new URL(image, link).toString() : "",
      poster: image ? new URL(image, link).toString() : undefined,
      synopsis,
      imdbId,
      tmdbId: tmdbId || undefined,
      type: isSeries ? "series" : "movie",
      linkList,
      webUrl: link,
      tags: Array.isArray(item.tags) ? item.tags : [],
      rating: String(item.rating || ""),
    };
  } catch (error) {
    console.warn("[HDPlay4U] metadata fetch failed:", error);
    return empty;
  }
}
