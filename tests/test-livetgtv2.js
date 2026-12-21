const assert = require("node:assert/strict");
const { catalog, genres } = require("../dist/livetgtv2/catalog.js");
const { getPosts, getSearchPosts, parseSiteMetadataPlaylist, PLAYLIST_SETTING_KEY, DEFAULT_PLAYLIST_URL } = require("../dist/livetgtv2/posts.js");
const { getStream } = require("../dist/livetgtv2/stream.js");
const { getSettingsSchema } = require("../dist/livetgtv2/settings.js");

const siteEntries = [
  ...Array.from({ length: 11 }, (_item, i) => ({
    id: "movie." + i,
    title: "Movie Channel " + (i + 1),
    group: "Movies",
    logo: "https://logos.example/movie-" + (i + 1) + ".png",
  })),
  ...Array.from({ length: 11 }, (_item, i) => ({
    id: "kids." + i,
    title: "Kids Channel " + (i + 1),
    group: "Kids",
    logo: "https://logos.example/kids-" + (i + 1) + ".png",
  })),
  { id: "sports.1", title: "Sports One", group: "Sports", logo: "https://logos.example/sports.png" },
];

const sitePlaylist = "#EXTM3U\n" + siteEntries.map((entry) =>
  '#EXTINF:-1 tvg-id="' + entry.id + '" tvg-name="' + entry.title +
  '" tvg-logo="' + entry.logo + '" group-title="' + entry.group +
  '",'+ entry.title + "\nhttps://site-streams.example/not-for-playback/" + entry.id + ".m3u8",
).join("\n");

const userPlaylist = `#EXTM3U
#EXTINF:-1 tvg-id="movie.0" tvg-name="Movie Channel 1" group-title="My Movies",Movie Channel 1
#EXTHTTP:{"User-Agent":"WindowsTest/1.0","Referer":"https://user.example/watch","Origin":"https://user.example"}
#KODIPROP:inputstream.adaptive.manifest_type=mpd
#KODIPROP:inputstream.adaptive.license_type=clearkey
#KODIPROP:inputstream.adaptive.license_key=0123456789abcdef0123456789abcdef:abcdef0123456789abcdef0123456789
https://user-streams.example/movie-1/index.mpd
#EXTINF:-1 tvg-id="movie.0" tvg-name="Movie Channel 1" group-title="My Movies",Movie Channel 1 Backup
#EXTVLCOPT:http-user-agent=BackupPlayer/2.0
#EXTVLCOPT:http-referrer=https://backup.example/
https://backup-streams.example/movie-1/index.m3u8
#EXTINF:-1 tvg-id="kids.0" tvg-name="Kids Channel 1" group-title="My Kids",Kids Channel 1
https://user-streams.example/kids-1/index.m3u8
#EXTINF:-1 tvg-id="user.kids.second" tvg-name="Kids Channel 2" group-title="My Kids",Kids Channel 2
https://user-streams.example/kids-2/index.m3u8
`;

function makeContext() {
  const calls = [];
  const store = new Map([[PLAYLIST_SETTING_KEY, "https://my-playlist.example/list.m3u"]]);
  const context = {
    commonHeaders: { "User-Agent": "Vega Desktop Test" },
    kvStore: {
      get: async (key) => store.get(key),
      set: async (key, value) => store.set(key, value),
      delete: async (key) => store.delete(key),
    },
    axios: {
      get: async (url, config = {}) => {
        calls.push({ url, config });
        assert.equal(config.responseType, "arraybuffer", "Desktop playlist responses must be decoded from bytes");
        const parsed = new URL(url);
        const endpoint = parsed.origin + parsed.pathname;
        const body = endpoint === "https://livetvbytg.lovable.app/api/public/playlist.m3u"
          ? sitePlaylist
          : endpoint === "https://my-playlist.example/list.m3u"
            ? userPlaylist
            : null;
        if (endpoint === "https://my-playlist.example/list.m3u") {
          assert.ok(parsed.searchParams.has("_vega_refresh"), "playback must bypass playlist HTTP caches");
          assert.equal(config.headers["Cache-Control"], "no-cache, no-store, max-age=0");
        }
        if (body === null) throw new Error("Unexpected request URL: " + url);
        return { data: new TextEncoder().encode(body).buffer };
      },
    },
  };
  return { context, calls, store };
}

