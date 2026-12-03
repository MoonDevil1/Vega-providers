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
  '#EXTINF:-1 tvg-id="2948" tvg-name="Zee Zest HD" tvg-logo="https://cdn.example.test/logos/zee-zest-lifestyle.png" group-title="Lifestyle", Zee Zest HD',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=" + keyId + ":" + key,
  "#EXTVLCOPT:http-user-agent=Provider One/1.0",
  '#EXTHTTP:{"cookie":"provider=one"}',
  "https://provider-one.example.test/zee-zest/index.mpd",
  '#EXTINF:-1 tvg-id="2757" tvg-name="Zee Zest HD" tvg-logo="https://cdn.example.test/logos/zee-zest-movies.png" group-title="Movies", Zee Zest HD',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=" + keyId + ":" + key,
  "#EXTVLCOPT:http-user-agent=Provider Two/2.0",
  '#EXTHTTP:{"cookie":"provider=two"}',
  "https://provider-two.example.test/zee-zest/index.mpd",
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
  assert.equal(parsed.length, 4, "different tvg-id entries for the same channel should merge into one card");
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
  const zeeZest = parsed.find((channel) => channel.title === "Zee Zest HD");
  assert.ok(zeeZest);
  assert.deepEqual(zeeZest.tvgIds, ["2948", "2757"]);
  assert.deepEqual(zeeZest.groups, ["Lifestyle", "Movies"]);
  assert.deepEqual(zeeZest.logos, [
    "https://cdn.example.test/logos/zee-zest-lifestyle.png",
    "https://cdn.example.test/logos/zee-zest-movies.png",
  ]);
  assert.equal(zeeZest.sources.length, 2, "alternate provider entries with different IDs must remain playable");
  assert.equal(zeeZest.sources[0].headers.Cookie, "provider=one");
  assert.equal(zeeZest.sources[1].headers.Cookie, "provider=two");
  assert.throws(() => parsePlaylist("#EXTM3U\n# no channels"), /no valid channel entries/);

  const context = makeContext();
  const posts = await getPosts({
    filter: "all",
    page: 1,
    providerContext: context.context,
  });
  assert.equal(posts.length, 4);
  assert.equal(posts[0].title, "Sony Max HD");
  assert.equal(posts[0].image, "https://cdn.example.test/logos/Sony_MAX.png");
  assert.equal(posts[0].tag, "Movies");
  assert.equal(posts[0].cornerTag, "LIVE");
  assert.equal(context.calls.length, 1, "the channel catalogue should be cached briefly");

  const movies = await getPosts({
    filter: "group:Movies",
    providerContext: context.context,
  });
  assert.deepEqual(movies.map((item) => item.title), ["Sony Max HD", "Zee Cinema HD", "Zee Zest HD"]);
  assert.equal((await getPosts({
    filter: "language:News",
    providerContext: context.context,
  }))[0].title, "Aaj Tak");
  assert.deepEqual((await getPosts({
    filter: "group:Lifestyle",
    providerContext: context.context,
  })).map((item) => item.title), ["Zee Zest HD"]);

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

  const zeeZestPost = posts.find((post) => post.title === "Zee Zest HD");
  assert.ok(zeeZestPost);
  const zeeZestStreams = await getStream({
    link: zeeZestPost.link,
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(zeeZestStreams.length, 2);
  assert.equal(zeeZestStreams[0].headers.Cookie, "provider=one");
  assert.equal(zeeZestStreams[1].headers.Cookie, "provider=two");
  // Old item links remain resolvable after grouping IDs into one channel.
  const oldIdStreams = await getStream({
    link: "livetgtv://channel/" + encodeURIComponent("2757:zee zest hd"),
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(oldIdStreams.length, 2);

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
  assert.equal(onlyChannels.length, 4);
  console.log("LiveTGTV M3U tests passed: canonical channel grouping, alternate providers, logos, categories, HLS/DASH, per-source headers/cookies, ClearKey, old links and fresh playback.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
