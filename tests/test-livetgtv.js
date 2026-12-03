const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const {
  catalog,
  genres,
  channels,
  parsePlaylist,
  playlistUrl,
} = require("../dist/livetgtv/catalog");

const keyId = "a".repeat(32);
const key = "b".repeat(32);
const playlistFixture = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="476" tvg-name="Sony Max HD" tvg-logo="https://cdn.example.test/logos/Sony\_MAX.png" group-title="Movies", Sony Max HD',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=" + keyId + ":" + key,
  "#EXTVLCOPT:http-user-agent=Vega Test Player/1.0",
  '#EXTHTTP:{"cookie":"session=sony; token=playlist-cookie"}',
  "https://cdn.example.test/sony/index.mpd?token=primary",
  "https://backup.example.test/sony/index.mpd?token=backup",
  '#EXTINF:-1 tvg-id="165" tvg-name="Zee Cinema HD" tvg-logo="https://cdn.example.test/logos/zee.png" group-title="Movies", Zee Cinema HD',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=" + keyId + ":" + key,
  "#EXTVLCOPT:http-user-agent=Vega Test Player/1.0",
  '#EXTHTTP:{"cookie":"session=zee"}',
  "https://cdn.example.test/zee/index.mpd",
  '#EXTINF:-1 tvg-id="173" tvg-name="Aaj Tak" tvg-logo="https://cdn.example.test/logos/aajtak.png" group-title="News", Aaj Tak',
  "#EXTVLCOPT:http-user-agent=Vega Test Player/1.0",
  '#EXTHTTP:{"cookie":"session=aajtak"}',
  "https://cdn.example.test/aajtak/live.m3u8?token=live",
  ""
].join("\n");

function makeContext() {
  const calls = [];
  const store = new Map();
  return {
    calls,
    context: {
      commonHeaders: {},
      kvStore: {
        get: async (name) => store.get(name),
        set: async (name, value) => store.set(name, value),
      },
      axios: {
        get: async (url, config = {}) => {
          calls.push({ url, config });
          assert.equal(url, playlistUrl);
          assert.equal(config.timeout, 20000);
          assert.equal(config.responseType, "text");
          return { data: playlistFixture };
        },
      },
    },
  };
}

(async () => {
  const parsed = parsePlaylist(playlistFixture);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].tvgId, "476");
  assert.equal(parsed[0].title, "Sony Max HD");
  assert.equal(parsed[0].image, "https://cdn.example.test/logos/Sony_MAX.png");
  assert.equal(parsed[0].category, "Movies");
  assert.equal(parsed[0].sources.length, 2, "multiple URLs in one M3U entry must be retained");
  assert.equal(parsed[0].sources[0].type, "mpd");
  assert.equal(parsed[0].sources[0].headers["User-Agent"], "Vega Test Player/1.0");
  assert.equal(parsed[0].sources[0].headers.Cookie, "session=sony; token=playlist-cookie");
  assert.deepEqual(JSON.parse(JSON.stringify(parsed[0].sources[0].drm)), {
    type: "clearkey",
    clearKeys: { [keyId]: key },
  });
  assert.equal(parsed[2].sources[0].type, "m3u8");
  assert.equal(parsed[2].sources[0].drm, undefined);
  assert.throws(() => parsePlaylist("#EXTM3U\n# no channels"), /no valid channel entries/);

  const context = makeContext();
  const posts = await getPosts({
    filter: "all",
    page: 1,
    providerContext: context.context,
  });
  assert.equal(posts.length, 3);
  assert.equal(posts[0].title, "Sony Max HD");
  assert.equal(posts[0].image, "https://cdn.example.test/logos/Sony_MAX.png");
  assert.equal(posts[0].tag, "Movies");
  assert.equal(posts[0].cornerTag, "LIVE");
  assert.equal(context.calls.length, 1, "the channel catalogue should be cached briefly");

  const movies = await getPosts({
    filter: "group:Movies",
    providerContext: context.context,
  });
  assert.deepEqual(movies.map((item) => item.title), ["Sony Max HD", "Zee Cinema HD"]);
  assert.equal((await getPosts({
    filter: "language:News",
    providerContext: context.context,
  }))[0].title, "Aaj Tak");

  const searched = await getSearchPosts({
    searchQuery: "sony max",
    providerContext: context.context,
  });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].title, "Sony Max HD");

  const meta = await getMeta({
    link: posts[0].link,
    providerContext: context.context,
  });
  assert.equal(meta.title, "Sony Max HD");
  assert.equal(meta.image, posts[0].image);
  assert.equal(meta.poster, posts[0].image);
  assert.equal(meta.webUrl, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(meta.tags)), ["Live TV", "Movies"]);

  const callsBeforePlayback = context.calls.length;
  const sonyStreams = await getStream({
    link: posts[0].link,
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(context.calls.length, callsBeforePlayback + 1,
    "playback must make one fresh playlist request to obtain current signed URLs and cookies");
  assert.equal(sonyStreams.length, 2);
  assert.equal(sonyStreams[0].type, "mpd");
  assert.equal(sonyStreams[0].link, "https://cdn.example.test/sony/index.mpd?token=primary");
  assert.equal(sonyStreams[0].headers.Cookie, "session=sony; token=playlist-cookie");
  assert.equal(sonyStreams[0].headers["User-Agent"], "Vega Test Player/1.0");
  assert.deepEqual(JSON.parse(JSON.stringify(sonyStreams[0].drm)), {
    type: "clearkey",
    clearKeys: { [keyId]: key },
  });
  assert.equal(sonyStreams[1].server.includes("Server 2"), true);
  assert.equal(sonyStreams[1].link, "https://backup.example.test/sony/index.mpd?token=backup");

  const aajTak = await getStream({
    link: posts[2].link,
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(aajTak.length, 1);
  assert.equal(aajTak[0].type, "m3u8");
  assert.equal(aajTak[0].link, "https://cdn.example.test/aajtak/live.m3u8?token=live");
  assert.equal(aajTak[0].headers.Cookie, "session=aajtak");
  assert.equal(aajTak[0].drm, undefined);

  const downloadStreams = await getStream({
    link: posts[0].link,
    type: "movie",
    providerContext: context.context,
    isDownload: true,
  });
  assert.equal(downloadStreams.length, 0,
    "ClearKey-protected live streams are not exposed as downloads");

  assert.equal(Array.isArray(catalog), true);
  assert.equal(Array.isArray(genres), true);
  assert.equal(catalog[0].title, "All Channels");
  assert.equal(catalog.some((item) => item.title === "Movies"), true);
  assert.equal(genres.some((item) => item.title === "English"), true);
  assert.equal(context.calls.every((entry) => entry.url === playlistUrl), true,
    "catalogue, metadata and playback must only fetch the public M3U playlist");

  const onlyChannels = await channels(context.context);
  assert.equal(onlyChannels.length, 3);
  console.log("LiveTGTV M3U catalogue, logos, groups, HLS/DASH, per-channel headers, cookies, ClearKey and fresh playback tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
