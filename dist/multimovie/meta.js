"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMeta = void 0;
const BASE = "https://v3-cinemeta.strem.io";
async function fetchMeta(ctx, type, id, signal) {
  const response = await ctx.axios.get(BASE + "/meta/" + type + "/" + encodeURIComponent(id) + ".json", {
    headers: { ...(ctx.commonHeaders || {}), Accept: "application/json", "User-Agent": "Vega-MultiMovie/1.0" },
    signal
  });
  return response.data && response.data.meta ? response.data.meta : {};
}
function absolute(value) {
  const url = String(value || "").trim();
  return /^https?:\/\//i.test(url) ? url : "";
}
const getMeta = async function ({ link, providerContext, signal }) {
  const parts = String(link || "").split("|");
  const type = parts[0] === "series" ? "series" : "movie";
  const id = parts.length > 1 ? parts.slice(1).join("|") : String(link || "");
  const meta = await fetchMeta(providerContext, type, id, signal);
  const imdbId = String(meta.imdb_id || meta.id || id);
  const mediaType = meta.type === "series" ? "series" : type;
  const title = String(meta.name || imdbId);
  const poster = absolute(meta.poster || meta.background);
  const videos = Array.isArray(meta.videos) ? meta.videos : [];
  const seasons = Array.from(new Set(videos.map(video => Number(video.season)).filter(season => Number.isFinite(season) && season > 0))).sort((a, b) => a - b);
  const linkList = mediaType === "series"
    ? seasons.map(season => ({ title: "Season " + season, episodesLink: imdbId + "|" + season }))
    : [{ title: "Movie", directLinks: [{ title, link: imdbId, type: "movie" }] }];
  return {
    title,
    image: poster,
    poster,
    logo: absolute(meta.logo),
    synopsis: String(meta.description || ""),
    imdbId,
    type: mediaType,
    rating: String(meta.imdbRating || ""),
    tags: Array.isArray(meta.genres) ? meta.genres : Array.isArray(meta.genre) ? meta.genre : [],
    cast: Array.isArray(meta.cast) ? meta.cast : [],
    linkList
  };
};
exports.getMeta = getMeta;
