"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEpisodes = void 0;
const BASE = "https://v3-cinemeta.strem.io";
const getEpisodes = async function ({ url, providerContext, signal }) {
  const parts = String(url || "").split("|");
  const id = parts[0];
  const season = Number(parts[1]);
  if (!id || !Number.isFinite(season)) return [];
  const response = await providerContext.axios.get(BASE + "/meta/series/" + encodeURIComponent(id) + ".json", {
    headers: { ...(providerContext.commonHeaders || {}), Accept: "application/json", "User-Agent": "Vega-MultiMovie/1.0" },
    signal
  });
  const meta = response.data && response.data.meta ? response.data.meta : {};
  const videos = Array.isArray(meta.videos) ? meta.videos : [];
  return videos.filter(video => Number(video.season) === season).map(video => {
    const episode = Number(video.episode || video.number);
    if (!Number.isFinite(episode) || episode < 1) return null;
    const name = String(video.title || video.name || ("Episode " + episode));
    return {
      title: "Episode " + episode + " - " + name,
      link: id + ":" + season + ":" + episode,
      description: String(video.overview || ""),
      image: String(video.thumbnail || "")
    };
  }).filter(Boolean);
};
exports.getEpisodes = getEpisodes;
