const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { catalog, genres } = require("../dist/hdplay4u/catalog.js");
const { getPosts, getSearchPosts } = require("../dist/hdplay4u/posts.js");
const { getMeta } = require("../dist/hdplay4u/meta.js");
const { getEpisodes } = require("../dist/hdplay4u/episodes.js");
const { getStream } = require("../dist/hdplay4u/stream.js");

const base = "https://hdplay4u.tv";
const seriesUrl = base + "/series/tt12004706/s-05/ep-01";
const seasons = {
  "1": { name: "Season 1", year: "2020", episodes: { "1": { number: 1, title: "Pilot", runtime: 35, episode_id: 395, still: "https://image.tmdb.org/t/p/original/one.jpg" } } },
  "5": { name: "Season 5", year: "2026", episodes: {
    "1": { number: 1, title: "Ghaayal Sher", runtime: 37, episode_id: 2579, overview: "Episode overview", still: "https://image.tmdb.org/t/p/original/one.jpg" },
    "2": { number: 2, title: "Thetharai", runtime: 37, episode_id: 2580, still: "https://image.tmdb.org/t/p/original/two.jpg" }
  } }
};
function page(streamToken = "pa!~sealed-token", withSkips = true) {
  return "<html><head><meta property='og:image' content='https://image.tmdb.org/t/p/original/poster.jpg'></head><body>" +
    "<script>window.__PA_PLAY__ = " + JSON.stringify({ item: { id: 191, tmdb_id: 101352, imdb_id: "tt12004706", show_title: "Panchayat", title: "Panchayat S05 - EP01 Ghaayal Sher", overview: "Show overview", duration_sec: 2220, runtime_minutes: 37, is_series: true, season: 5, episode: 1, poster: "https://image.tmdb.org/t/p/original/poster.jpg", video_url: streamToken }, streams: [{ id: 2474, m3u8_url: streamToken, languages: [{ code: "hi", name: "Hindi" }], qualities: [{ slug: "720p", label: "720p" }] }] }) + ";</script>" +
    "<script>window.__PA_SERIES__ = " + JSON.stringify({ key: "tt12004706", slug: "tt12004706", imdb_id: "tt12004706", id: 191, tmdb_id: 101352, title: "Panchayat", root: "/series", path_style: "series", season: 5, episode: 1, seasons }) + ";</script>" +
    "<script>window.__PA_SKIP__ = " + JSON.stringify({ url: "/api/skip.php?e=2579", items: withSkips ? [{ type: "credits", start: 2142.34, end: null }] : [] }) + ";</script>" +
    "<video><track src='/captions/en.vtt' kind='subtitles' srclang='en' label='English'></video></body></html>";
}
const home = '<article class="poster-card" data-title="Panchayat"><a class="poster-link" href="/series/tt12004706"><img src="https://image.tmdb.org/t/p/w342/poster.jpg" alt="Panchayat"></a></article>';

(async () => {
  assert.deepEqual(catalog.map(x => x.filter), ["movies", "series"]);
  assert.deepEqual(genres.map(x => x.filter), ["movies", "series"]);
  const requested = [];
  const context = {
    cheerio,
    commonHeaders: { "User-Agent": "Vega test" },
    axios: { async get(url) {
      requested.push(url);
      if (url === base + "/?type=series&page=2" || url === base + "/?q=panchayat") return { data: home, status: 200 };
      if (url === seriesUrl) return { data: page(), status: 200 };
      if (url === base + "/api/skip.php?e=2579" || url === base + "/api/skip.php?e=2580") return { data: { items: [{ type: "credits", start: 2142.34, end: null }] }, status: 200 };
      throw new Error("Unexpected HDPlay4U request: " + url);
    } }
  };
  const posts = await getPosts({ filter: "series", page: 2, providerContext: context });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Panchayat");
  assert.equal(posts[0].link, base + "/series/tt12004706");
  assert.equal(posts[0].image, "https://image.tmdb.org/t/p/w342/poster.jpg");
  const search = await getSearchPosts({ searchQuery: "panchayat", page: 1, providerContext: context });
  assert.equal(search.length, 1);

  const meta = await getMeta({ link: seriesUrl, providerContext: context });
  assert.equal(meta.title, "Panchayat");
  assert.equal(meta.type, "series");
  assert.equal(meta.imdbId, "tt12004706");
  assert.equal(meta.tmdbId, "101352");
  assert.equal(meta.linkList.length, 2);
  assert.equal(meta.linkList[1].episodesLink, base + "/series/tt12004706/s-05/ep-01");

  const episodes = await getEpisodes({ url: seriesUrl, providerContext: context });
  assert.equal(episodes.length, 2);
  assert.equal(episodes[0].link, seriesUrl);
  assert.equal(episodes[0].title, "S05E01 · Ghaayal Sher");
  assert.equal(episodes[0].skip[0].title, "Skip outro");
  assert.equal(episodes[0].skip[0].to, 2220);
  assert.equal(episodes[1].skip[0].to, 2220);

  const sealedStreams = await getStream({ link: seriesUrl, type: "tv", providerContext: context });
  assert.deepEqual(sealedStreams, [], "site-sealed stream strings must never be passed to Vega as a media URL");

  const directContext = {
    ...context,
    axios: { async get(url) {
      if (url === seriesUrl) return { data: page("https://cdn.example.test/panchayat/master.m3u8", false), status: 200 };
      if (url === base + "/api/skip.php?e=2579") return { data: { items: [{ type: "intro", start: 70, end: 115 }] }, status: 200 };
      throw new Error("Unexpected direct media request: " + url);
    } }
  };
  const streams = await getStream({ link: seriesUrl, type: "tv", providerContext: directContext });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].link, "https://cdn.example.test/panchayat/master.m3u8");
  assert.equal(streams[0].skip[0].title, "Skip intro");
  assert.equal(streams[0].skip[0].to, 115);
  assert.equal(streams[0].subtitles[0].uri, base + "/captions/en.vtt");

  console.log("HDPlay4U provider tests passed.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
