const assert = require("node:assert/strict");
const { catalog, genres } = require("../dist/livetgtv2/catalog.js");
const { getPosts, getSearchPosts, parseSiteMetadataPlaylist, PLAYLIST_SETTING_KEY, DEFAULT_PLAYLIST_URL } = require("../dist/livetgtv2/posts.js");
const { getMeta } = require("../dist/livetgtv2/meta.js");
const { getEpisodes } = require("../dist/livetgtv2/episodes.js");
const { getStream } = require("../dist/livetgtv2/stream.js");
const { getSettingsSchema } = require("../dist/livetgtv2/settings.js");

const entries = [
  ...Array.from({ length: 11 }, (_item, i) => ({
    id: "movie." + i, title: "Movie Channel " + (i + 1), group: "Movies",
    logo: "https://logos.example/movie-" + (i + 1) + ".png",
  })),
  ...Array.from({ length: 11 }, (_item, i) => ({
    id: "kids." + i, title: "Kids Channel " + (i + 1), group: "Kids",
    logo: "https://logos.example/kids-" + (i + 1) + ".png",
  })),
  { id: "sports.1", title: "Sports One", group: "Sports", logo: "https://logos.example/sports.png" },
];

const playlist = "#EXTM3U\n" + entries.map((entry) =>
  '#EXTINF:-1 tvg-id="' + entry.id + '" tvg-name="' + entry.title +
  '" tvg-logo="' + entry.logo + '" group-title="' + entry.group +
  '",' + entry.title + "\nhttps://streams.example/" + entry.id + ".m3u8",
).join("\n");

const playbackPlaylist = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="movie.0" tvg-name="Movie Channel 1" group-title="Movies",Movie Channel 1',
  '#EXTHTTP:{"User-Agent":"WindowsTest/1.0","Referer":"https://user.example/watch","Origin":"https://user.example"}',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=0123456789abcdef0123456789abcdef:abcdef0123456789abcdef0123456789",
  "https://user-streams.example/movie-1/index.mpd",
  '#EXTINF:-1 tvg-id="movie.0" tvg-name="Movie Channel 1" group-title="Movies",Movie Channel 1 Backup',
  "#EXTVLCOPT:http-user-agent=BackupPlayer/2.0",
  "#EXTVLCOPT:http-referrer=https://backup.example/",
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "https://backup-streams.example/movie-1/index.m3u8",
  '#EXTINF:-1 tvg-id="kids.0" tvg-name="Kids Channel 1" group-title="Kids",Kids Channel 1',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "https://user-streams.example/kids-1/index.m3u8",
].join("\n");

function makeContext() {
  const calls = [];
  const store = new Map([[PLAYLIST_SETTING_KEY, "https://my-playlist.example/list.m3u"]]);
  const context = {
    commonHeaders: { "User-Agent": "Vega Desktop Test" },
    kvStore: {
      get: async (key) => store.get(key),
      set: async (key, value) => store.set(key, value),
      delete: async (key) => store.delete(key),
      keys: async () => Array.from(store.keys()),
      clear: async () => store.clear(),
    },
    axios: {
      get: async (url, config = {}) => {
        calls.push({ url, config });
        assert.equal(config.responseType, "arraybuffer");
        const parsed = new URL(url);
        assert.equal(parsed.origin + parsed.pathname, "https://my-playlist.example/list.m3u");
        const refreshing = parsed.searchParams.has("_vega_refresh");
        if (refreshing) assert.equal(config.headers["Cache-Control"], "no-cache, no-store, max-age=0");
        return { data: new TextEncoder().encode(refreshing ? playbackPlaylist : playlist).buffer };
      },
    },
  };
  return { context, calls, store };
}