(async () => {
  assert.deepEqual(await catalog(), [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ]);
  assert.deepEqual(await genres(), []);

  const metadata = parseSiteMetadataPlaylist(sitePlaylist);
  assert.equal(metadata.length, 23);
  assert.equal(metadata.filter((item) => item.logo).length, 23);
  assert.equal(metadata.find((item) => item.tvgId === "movie.0").category, "Movies");
  assert.ok(!Object.prototype.hasOwnProperty.call(metadata[0], "url"));
  assert.ok(!Object.prototype.hasOwnProperty.call(metadata[0], "headers"));

  const mock = makeContext();
  const firstPage = await getPosts({
    filter: "category:Movies", page: 1, providerContext: mock.context,
  });
  const secondPage = await getPosts({
    filter: "category:Movies", page: 2, providerContext: mock.context,
  });
  assert.equal(firstPage.length, 10);
  assert.equal(secondPage.length, 1);
  assert.equal(firstPage[0].title, "Movie Channel 1");
  assert.equal(firstPage[0].image, "https://logos.example/movie-1.png",
    "cards must use logo metadata from LiveTVByTG directly");
  assert.ok(firstPage[0].link.startsWith("livetgtv2://channel/"));
  assert.equal(mock.calls.length, 1,
    "site metadata should be cached between the first and next card page");
  assert.equal(new URL(mock.calls[0].url).pathname, "/api/public/playlist.m3u");

  const refreshMock = makeContext();
  const originalNow = Date.now;
  let fakeNow = originalNow();
  try {
    Date.now = () => fakeNow;
    await getPosts({ filter: "category:Movies", page: 1, providerContext: refreshMock.context });
    fakeNow += 4 * 60 * 1000;
    await getPosts({ filter: "category:Movies", page: 2, providerContext: refreshMock.context });
  } finally {
    Date.now = originalNow;
  }
  assert.equal(refreshMock.calls.length, 2,
    "LiveTGTV 2 must reload changed channel metadata after the three-minute freshness window");

  const kids = await getPosts({ filter: "category:Kids", page: 1, providerContext: mock.context });
  assert.equal(kids.length, 10);
  const search = await getSearchPosts({ searchQuery: "Movie Channel 2", page: 1, providerContext: mock.context });
  assert.equal(search[0].title, "Movie Channel 2");

  const streams = await getStream({
    link: firstPage[0].link,
    type: "series",
    providerContext: mock.context,
  });
  assert.equal(streams.length, 2, "duplicate entries for the selected channel should remain alternative servers");
  assert.equal(streams[0].link, "https://user-streams.example/movie-1/index.mpd",
    "playback must use the user's configured playlist, never the site's metadata playlist");
  assert.equal(streams[0].type, "mpd");
  assert.equal(streams[0].headers["User-Agent"], "WindowsTest/1.0");
  assert.equal(streams[0].headers.Referer, "https://user.example/watch");
  assert.equal(streams[0].headers.Origin, "https://user.example");
  assert.equal(streams[0].drm.type, "clearkey");
  assert.equal(streams[1].link, "https://backup-streams.example/movie-1/index.m3u8");
  assert.equal(streams[1].headers["User-Agent"], "BackupPlayer/2.0");
  assert.equal(streams[1].headers.Referer, "https://backup.example/");

  assert.deepEqual(await getStream({
    link: kids[0].link,
    type: "series",
    providerContext: mock.context,
  }).then((items) => items.map((item) => item.link)), [
    "https://user-streams.example/kids-1/index.m3u8",
  ]);

  const nameFallback = await getStream({
    link: kids[1].link,
    type: "series",
    providerContext: mock.context,
  });
  assert.deepEqual(nameFallback.map((item) => item.link), [
    "https://user-streams.example/kids-2/index.m3u8",
  ], "normalized channel names should be a fallback when the user playlist tvg-id differs");

  assert.equal(mock.calls.filter((call) => { const url = new URL(call.url); return url.origin + url.pathname === "https://my-playlist.example/list.m3u"; }).length, 3,
    "the user's playback playlist is fetched only after channel selection");
  assert.ok(mock.calls.every((call) => !call.url.includes("site-streams.example")));

  const settings = await getSettingsSchema({ providerContext: mock.context });
  assert.equal(settings[0].key, PLAYLIST_SETTING_KEY);
  assert.equal(settings[0].type, "text");
  assert.equal(settings[0].defaultValue, DEFAULT_PLAYLIST_URL);

  console.log("LiveTGTV2 tests passed: site-only logos and categories, ten-card pagination, cached metadata, user-playlist-only playback, header propagation, HLS/DASH detection and ClearKey parsing.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
