const assert = require("node:assert/strict");
const { catalog, genres } = require("../dist/livetgtv/catalog.js");
const {
  getChannelIndex, getChannelPage, getChannelRecord, getChannelCategories, searchChannelIndex,
} = require("../dist/livetgtv/posts.js");
const { getPosts, getSearchPosts, parsePlaylist, parsePlaylistSummaries, decodeResponseText, playlistUrl } = require("../dist/livetgtv/posts.js");
const { getMeta } = require("../dist/livetgtv/meta.js");
const { getEpisodes } = require("../dist/livetgtv/episodes.js");
const { getStream } = require("../dist/livetgtv/stream.js");
const { getSettingsSchema } = require("../dist/livetgtv/settings.js");

const clearKeyId = "0123456789abcdef0123456789abcdef";
const clearKey = "abcdef0123456789abcdef0123456789";
const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="star.select1" tvg-name="Star Sports Select 1 HD" group-title="Sports" tvg-language="Hindi",Star Sports Select 1 HD
#EXTVLCOPT:http-user-agent=TestPlayer/1.0
#EXTVLCOPT:http-referrer=https://provider.example/watch
https://cdn.example/live/star/index.m3u8?token=abc
#EXTINF:-1 tvg-id="cnbc.prime" tvg-logo="https:\\/\\/logos.example\\/cnbc.png?x=1&amp;y=2" group-title="News" tvg-language="English",CNBC TV18 Prime
#EXTHTTP:{"Cookie":"session=abc","Origin":"https://provider.example","Referer":"https://provider.example/live"}
https://cdn.example/live/cnbc/stream.mpd
#EXTINF:-1 group-title="Entertainment",Colors HD
#KODIPROP:inputstream.adaptive.manifest_type=mpd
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

function makeContext(sourcePlaylist = playlist, kvStore) {
  const calls = [];
  return { calls, context: {
    commonHeaders: {},
    ...(kvStore ? { kvStore } : {}),
    axios: { get: async (url, config = {}) => {
      const parsedUrl = new URL(url);
      if (parsedUrl.pathname === "/api/public/channels") return { data: [] };
      calls.push({ url, config });
      assert.equal(config.headers["User-Agent"],
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        "playlist requests must use the Android user agent from TG IPTV");
      assert.equal(parsedUrl.origin + parsedUrl.pathname, playlistUrl,
        "catalogue and playback must use only the configured TG Hub playlist");
      assert.equal(config.responseType, "arraybuffer",
        "Vega Desktop's binary HTTP bridge must be decoded as UTF-8");
      if (parsedUrl.searchParams.has("_vega_refresh")) {
        assert.equal(config.headers["Cache-Control"], "no-cache, no-store, max-age=0");
      } else {
        assert.equal(config.headers["Cache-Control"], undefined);
      }
      const body = typeof sourcePlaylist === "function" ? sourcePlaylist(calls.length) : sourcePlaylist;
      return { data: new TextEncoder().encode(body).buffer };
    } },
  } };
}