(async () => {
  const mock = makeContext();
  assert.deepEqual((await catalog({ providerContext: mock.context })).map((item) => item.title),
    ["Kids", "Movies", "Sports"], "home page must include every playlist group-title");
  assert.deepEqual(await genres(), []);

  const parsed = parseSiteMetadataPlaylist(playlist);
  assert.equal(parsed.length, 23);
  assert.equal(parsed.filter((item) => item.logo).length, 23);
  assert.equal(parsed.find((item) => item.tvgId === "movie.0").category, "Movies");

  const firstPage = await getPosts({ filter: "category:Movies", page: 1, providerContext: mock.context });
  const secondPage = await getPosts({ filter: "category:Movies", page: 2, providerContext: mock.context });
  assert.equal(firstPage.length, 10);
  assert.equal(secondPage.length, 1);
  assert.equal(firstPage[0].title, "Movie Channel 1");
  assert.equal(firstPage[0].image, "https://logos.example/movie-1.png");
  assert.ok(firstPage[0].link.startsWith("livetgtv2://channel/"));
  assert.equal(mock.calls.length, 1, "playlist index should be cached between pages");

  const meta = await getMeta({ link: firstPage[0].link, providerContext: mock.context });
  assert.deepEqual(meta.linkList.slice(1).map((item) => item.title), ["All Channels", "Kids", "Movies", "Sports"],
    "all playlist categories must also appear in the season list");
  const movieSeason = await getEpisodes({
    url: meta.linkList.find((item) => item.title === "Movies").episodesLink,
    providerContext: mock.context,
  });
  assert.equal(movieSeason.length, 11);
  assert.equal(movieSeason[0].title, "Movie Channel 1");

  const kids = await getPosts({ filter: "category:Kids", page: 1, providerContext: mock.context });
  assert.equal(kids.length, 10);
  const sports = await getPosts({ filter: "category:Sports", page: 1, providerContext: mock.context });
  assert.equal(sports.length, 1);
  const search = await getSearchPosts({ searchQuery: "Movie Channel 2", page: 1, providerContext: mock.context });
  assert.equal(search[0].title, "Movie Channel 2");

  const streams = await getStream({ link: firstPage[0].link, type: "series", providerContext: mock.context });
  assert.equal(streams.length, 2, "duplicate playlist entries should be alternate servers");
  assert.equal(streams[0].link, "https://user-streams.example/movie-1/index.mpd");
  assert.equal(streams[0].type, "mpd");
  assert.equal(streams[0].headers["User-Agent"], "WindowsTest/1.0");
  assert.equal(streams[0].headers.Referer, "https://user.example/watch");
  assert.equal(streams[0].headers.Origin, "https://user.example");
  assert.equal(streams[0].drm.type, "clearkey");
  assert.equal(streams[1].link, "https://backup-streams.example/movie-1/index.m3u8");
  assert.equal(streams[1].type, "m3u8", "actual HLS URL must override an incorrect DASH playlist hint");
  assert.equal(streams[1].headers["User-Agent"], "BackupPlayer/2.0");

  const kidsStreams = await getStream({ link: kids[0].link, type: "series", providerContext: mock.context });
  assert.equal(kidsStreams[0].type, "m3u8", "HLS must not be mislabeled as DASH");

  const settings = await getSettingsSchema({ providerContext: mock.context });
  assert.equal(settings[0].key, PLAYLIST_SETTING_KEY);
  assert.equal(settings[0].defaultValue, DEFAULT_PLAYLIST_URL);
  assert.equal(DEFAULT_PLAYLIST_URL, "https://livetvbytg.lovable.app/api/public/playlist.m3u");

  const originalNow = Date.now;
  let fakeNow = originalNow();
  const refreshMock = makeContext();
  try {
    Date.now = () => fakeNow;
    await getPosts({ filter: "category:Movies", page: 1, providerContext: refreshMock.context });
    fakeNow += 4 * 60 * 1000;
    await getPosts({ filter: "category:Movies", page: 2, providerContext: refreshMock.context });
  } finally {
    Date.now = originalNow;
  }
  assert.equal(refreshMock.calls.length, 2, "cached channel index must refresh after its TTL");

  console.log("LiveTGTV2 tests passed: playlist-driven categories, home page and season list, pagination, logos, search, fresh playback URLs, request headers, ClearKey DRM and actual HLS/DASH detection.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
