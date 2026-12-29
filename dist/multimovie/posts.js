"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPosts = exports.getSearchPosts = void 0;
const BASE = "https://v3-cinemeta.strem.io";
async function getMetas(ctx, type, page, query, signal) {
  const skip = (Math.max(1, page || 1) - 1) * 30;
  const search = query && String(query).trim() ? "/search=" + encodeURIComponent(String(query).trim()) : "";
  const url = BASE + "/catalog/" + type + "/top" + search + ".json?skip=" + skip;
  const response = await ctx.axios.get(url, {
    headers: { ...(ctx.commonHeaders || {}), Accept: "application/json", "User-Agent": "Vega-MultiMovie/1.0" },
    signal
  });
  return response.data && Array.isArray(response.data.metas) ? response.data.metas : [];
}
function toPost(item, type) {
  const id = String(item.imdb_id || item.id || "").trim();
  const title = String(item.name || "").trim();
  if (!id || !title) return null;
  const image = String(item.poster || item.background || "");
  return {
    title,
    link: type + "|" + id,
    image: /^https?:\/\//i.test(image) ? image : "",
    aspectRatio: 2 / 3,
    tag: String(item.releaseInfo || item.year || "")
  };
}
const getPosts = async function ({ filter, page = 1, providerContext, signal }) {
  const type = filter === "series" ? "series" : "movie";
  const metas = await getMetas(providerContext, type, page, "", signal);
  return metas.map(item => toPost(item, type)).filter(Boolean);
};
exports.getPosts = getPosts;
const getSearchPosts = async function ({ searchQuery, page = 1, providerContext, signal }) {
  const query = String(searchQuery || "").trim();
  if (!query) return [];
  const results = await Promise.all([
    getMetas(providerContext, "movie", page, query, signal).catch(() => []),
    getMetas(providerContext, "series", page, query, signal).catch(() => [])
  ]);
  return results[0].map(item => toPost(item, "movie"))
    .concat(results[1].map(item => toPost(item, "series"))).filter(Boolean);
};
exports.getSearchPosts = getSearchPosts;