(async () => {
  assert.deepEqual(await catalog(), [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ], "Desktop home catalog should expose only the two lightweight playlist shelves");
  assert.deepEqual(await genres(), []);

  const escapedUrlPlaylist = `#EXTM3U
#EXTINF:-1 tvg-id="star.gold.hd" group-title="Movies",Star Gold HD
#KODIPROP:inputstream.adaptive.manifest\\_type=mpd
https://jiotvmblive.cdn.jio.com/bpk-tv/Star\\_Gold\\_HD\\_MOB/WDVLive/index.mpd?\\_\\_hdnea\\_\\_=sample-token&amp;quality=hd
`;
  const escapedUrlChannel = parsePlaylist(escapedUrlPlaylist)[0];
  assert.equal(
    escapedUrlChannel.url,
    "https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd?__hdnea__=sample-token&quality=hd",
    "Kodi-escaped underscores and HTML-escaped query separators must be normalized before playback",
  );
  assert.equal(escapedUrlChannel.manifestType, "mpd",
    "escaped KODIPROP names and escaped stream URLs must both be normalized");

  const tokenPlaylist = `#EXTM3U
#EXTINF:-1 tvg-id="star.gold.hd" group-title="Movies",Star Gold HD
#EXTHTTP:{"cookie":"session=abc; __hdnea__=sample-token"}
https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd
`;
  const tokenMock = makeContext(tokenPlaylist);
  const tokenPosts = await getPosts({ filter: "all", page: 1, providerContext: tokenMock.context });
  const tokenStreams = await getStream({ link: tokenPosts[0].link, type: "movie", providerContext: tokenMock.context });
  assert.equal(tokenStreams[0].link,
    "https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd?__hdnea__=sample-token",
    "a token supplied only through EXTHTTP must also be retained on the Jio manifest URL");
  assert.equal(tokenStreams[0].headers.Cookie, "session=abc; __hdnea__=sample-token",
    "the signed Jio token must be retained exactly once alongside existing cookies for relative media requests");
  assert.equal(tokenStreams[0].headers["User-Agent"], "PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7",
    "the fallback media identity must match the current playlist's explicit player profile");

  const parsed = parsePlaylist(playlist);
  assert.equal(parsed.length, 6);
  assert.equal(parsed[0].title, "Star Sports Select 1 HD");
  assert.equal(parsed[0].image, "", "a missing logo must remain empty");
  assert.equal(parsed[1].image, "https://logos.example/cnbc.png?x=1&y=2",
    "escaped and HTML-encoded playlist logos must be normalized");
  assert.equal(parsed[4].image, "https://logos.example/star.png", "later duplicate supplies the logo");
  assert.equal(parsed[0].category, "Sports");
  assert.equal(parsed[0].headers["User-Agent"], "TestPlayer/1.0");
  assert.equal(parsed[0].headers.Referer, "https://provider.example/watch");
  assert.equal(parsed[1].headers.Cookie, "session=abc");
  assert.equal(parsed[1].headers.Origin, "https://provider.example");
  assert.equal(parsed[2].headers["User-Agent"], "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36");
  assert.equal(parsed[2].headers.Referer, "https://provider.example/watch");
  assert.equal(parsed[2].manifestType, "mpd",
    "the fixture reproduces a playlist that incorrectly labels an HLS URL as DASH");
  assert.equal(parsed[3].manifestType, "mpd");
  assert.deepEqual(parsed[3].drm, { type: "clearkey", clearKeys: { [clearKeyId]: clearKey } });
  assert.equal(parsed[5].requiresAuthorization, true);

  const summaries = parsePlaylistSummaries(playlist);
  assert.equal(summaries.length, 6);
  assert.ok(!Object.prototype.hasOwnProperty.call(summaries[0], "url"),
    "the persistent catalogue must not contain expiring stream URLs");
  const unicode = "Star Sports – हिन्दी";
  assert.equal(decodeResponseText(new TextEncoder().encode(unicode).buffer), unicode,
    "ArrayBuffer playlist bodies must decode as UTF-8, including non-ASCII channel names");

  const mock = makeContext();
  const posts = await getPosts({ filter: "all", page: 1, providerContext: mock.context });
  assert.equal(posts.length, 5, "duplicate playlist records should produce one channel tile");

  const apiIndex = await getChannelIndex(mock.context);
  assert.equal(apiIndex.length, 5, "the playlist adapter should return one JSON record per unique channel");
  assert.deepEqual(Object.keys(apiIndex[0]), ["id", "name", "category", "categories", "language", "logo", "tvgId"]);
  assert.deepEqual(apiIndex[0].categories, ["Sports"], "normalized channel records should preserve their category groups");
  const firstApiPage = await getChannelPage(mock.context, { page: 1, pageSize: 2 });
  const secondApiPage = await getChannelPage(mock.context, { page: 2, pageSize: 2 });
  assert.equal(firstApiPage.items.length, 2);
  assert.equal(firstApiPage.total, 5);
  assert.equal(firstApiPage.hasMore, true);
  assert.equal(secondApiPage.items.length, 2);
  assert.equal(secondApiPage.items[0].name, "Colors HD");
  assert.equal(secondApiPage.hasMore, true,
    "the metadata API should return a small next page without resolving stream URLs");
  assert.equal(apiIndex[0].name, "Star Sports Select 1 HD");
  assert.equal(apiIndex[0].logo, "https://logos.example/star.png");
  assert.ok(!("url" in apiIndex[0]) && !("headers" in apiIndex[0]),
    "the normalized JSON catalogue must not expose expiring stream URLs or request headers");
  assert.deepEqual(await getChannelCategories(mock.context),
    ["Entertainment", "Kids", "Movies", "News", "Sports"]);
  assert.equal((await getChannelRecord(mock.context, parsed[0].id)).name, "Star Sports Select 1 HD");
  assert.equal((await searchChannelIndex(mock.context, "cnbc"))[0].name, "CNBC TV18 Prime");
  assert.equal(posts[0].title, "Star Sports Select 1 HD");
  const postLogo = new URL(posts[0].image);
  assert.equal(postLogo.hostname, "wsrv.nl", "channel logos should use the Zenda-compatible image proxy");
  assert.equal(postLogo.searchParams.get("url"), "https://logos.example/star.png");
  assert.equal(postLogo.searchParams.get("w"), "400");
  assert.equal(posts[0].tag, "Sports");
  assert.equal(posts[0].tag, "Sports");
  assert.equal(posts[0].cornerTag, "LIVE");

  const sports = await getPosts({ filter: "category:Sports", providerContext: mock.context });
  assert.deepEqual(sports.map((item) => item.title), ["Star Sports Select 1 HD"]);
  const hindi = await getPosts({ filter: "language:Hindi", providerContext: mock.context });
  assert.equal(hindi.length, 1);
  const search = await getSearchPosts({ searchQuery: "cnbc", providerContext: mock.context });
  assert.equal(search[0].title, "CNBC TV18 Prime");

  const catalogCallsBefore = mock.calls.length;
  const home = await catalog({ providerContext: mock.context });
  assert.deepEqual(home.map((item) => item.title), ["Movies", "Kids"]);
  assert.equal(mock.calls.length, catalogCallsBefore,
    "home catalog discovery must not download or parse the full playlist");
  const languageCatalog = await genres({ providerContext: mock.context });
  assert.deepEqual(languageCatalog, [],
    "Desktop genre discovery must remain static and must not load the full M3U");
  assert.equal(mock.calls.length, catalogCallsBefore,
    "catalog and genre discovery must not download or parse the playlist");

  const meta = await getMeta({ link: posts[0].link, providerContext: mock.context });
  assert.equal(meta.title, "Star Sports Select 1 HD");
  const metaImage = new URL(meta.image);
  const metaPoster = new URL(meta.poster);
  assert.equal(metaImage.hostname, "wsrv.nl");
  assert.equal(metaPoster.hostname, "wsrv.nl");
  assert.equal(metaImage.searchParams.get("w"), "1280");
  assert.equal(metaPoster.searchParams.get("w"), "300");
  assert.equal(meta.linkList[0].title, "Now Playing");
  assert.equal(meta.linkList[1].title, "All Channels");
  assert.equal(meta.linkList[1].episodesLink, "channels|all|" + encodeURIComponent(parsed[0].id));
  assert.deepEqual(meta.linkList.slice(2).map(item => item.title), ["Entertainment", "Kids", "Movies", "News", "Sports"]);
  const sportsEpisodes = await getEpisodes({ url: meta.linkList.find(item => item.title === "Sports").episodesLink, providerContext: mock.context });
  assert.deepEqual(sportsEpisodes.map(item => item.title), ["Star Sports Select 1 HD"]);
  const allEpisodes = await getEpisodes({ url: meta.linkList[1].episodesLink, providerContext: mock.context });
  assert.equal(allEpisodes.length, 5);
  assert.equal(allEpisodes[0].title, "Star Sports Select 1 HD");

  const callsBeforePlayback = mock.calls.length;
  const streams = await getStream({ link: posts[0].link, type: "movie", providerContext: mock.context });
  assert.equal(streams.length, 2, "duplicate channel records should remain selectable as alternative sources");
  assert.equal(streams[0].link, "https://cdn.example/live/star/index.m3u8?token=abc");
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].server, "LiveTGTV • Sports • 1");
  assert.equal(streams[0].headers["User-Agent"], "TestPlayer/1.0");
  assert.equal(streams[0].headers.Referer, "https://provider.example/watch");
  assert.equal(streams[1].link, "https://backup.example/live/star/index.m3u8");
  assert.equal(streams[1].headers.Origin, "https://backup.example");
  assert.equal(streams[1].headers["User-Agent"], "PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7",
    "the Android playback profile must exactly match the UA declared by the live playlist");
  assert.equal(streams[0].headers["User-Agent"], "TestPlayer/1.0",
    "an explicit playlist User-Agent must override the Android fallback");

  const colorsLink = posts.find((item) => item.title === "Colors HD").link;
  const colorsStreams = await getStream({ link: colorsLink, type: "movie", providerContext: mock.context });
  assert.equal(colorsStreams[0].type, "m3u8",
    "the .m3u8 URL must override the playlist's incorrect manifest_type=mpd hint");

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
  assert.equal(mock.calls.length, callsBeforePlayback + 4,
    "each channel playback lookup must refresh the playlist, while download requests must not");
  assert.ok(mock.calls.slice(callsBeforePlayback).every((call) => {
    const url = new URL(call.url);
    return url.origin + url.pathname === playlistUrl && url.searchParams.has("_vega_refresh") &&
      call.config.headers["Cache-Control"] === "no-cache, no-store, max-age=0";
  }), "playback resolution must bypass HTTP and in-memory playlist caches");

  const groupedPlaylist = `#EXTM3U
#EXTINF:-1 tvg-id="shared.channel" group-title="Kids",Shared Channel
https://cdn.example/live/shared/kids.m3u8
#EXTINF:-1 tvg-id="shared.channel" tvg-logo="https://logos.example/shared.png" group-title="Entertainment",Shared Channel
https://cdn.example/live/shared/entertainment.m3u8
`;
  const groupedMock = makeContext(groupedPlaylist);
  const groupedIndex = await getChannelIndex(groupedMock.context);
  assert.equal(groupedIndex.length, 1, "duplicate channel IDs should remain one channel card");
  assert.deepEqual(groupedIndex[0].categories, ["Kids", "Entertainment"],
    "duplicate channel entries should merge all category groups like Zenda");
  assert.deepEqual(await getChannelCategories(groupedMock.context), ["Entertainment", "Kids"]);
  assert.equal((await getPosts({ filter: "category:Kids", providerContext: groupedMock.context })).length, 1);
  assert.equal((await getPosts({ filter: "category:Entertainment", providerContext: groupedMock.context })).length, 1);

  const paginationPlaylist = "#EXTM3U\n" + Array.from({ length: 12 }, (_item, index) =>
    '#EXTINF:-1 tvg-id="page.' + index + '" tvg-logo="https://logos.example/page-' + (index + 1) + '.png" group-title="Pagination",Pagination Channel ' + (index + 1) +
    "\nhttps://cdn.example/live/pagination/" + index + ".m3u8",
  ).join("\n");
  const metadataStore = new Map();
  const kvStore = {
    get: async (key) => metadataStore.get(key),
    set: async (key, value) => metadataStore.set(key, value),
    delete: async (key) => metadataStore.delete(key),
  };
  const paginationMock = makeContext(paginationPlaylist, kvStore);
  const firstTenChannels = await getPosts({
    filter: "category:Pagination",
    page: 1,
    providerContext: paginationMock.context,
  });
  const nextChannels = await getPosts({
    filter: "category:Pagination",
    page: 2,
    providerContext: paginationMock.context,
  });
  assert.equal(firstTenChannels.length, 10, "LiveTGTV should return ten channels per page");
  assert.equal(nextChannels.length, 2, "LiveTGTV should return remaining channels on the next page");
  const firstPage = await getChannelPage(paginationMock.context, { category: "Pagination", page: 1, pageSize: 10 });
  const secondPage = await getChannelPage(paginationMock.context, { category: "Pagination", page: 2, pageSize: 10 });
  assert.deepEqual(
    { page: firstPage.page, pageSize: firstPage.pageSize, total: firstPage.total, hasMore: firstPage.hasMore, count: firstPage.items.length },
    { page: 1, pageSize: 10, total: 12, hasMore: true, count: 10 },
    "the index API should return pagination metadata and only the first ten JSON records",
  );
  assert.deepEqual(
    { page: secondPage.page, total: secondPage.total, hasMore: secondPage.hasMore, count: secondPage.items.length },
    { page: 2, total: 12, hasMore: false, count: 2 },
    "the next request should return only the remaining records",
  );
  assert.equal(nextChannels[0].title, "Pagination Channel 11");
  assert.equal(new URL(nextChannels[0].image).searchParams.get("url"), "https://logos.example/page-11.png",
    "the next page should include only its requested channel artwork");
  assert.equal(paginationMock.calls.length, 1,
    "loading the next page should reuse the compact metadata index instead of downloading the playlist again");

  const memoryCacheMock = makeContext(paginationPlaylist);
  const originalNow = Date.now;
  let fakeNow = originalNow();
  try {
    Date.now = () => fakeNow;
    await getPosts({ filter: "category:Pagination", page: 1, providerContext: memoryCacheMock.context });
    fakeNow += 6 * 1000;
    await getPosts({ filter: "category:Pagination", page: 2, providerContext: memoryCacheMock.context });
  } finally {
    Date.now = originalNow;
  }
  assert.equal(memoryCacheMock.calls.length, 2,
    "the in-memory metadata index should refresh after its short open-session freshness window");
  const cachedMock = makeContext(paginationPlaylist, kvStore);
  const cachedChannels = await getPosts({
    filter: "category:Pagination",
    page: 1,
    providerContext: cachedMock.context,
  });
  assert.equal(cachedChannels.length, 10);
  assert.equal(cachedMock.calls.length, 1,
    "a new provider open must revalidate the live playlist instead of trusting an unexpired persisted index");
  const savedSummaryCache = metadataStore.get("channelSummariesV3_auto");
  assert.ok(savedSummaryCache && savedSummaryCache.items.length > 0,
    "the compact channel index should be persisted");
  assert.ok(savedSummaryCache.items.every((item) => !Object.prototype.hasOwnProperty.call(item, "url")),
    "the persistent channel index must never store rotating stream URLs");
  assert.equal(metadataStore.has("channelMetadataV1"), false,
    "the old oversized cache containing stream URLs should be removed");

  let rotatingToken = "first";
  const rotatingMock = makeContext(() => playlist.replace("token=abc", "token=" + rotatingToken));
  const rotatingOriginalNow = Date.now;
  let rotatingFakeNow = rotatingOriginalNow();
  try {
    Date.now = () => rotatingFakeNow;
    const rotatingPosts = await getPosts({ filter: "all", page: 1, providerContext: rotatingMock.context });
    const stableChannelLink = rotatingPosts[0].link;
    rotatingToken = "second";
    const firstPlayback = await getStream({ link: stableChannelLink, type: "movie", providerContext: rotatingMock.context });
    assert.equal(firstPlayback[0].link, "https://cdn.example/live/star/index.m3u8?token=second",
      "playback must refresh rotating stream URLs instead of reusing metadata playlist text");
    rotatingToken = "third";
    const secondPlayback = await getStream({ link: stableChannelLink, type: "movie", providerContext: rotatingMock.context });
    assert.equal(secondPlayback[0].link, "https://cdn.example/live/star/index.m3u8?token=third",
      "playback must refresh the playlist on every selection, even within the cache TTL");
    assert.equal(rotatingPosts[0].link, stableChannelLink,
      "stable channel IDs must not contain rotating stream URLs");
    assert.equal(rotatingMock.calls.length, 3,
      "each playback selection must fetch fresh stream data while metadata remains cached");
  } finally {
    Date.now = rotatingOriginalNow;
  }

  const abortMock = makeContext();
  const catalogAbort = new AbortController();
  const catalogRequest = catalog({ signal: catalogAbort.signal, providerContext: abortMock.context });
  catalogAbort.abort();
  await catalogRequest;
  assert.equal(abortMock.calls.length, 0,
    "static catalog discovery must not start a playlist request");

  const postsAbortMock = makeContext();
  const postsAbort = new AbortController();
  const postsRequest = getPosts({
    filter: "category:Sports",
    page: 1,
    signal: postsAbort.signal,
    providerContext: postsAbortMock.context,
  });
  postsAbort.abort();
  await postsRequest;
  assert.equal(postsAbortMock.calls[0].config.signal, undefined,
    "a canceled category consumer must not abort the shared playlist request");

  const settings = await getSettingsSchema({ providerContext: {} });
  assert.equal(settings[0].key, "livetgtv_playlist_source");
  assert.equal(settings[0].type, "select");
  assert.equal(settings[0].defaultValue, "auto");
  assert.deepEqual(settings[0].options.map((option) => option.value), ["auto", "api", "playlist", "tv"]);

  const sourcePaths = [
    "/api/public/playlist.m3u",
    "/playlist.m3u",
    "/tv.m3u",
  ];
  function makeSourceContext(responses, selectedSource) {
    const calls = [];
    const stored = new Map();
    if (selectedSource) stored.set("livetgtv_playlist_source", selectedSource);
    const kvStore = {
      get: async (key) => stored.get(key),
      set: async (key, value) => stored.set(key, value),
      delete: async (key) => stored.delete(key),
    };
    const context = {
      commonHeaders: {},
      kvStore,
      axios: {
        get: async (url, config = {}) => {
          const parsed = new URL(url);
          if (parsed.pathname === "/api/public/channels") return { data: [] };
          calls.push({ url, config });
          const response = responses[parsed.pathname];
          if (response instanceof Error) throw response;
          if (response === undefined) throw new Error("unexpected playlist request: " + parsed.pathname);
          const body = typeof response === "function" ? response(calls.length) : response;
          return { data: new TextEncoder().encode(body).buffer };
        },
      },
    };
    return { context, calls };
  }

  // The first endpoint is unreachable, so the automatic mode must use the
  // second endpoint and stop as soon as that playlist supplies the channels.
  const failoverMock = makeSourceContext({
    [sourcePaths[0]]: new Error("API playlist timeout"),
    [sourcePaths[1]]: playlist,
    [sourcePaths[2]]: new Error("the third source should not be requested"),
  });
  const failoverPosts = await getPosts({
    filter: "all", page: 1, providerContext: failoverMock.context,
  });
  assert.equal(failoverPosts.length, 5);
  assert.deepEqual(failoverMock.calls.map((call) => new URL(call.url).pathname), [
    sourcePaths[0], sourcePaths[1],
  ], "Auto mode must move to the next source after a failed request and stop after the first usable playlist");
  const failoverStreams = await getStream({
    link: failoverPosts[0].link, type: "movie", providerContext: failoverMock.context,
  });
  assert.equal(failoverStreams.length, 2,
    "playback should resolve channel alternatives from the successful fallback playlist");
  assert.equal(failoverMock.calls.length, 4,
    "playback must refresh the selected channel from the current fallback playlist");

  // Invalid M3U content is treated as a failed source just like a timeout.
  const invalidFailoverMock = makeSourceContext({
    [sourcePaths[0]]: "<html>temporary error</html>",
    [sourcePaths[1]]: "#EXTM3U\n#EXTINF:-1 group-title=\"Movies\",Fallback Movie\nhttps://cdn.example/fallback.m3u8",
    [sourcePaths[2]]: new Error("unused"),
  });
  const invalidPosts = await getPosts({
    filter: "all", page: 1, providerContext: invalidFailoverMock.context,
  });
  assert.equal(invalidPosts[0].title, "Fallback Movie");
  assert.deepEqual(invalidFailoverMock.calls.map((call) => new URL(call.url).pathname), [
    sourcePaths[0], sourcePaths[1],
  ]);

  // A manual source selection is exclusive: it never silently switches to
  // another URL, even when the selected endpoint fails.
  const manualMock = makeSourceContext({
    [sourcePaths[0]]: playlist,
    [sourcePaths[1]]: playlist,
    [sourcePaths[2]]: playlist,
  }, "tv");
  const manualPosts = await getPosts({
    filter: "all", page: 1, providerContext: manualMock.context,
  });
  assert.equal(manualPosts.length, 5);
  assert.deepEqual(manualMock.calls.map((call) => new URL(call.url).pathname), [sourcePaths[2]],
    "manual source selection must request only its selected endpoint");

  console.log("LiveTGTV automatic playlist failover tests passed: live metadata refresh, ten-item pagination, duplicate channel grouping, artwork, categories, search, fresh playback resolution and API-first three-playlist failover.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
