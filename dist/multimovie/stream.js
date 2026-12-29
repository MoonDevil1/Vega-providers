"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStream = void 0;
const BASE = "https://cncverse.dpdns.org/u/p_dldomgt4el0003";
async function fetchStreams(ctx, type, id, signal) {
  const encoded = encodeURIComponent(String(id || "").trim()).replace(/%3A/gi, ":");
  const response = await ctx.axios.get(BASE + "/stream/" + type + "/" + encoded + ".json", {
    headers: { ...(ctx.commonHeaders || {}), Accept: "application/json", "User-Agent": "Vega-MultiMovie/1.0" },
    signal
  });
  return response.data && Array.isArray(response.data.streams) ? response.data.streams : [];
}
function mediaType(url) {
  const path = String(url || "").split("?")[0].toLowerCase();
  if (path.endsWith(".mpd")) return "mpd";
  if (path.endsWith(".mp4")) return "mp4";
  return "m3u8";
}
function qualityOf(item) {
  const match = (String(item.name || "") + " " + String(item.title || "")).match(/(?:2160|1440|1080|720|576|540|480|360)p?/i);
  return match ? match[0].replace(/p$/i, "") : "";
}
function subtitleTracks(item) {
  if (!Array.isArray(item.subtitles)) return undefined;
  const tracks = item.subtitles.map(sub => {
    const uri = String(sub.url || sub.uri || "").trim();
    if (!/^https?:\/\//i.test(uri)) return null;
    const format = String(sub.format || sub.type || uri).toLowerCase();
    const type = format.includes("ttml") || format.includes("dfxp")
      ? "application/ttml+xml"
      : format.includes("srt") || format.includes("subrip")
        ? "application/x-subrip" : "text/vtt";
    return {
      title: String(sub.title || sub.name || sub.lang || "Subtitles"),
      language: String(sub.lang || sub.language || "und"),
      type,
      uri
    };
  }).filter(Boolean);
  return tracks.length ? tracks : undefined;
}
function isMultiMovies(item) {
  return /multimovies(?:provider)?/i.test(String(item.name || "") + " " + String(item.title || ""));
}
const getStream = async function ({ link, type, signal, providerContext, isDownload }) {
  if (isDownload) return [];
  const mediaTypeName = /series|tv|episode/i.test(String(type || "")) || String(link).includes(":") ? "series" : "movie";
  const streams = await fetchStreams(providerContext, mediaTypeName, link, signal);
  const output = [];
  const seen = new Set();
  for (const item of streams) {
    if (!isMultiMovies(item)) continue;
    const url = String(item.url || "").trim();
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    const behavior = item.behaviorHints || {};
    const headers = behavior.proxyHeaders && behavior.proxyHeaders.request;
    const quality = qualityOf(item);
    const name = String(item.name || "MultiMoviesProvider").replace(/\s*•\s*CNCVerse Bridge/i, "").trim();
    const audioMatch = String(item.title || "").match(/Audio:\s*([^\n]+)/i);
    const audio = audioMatch ? audioMatch[1].trim() : "";
    const subtitles = subtitleTracks(item);
    output.push({
      server: name || "MultiMovies",
      link: url,
      type: mediaType(url),
      ...(quality ? { quality } : {}),
      ...(headers && Object.keys(headers).length ? { headers } : {}),
      ...(subtitles ? { subtitles } : {}),
      ...(behavior.notWebReady ? { tag: "Not Web Ready" } : {}),
      ...(audio ? { tags: ["Audio: " + audio] } : {})
    });
  }
  return output;
};
exports.getStream = getStream;
