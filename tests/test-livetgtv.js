const assert = require("node:assert/strict");
const { parsePlaylist, playlistUrl, catalog, genres } = require("../dist/livetgtv/catalog.js");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts.js");
const { getMeta } = require("../dist/livetgtv/meta.js");
const { getStream } = require("../dist/livetgtv/stream.js");

const clearKeyId = "0123456789abcdef0123456789abcdef";
const clearKey = "abcdef0123456789abcdef0123456789";
const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="star.select1" tvg-name="Star Sports Select 1 HD" group-title="Sports" tvg-language="Hindi",Star Sports Select 1 HD
#EXTVLCOPT:http-user-agent=TestPlayer/1.0
#EXTVLCOPT:http-referrer=https://provider.example/watch
https://cdn.example/live/star/index.m3u8?token=abc
#EXTINF:-1 tvg-id="cnbc.prime" tvg-logo="https://logos.example/cnbc.png" group-title="News" tvg-language="English",CNBC TV18 Prime
#EXTHTTP:{"Cookie":"session=abc","Origin":"https://provider.example","Referer":"https://provider.example/live"}
https://cdn.example/live/cnbc/stream.mpd
#EXTINF:-1 group-title="Entertainment",Colors HD
https://cdn.example/live/colors/live.m3u8|User-Agent=Mozilla%2F5.0%20%28Linux%3B%20Android%2014%3B%20wv%29%20AppleWebKit%2F537.36&Referer=https%3A%2F%2Fprovider.example%2Fwatch
#EXTINF:-1 tvg-id="zee.cinema" tvg-logo="https://logos.example/zee.png" group-title="Movies",Zee Cinema HD
#KODIPROP:inputstream.adaptive.manifest\\_type=mpd
#KODIPROP:inputstream.adaptive.license_type=clearkey
#KODIPROP:inputstream.adaptive.license_key=${clearKeyId}:${clearKey}
https://cdn.example/live/zee/manifest.mpd
#EXTINF:-1 tvg-id="star.select1" tvg-name="Star Sports Select 1 HD" tvg-logo="https://logos.example/star.png" group-title="Sports" tvg-language="Hindi",Star Sports Select 1 HD
#EXTVLCOPT:http-origin=https://backup.example
https://backup.example/live/star/index.m3u8
#EXTINF:-1 tvg-id="auth.missing" group-title="Kids",Kids Protected
#EXTVLCOPT:http-authorization=
https://cdn.example/live/kids/index.m3u8
`;

function makeContext() {
  const calls = [];
  return { calls, context: {
    commonHeaders: {},
    axios: { get: async (url, config = {}) => {
      calls.push({ url, config });
      assert.equal(url, playlistUrl);
      assert.equal(config.responseType, "text");
      assert.equal(config.headers["Cache-Control"], "no-cache");
      return { data: playlist };
    } },
  } };
}

(async () => {
  const parsed = parsePlaylist(playlist);
  assert.equal(parsed.length, 6);
  assert.equal(parsed[0].title, "Star Sports Select 1 HD");
  assert.equal(parsed[0].image, "", "a missing channel logo must remain empty, not resolve to the playlist URL");
  assert.equal(parsed[4].image, "https://logos.example/star.png",
    "a later duplicate may be the first playlist entry that supplies a logo");
  assert.equal(parsed[0].category, "Sports");
  assert.equal(parsed[0].headers["User-Agent"], "TestPlayer/1.0");
  assert.equal(parsed[0].headers.Referer, "https://provider.example/watch");
  assert.equal(parsed[1].headers.Cookie, "session=abc");
  assert.equal(parsed[1].headers.Origin, "https://provider.example");
  assert.equal(parsed[2].headers["User-Agent"], "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36");
  assert.equal(parsed[2].headers.Referer, "https://provider.example/watch");
  assert.equal(parsed[3].manifestType, "mpd");
  assert.deepEqual(parsed[3].drm, { type: "clearkey", clearKeys: { [clearKeyId]: clearKey } });
  assert.equal(parsed[5].requiresAuthorization, true);

  // Vega Desktop runs catalog and each home shelf in separate isolated
  // provider executions; their providerGlobal state is shared between calls.
  global.providerGlobal = {};
  const preloadA = makeContext();
  const preloadB = makeContext();
  const loadedCatalog = await catalog({ providerContext: preloadA.context });
  assert.ok(loadedCatalog.length > 1);
  assert.equal(preloadA.calls.length, 1, "catalog should fetch the playlist once");
  const cachedPosts = await getPosts({ filter: "all", page: 1, providerContext: preloadB.context });
  assert.equal(preloadB.calls.length, 0, "isolated shelf execution should reuse the shared home cache");
  assert.ok(cachedPosts[0].image.includes(encodeURIComponent("https://logos.example/star.png")),
    "home post should use artwork from the later duplicate playlist record");

  global.providerGlobal = {};
  const mock = makeContext();
  const posts = await getPosts({ filter: "all", page: 1, providerContext: mock.context });
  assert.equal(posts.length, 5, "duplicate playlist records should produce one channel tile");
  assert.equal(posts[0].title, "Star Sports Select 1 HD");
  assert.equal(posts[0].image, "https://wsrv.nl/?url=" + encodeURIComponent("https://logos.example/star.png") + "&w=400&h=300&fit=contain&bg=grey&cbg=grey");
  assert.equal(posts[0].tag, "Sports");
  assert.equal(posts[0].cornerTag, "LIVE");

  const sports = await getPosts({ filter: "category:Sports", providerContext: mock.context });
  assert.deepEqual(sports.map((item) => item.title), ["Star Sports Select 1 HD"]);
  const hindi = await getPosts({ filter: "language:Hindi", providerContext: mock.context });
  assert.equal(hindi.length, 1);
  const search = await getSearchPosts({ searchQuery: "cnbc", providerContext: mock.context });
  assert.equal(search[0].title, "CNBC TV18 Prime");

  const home = await catalog({ providerContext: mock.context });
  assert.deepEqual(home.map((item) => item.title), ["All Channels", "Entertainment", "Kids", "Movies", "News", "Sports"]);
  const languageCatalog = await genres({ providerContext: mock.context });
  assert.deepEqual(languageCatalog.map((item) => item.title), ["English", "Hindi"]);

  const meta = await getMeta({ link: posts[0].link, providerContext: mock.context });
  assert.equal(meta.title, "Star Sports Select 1 HD");
  assert.ok(meta.image.includes(encodeURIComponent("https://logos.example/star.png")));
  assert.ok(meta.poster.includes("&w=300&h=450&fit=contain"));
  assert.equal(meta.linkList[0].directLinks.length, 5);
  assert.equal(meta.linkList[0].directLinks[0].link, posts[0].link);

  const streams = await getStream({ link: posts[0].link, type: "movie", providerContext: mock.context });
  assert.equal(streams.length, 2, "duplicate channel records should remain selectable as alternative sources");
  assert.equal(streams[0].link, "https://cdn.example/live/star/index.m3u8?token=abc");
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].server, "TG Hub • Sports • 1");
  assert.equal(streams[0].headers["User-Agent"], "TestPlayer/1.0");
  assert.equal(streams[0].headers.Referer, "https://provider.example/watch");
  assert.equal(streams[1].link, "https://backup.example/live/star/index.m3u8");
  assert.equal(streams[1].headers.Origin, "https://backup.example");

  const zeeLink = posts.find((item) => item.title === "Zee Cinema HD").link;
  const zeeStreams = await getStream({ link: zeeLink, type: "movie", providerContext: mock.context });
  assert.equal(zeeStreams.length, 1);
  assert.equal(zeeStreams[0].type, "mpd");
  assert.deepEqual(zeeStreams[0].drm, { type: "clearkey", clearKeys: { [clearKeyId]: clearKey } });

  const kidsLink = posts.find((item) => item.title === "Kids Protected").link;
  await assert.rejects(
    getStream({ link: kidsLink, type: "movie", providerContext: mock.context }),
    /Cookie or Authorization headers that are missing/,
  );
  assert.deepEqual(await getStream({ link: posts[0].link, type: "movie", providerContext: mock.context, isDownload: true }), []);
  assert.ok(mock.calls.length >= 4, "playback should re-fetch the playlist instead of reusing cached stream URLs");
  assert.ok(mock.calls.every((call) => call.url === playlistUrl));
  console.log("LiveTGTV TG Hub tests passed: full playlist parsing, semicolon-safe headers, ClearKey, duplicate channel grouping, alternative sources, artwork, categories, search, channel selector and fresh playback lookup.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
