import { EpisodeLink, ProviderContext, SkipInterval } from "../types";

const BASE = "https://hdplay4u.tv";
const HEADERS = {
  Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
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

function makeEpisodeUrl(origin: string, series: any, season: number, episode: number): string {
  const id = String(series?.imdb_id || series?.slug || series?.key || "").trim();
  if (series?.path_style === "tt") {
    const url = new URL("/" + encodeURIComponent(id), origin);
    url.searchParams.set("s", String(season));
    url.searchParams.set("ep", String(episode));
    return url.toString();
  }
  const root = String(series?.root || "/series").replace(/\/$/, "");
  const slug = String(series?.slug || id);
  return new URL(root + "/" + encodeURIComponent(slug) + "/s-" + pad(season) + "/ep-" + pad(episode), origin).toString();
}

function normaliseSkips(items: any[], durationSeconds: number): SkipInterval[] {
  const out: SkipInterval[] = [];
  const titles: Record<string, string> = {
    intro: "Skip intro",
    recap: "Skip recap",
    credits: "Skip outro",
    preview: "Skip preview",
  };
  for (const item of items || []) {
    const type = String(item?.type || "").toLowerCase();
    const title = titles[type];
    const from = Number(item?.start);
    let to = item?.end == null ? 0 : Number(item.end);
    if (!title || !Number.isFinite(from) || from < 0) continue;
    if ((!to || !Number.isFinite(to)) && (type === "credits" || type === "preview")) to = durationSeconds;
    if (!Number.isFinite(to) || to <= from || to > durationSeconds + 1) continue;
    out.push({ title, from, to: Math.min(durationSeconds, to) });
  }
  return out.sort((a, b) => a.from - b.from);
}

async function fetchSkips(
  episodeId: number,
  durationSeconds: number,
  pageUrl: string,
  providerContext: ProviderContext,
): Promise<SkipInterval[]> {
  if (!episodeId || !durationSeconds) return [];
  try {
    const endpoint = new URL("/api/skip.php", new URL(pageUrl).origin);
    endpoint.searchParams.set("e", String(episodeId));
    const response = await providerContext.axios.get(endpoint.toString(), {
      headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: pageUrl },
      timeout: 8000,
    });
    const data = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
    return normaliseSkips(Array.isArray(data?.items) ? data.items : [], durationSeconds);
  } catch {
    return [];
  }
}

export async function getEpisodes({
  url,
  providerContext,
}: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  const response = await providerContext.axios.get(url, {
    headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: BASE + "/" },
    timeout: 15000,
    maxRedirects: 5,
  });
  const html = String(response.data || "");
  const series = assignedObject(html, "__PA_SERIES__");
  if (!series || !series.seasons) return [];

  const current = new URL(url);
  const pathSeason = current.pathname.match(/\/s-(\d+)\/ep-(\d+)/i);
  const seasonNumber = Number(current.searchParams.get("s") || (pathSeason && pathSeason[1]) || series.season || 1);
  const season = series.seasons[String(seasonNumber)];
  if (!season) return [];
  const episodesObject = season.episodes || {};
  const values: any[] = Array.isArray(episodesObject) ? episodesObject.slice() : Object.keys(episodesObject).map((key) => episodesObject[key]);
  values.sort((a, b) => Number(a.number || 0) - Number(b.number || 0));

  const origin = current.origin;
  const result: EpisodeLink[] = [];
  for (const episode of values.slice(0, 100)) {
    const number = Number(episode.number);
    if (!Number.isFinite(number) || number < 1) continue;
    const duration = Number(episode.runtime || episode.runtime_minutes || 0) * 60;
    const episodeId = Number(episode.episode_id || episode.id || 0);
    const episodeUrl = makeEpisodeUrl(origin, series, seasonNumber, number);
    const skip = await fetchSkips(episodeId, duration, episodeUrl, providerContext);
    const name = String(episode.title || "Episode " + number).trim();
    result.push({
      title: "S" + pad(seasonNumber) + "E" + pad(number) + " · " + name,
      link: episodeUrl,
      description: String(episode.overview || ""),
      image: episode.still ? new URL(String(episode.still), origin).toString() : undefined,
      ...(skip.length ? { skip } : {}),
    });
  }
  return result;
}
