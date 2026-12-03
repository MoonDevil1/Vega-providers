import { ProviderContext, SkipInterval, Stream, TextTracks } from "../types";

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

function mediaType(url: string): string {
  const path = new URL(url).pathname.toLowerCase();
  if (path.endsWith(".m3u8")) return "m3u8";
  if (path.endsWith(".mpd")) return "mpd";
  if (path.endsWith(".mp4") || path.endsWith(".m4v")) return "mp4";
  return "";
}

function absoluteMediaUrl(value: string, baseUrl: string): string {
  const raw = String(value || "").trim();
  // Sealed pa!~ values and browser-only blob URLs are not media manifests.
  if (!raw || /^pa!~/i.test(raw) || /^(blob:|data:|javascript:)/i.test(raw)) return "";
  try {
    const url = new URL(raw, baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return mediaType(url.toString()) ? url.toString() : "";
  } catch {
    return "";
  }
}

function parseTracks(html: string, pageUrl: string): TextTracks {
  const tracks: TextTracks = [];
  const seen = new Set<string>();
  const regex = /<track\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html))) {
    const attrs = match[1] || "";
    const src = attrs.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2] || "";
    const label = attrs.match(/\blabel\s*=\s*(["'])(.*?)\1/i)?.[2] || "";
    const language = attrs.match(/\bsrclang\s*=\s*(["'])(.*?)\1/i)?.[2] || "und";
    let uri = "";
    try {
      const candidate = new URL(src, pageUrl);
      if ((candidate.protocol === "http:" || candidate.protocol === "https:") &&
          /\.(vtt|srt|ttml|xml)$/i.test(candidate.pathname)) uri = candidate.toString();
    } catch {}
    if (!uri || seen.has(uri)) continue;
    const ext = uri.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
    const type = ext === "srt" ? "application/x-subrip" : ext === "ttml" || ext === "xml" ? "application/ttml+xml" : "text/vtt";
    tracks.push({ title: label || language, language, type, uri });
    seen.add(uri);
  }
  return tracks;
}

function normaliseSkips(items: any[], durationSeconds: number): SkipInterval[] {
  const result: SkipInterval[] = [];
  const titles: Record<string, string> = {
    intro: "Skip intro",
    recap: "Skip recap",
    credits: "Skip outro",
    preview: "Skip preview",
  };
  for (const item of items || []) {
    const kind = String(item?.type || "").toLowerCase();
    const from = Number(item?.start);
    let to = item?.end == null ? 0 : Number(item.end);
    if (!titles[kind] || !Number.isFinite(from) || from < 0) continue;
    if ((!to || !Number.isFinite(to)) && (kind === "credits" || kind === "preview")) to = durationSeconds;
    if (!Number.isFinite(to) || to <= from || to > durationSeconds + 1) continue;
    result.push({ title: titles[kind], from, to: Math.min(to, durationSeconds) });
  }
  return result.sort((a, b) => a.from - b.from);
}

async function loadSkips(
  episodeId: number,
  duration: number,
  pageUrl: string,
  providerContext: ProviderContext,
): Promise<SkipInterval[]> {
  if (!episodeId || !duration) return [];
  try {
    const endpoint = new URL("/api/skip.php", new URL(pageUrl).origin);
    endpoint.searchParams.set("e", String(episodeId));
    const response = await providerContext.axios.get(endpoint.toString(), {
      headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: pageUrl },
      timeout: 8000,
    });
    const data = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
    return normaliseSkips(data?.items || [], duration);
  } catch {
    return [];
  }
}

export async function getStream({
  link,
  type: _type,
  signal,
  providerContext,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Stream[]> {
  try {
    const response = await providerContext.axios.get(link, {
      headers: { ...HEADERS, ...(providerContext.commonHeaders || {}), Referer: BASE + "/" },
      signal,
      timeout: 15000,
      maxRedirects: 5,
    });
    const html = String(response.data || "");
    const play = assignedObject(html, "__PA_PLAY__");
    const item = play?.item || {};
    const sources = Array.isArray(play?.streams) ? play.streams : [];
    const candidates: Array<{ url: string; server: string; quality?: string }> = [];
    const add = (value: string, label: string, quality?: string) => {
      const url = absoluteMediaUrl(value, link);
      if (!url || candidates.some((candidate) => candidate.url === url)) return;
      candidates.push({ url, server: label, quality });
    };

    add(item.video_url, "HDPlay4U");
    for (const source of sources) {
      add(source?.m3u8_url, "HDPlay4U", source?.quality || "");
      add(source?.m3u8_path, "HDPlay4U", source?.quality || "");
      add(source?.url, "HDPlay4U", source?.quality || "");
    }

    const duration = Number(item.duration_sec || Number(item.runtime_minutes || 0) * 60);
    const inlineSkips = assignedObject(html, "__PA_SKIP__");
    let episodeId = Number(sources[0]?.skip_episode_id || item.skip_episode_id || 0);
    if (!episodeId && inlineSkips?.url) {
      try { episodeId = Number(new URL(String(inlineSkips.url), link).searchParams.get("e") || 0); } catch {}
    }
    if (!episodeId) episodeId = Number(sources[0]?.episode_id || item.episode_id || 0);
    let skips = normaliseSkips(inlineSkips?.items || [], duration);
    if (!skips.length) skips = await loadSkips(episodeId, duration, link, providerContext);

    if (!candidates.length) {
      console.warn("[HDPlay4U] The page exposes sealed pa!~ values, not a public direct media URL; native Vega playback cannot be started from this page.");
      return [];
    }

    const subtitles = parseTracks(html, link);
    return candidates.map((candidate) => ({
      server: candidate.server,
      link: candidate.url,
      type: mediaType(candidate.url),
      quality: candidate.quality || undefined,
      headers: { ...(providerContext.commonHeaders || {}), Referer: link },
      ...(subtitles.length ? { subtitles } : {}),
      ...(skips.length ? { skip: skips } : {}),
    }));
  } catch (error) {
    console.warn("[HDPlay4U] stream extraction failed:", error);
    return [];
  }
}
