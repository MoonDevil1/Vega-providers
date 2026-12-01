const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const { genres, parsePlaylistDocument, decodeResponseText, parseResponseJson } = require("../dist/livetgtv/catalog");

const cardImage = (url) => "https://wsrv.nl/?url=" + encodeURIComponent(url) + "&w=400&h=300&fit=contain&bg=grey&cbg=grey&output=png";
const backdropImage = (url) => "https://wsrv.nl/?url=" + encodeURIComponent(url) + "&w=1280&h=720&fit=contain&bg=grey&cbg=grey&output=png";

const fixture = [
  "\uFEFF#EXTM3U url-tvg=\"https://livetgtv.lovable.app/api/public/tv-eps.xml\"",
  '#EXTINF:-1 tvg-id="free-1" tvg-name="Free News" tvg-logo="https://example.com/news.png" group-title="News",Free News',
  "#EXTVLCOPT:http-user-agent=TestPlayer/1.0",
  "#EXTVLCOPT:http-referrer=https://example.com/",
  "https://example.com/news.m3u8?token=temporary",
  "#EXTINF:-1 tvg-id='free-2' tvg-name='Public TV' group-title='Entertainment',Public TV",
  "https://example.com/public.mpd",
  '#EXTINF:-1 tvg-id="drm-1" tvg-name="Protected Channel" group-title="Sports",Protected Channel',
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=must-not-be-used",
  "https://livetgtv.lovable.app/api/public/stream?url=https://example.com/protected.mpd&liveid=drm-1&embed=1",
  '#EXTINF:-1 tvg-id="" tvg-name="Multi-key Channel" group-title="Sports",Multi-key Channel',
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "https://livetgtv.lovable.app/api/public/stream?url=https://example.com/multi.mpd&liveid=drm-multi&embed=1",
  '#EXTINF:-1 tvg-id="cookie-1" tvg-name="Cookie Channel" group-title="News",Cookie Channel',
  '#EXTHTTP:{"cookie":"private-session","Referer":"https://example.com/watch"}',
  "https://example.com/cookie.m3u8",
  '#EXTINF:-1 tvg-id="logo-fallback-1" tvg-name="Logo Fallback Channel" group-title="News",Logo Fallback Channel',
  "https://example.com/logo-fallback.m3u8",
  '#EXTINF:-1 tvg-id="auth-missing" tvg-name="Missing Auth" group-title="Other",Missing Auth',
  "#EXTVLCOPT:http-cookie=",
  "https://example.com/missing-auth.m3u8",
  '#EXTINF:-1 tvg-id="escaped-logo-1" tvg-name="Escaped Logo Channel" tvg-logo="https://example.com/Star\\_Plus\\_HD.png" group-title="News",Escaped Logo Channel',
  "https://example.com/escaped-logo.m3u8",
].join("\n");

const backupFixture = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="free-1" tvg-name="Free News" tvg-logo="https://example.com/news.png" group-title="News",Free News',
  "https://backup.example.com/news/index.m3u8",
  '#EXTINF:-1 tvg-id="logo-fallback-1" tvg-name="Logo Fallback Channel" tvg-logo="https://example.com/protected-logo.png" group-title="News",Logo Fallback Channel',
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=00112233445566778899aabbccddeeff:ffeeddccbbaa99887766554433221100",
  "https://backup.example.com/protected/index.mpd",
].join("\n");

const logoApiFixture = {
  count: 5,
  channels: [
    { id: "free-1", name: "Free News", logo: "https://api.example.com/news.png" },
    { id: "public-tv-api-id", name: "Public TV", logo: "https://api.example.com/public.png" },
    { id: "drm-1", name: "Protected Channel", logo: "https://api.example.com/protected.png" },
    { id: "drm-multi", name: "Multi-key Channel", logo: "https://api.example.com/multi.png" },
    { id: "cookie-1", name: "Cookie Channel", logo: "https://api.example.com/cookie.png" },
  ],
};

const calls = [];
const providerContext = {
  axios: {
    get: async (url) => {
      calls.push(url);
      if (url === "https://livetgtv.lovable.app/api/public/playlist.m3u") {
        return { data: fixture };
      }
      if (url === "https://hjh-545.pages.dev/") return { data: backupFixture };
      if (url === "https://livetgtv.lovable.app/api/public/channels") {
        return { data: logoApiFixture };
      }
      if (url === "https://livetgtv.lovable.app/api/public/channels/drm-multi") {
        return {
          data: {
            id: "drm-multi",
            sources: ["https://cdn.example.com/multi/index.mpd?token=fresh"],
            drm: {
              type: "clearkey",
              clearKeys: {
                "00112233445566778899aabbccddeeff": "ffeeddccbbaa99887766554433221100",
                "11223344556677889900aabbccddeeff": "0011aabbccddeeff0011aabbccddeeff",
              },
            },
          },
        };
      }
      if (url === "https://livetgtv.lovable.app/api/public/channels/drm-1") {
        return {
          data: {
            id: "drm-1",
            sources: ["https://cdn.example.com/protected/index.mpd?token=fresh"],
            drm: {
              type: "clearkey",
              keyId: "EB19113C11CE5CFB80C89696765A0187",
              key: "B2797CE5E403EE22D8E36C6D5F2B6630",
            },
          },
        };
      }
      throw new Error("No fixture for " + url);
    },
  },
};

(async () => {
  const binaryProviderContext = {
    ...providerContext,
    axios: {
      get: async (url, config = {}) => {
        const response = await providerContext.axios.get(url);
        if (config.responseType !== "arraybuffer") return response;
        const body = typeof response.data === "string" ? response.data : JSON.stringify(response.data);
        return { ...response, data: new TextEncoder().encode(body).buffer };
      },
    },
  };
  const unicodeText = "LiveTGTV हिंदी – channels";
  assert.equal(decodeResponseText(new TextEncoder().encode(unicodeText).buffer), unicodeText, "ArrayBuffer decoding must preserve UTF-8 channel names");
  const parsedJson = { channels: [{ id: "1", name: "News" }] };
  assert.deepEqual(parseResponseJson(new TextEncoder().encode(JSON.stringify(parsedJson)).buffer), parsedJson);
  assert.deepEqual(parseResponseJson([{ id: "1" }]), [{ id: "1" }], "already-parsed JSON arrays must not be treated as byte buffers");
  const binaryPosts = await getPosts({ filter: "all", page: 1, providerContext: binaryProviderContext });
  assert.equal(binaryPosts.length, 8, "binary playlist and JSON responses must still produce channel cards");
  assert.equal(binaryPosts[0].title, "Free News");
  assert.equal(binaryPosts[0].image, cardImage("https://api.example.com/news.png"));
  const parsed = parsePlaylistDocument(fixture);
  assert.equal(parsed.epgUrl, "https://livetgtv.lovable.app/api/public/tv-eps.xml");

  const liveSports = parsePlaylistDocument([
    '#EXTM3U url-tvg="https://example.com/epg.xml"',
    '#EXTINF:-1 tvg-id="" tvg-name="" group-title="Live Sports",Live Sports Match',
    "https://livetgtv.lovable.app/api/public/stream?url=https://cablecastx.com/live/index.m3u8&liveid=ls-12t5xnj&embed=1",
  ].join("\n"));
  assert.equal(liveSports.channels.length, 1, "nested LiveTGTV HLS URLs should be recognized");
  assert.equal(liveSports.channels[0].id, "liveid:ls-12t5xnj", "sports live IDs must remain unique without tvg-id");
  assert.equal(liveSports.channels[0].type, "m3u8");
  assert.match(liveSports.channels[0].url, /liveid=ls-12t5xnj/);

  const groups = await genres({ providerContext });
  assert.deepEqual(groups.map((group) => group.title), ["Entertainment", "News", "Other", "Sports"]);

  const all = await getPosts({ filter: "all", page: 1, providerContext });
  assert.equal(all.length, 8, "all supported playlist channels should be listed");
  assert.equal(all[0].title, "Free News");
  assert.equal(all[0].tag, "News");
  assert.equal(all[0].image, cardImage("https://api.example.com/news.png"), "the current channel API logo should override stale M3U artwork");
  assert.match(all[0].image, /&output=png$/, "Desktop artwork must be rasterized as PNG for SVG and mixed-format source logos");
  assert.equal(all[0].aspectRatio, 4 / 3, "LiveTV cards should use the official 4:3 artwork ratio");
  assert.equal(all[1].image, cardImage("https://api.example.com/public.png"), "channels without a matching tvg-id should resolve logos by unique channel name");
  assert.equal(all[2].image, cardImage("https://api.example.com/protected.png"), "DRM channels should receive artwork independently of playback");
  assert.equal(all[3].image, cardImage("https://api.example.com/multi.png"), "liveid channel IDs should match API channel IDs");
  assert.equal(all[4].image, cardImage("https://api.example.com/cookie.png"), "authorization channels should still receive API artwork");
  assert.equal(calls.filter((url) => url === "https://livetgtv.lovable.app/api/public/channels").length, 1, "the API logo catalogue should be cached between provider calls");
  assert.equal(calls.filter((url) => url === "https://livetgtv.lovable.app/api/public/playlist.m3u").length, 1, "the primary playlist should be cached across Home, category, search, and metadata requests");
  assert.equal(calls.filter((url) => url === "https://hjh-545.pages.dev/").length, 1, "the backup playlist should be cached with the primary channel list");
  assert.equal(all[2].title, "Protected Channel");
  assert.equal(all[2].cornerTag, "DRM");
  assert.equal(all[4].title, "Cookie Channel");
  assert.equal(all[4].cornerTag, "Login");
  assert.equal(all[5].title, "Logo Fallback Channel");
  assert.equal(
    all[5].image,
    cardImage("https://example.com/protected-logo.png"),
    "backup artwork should be retained even when its backup stream requires DRM",
  );
  assert.equal(all[7].title, "Escaped Logo Channel");
  assert.equal(
    all[7].image,
    cardImage("https://example.com/Star_Plus_HD.png"),
    "escaped underscores in live M3U logo URLs must be normalized before proxying",
  );

  const news = await getPosts({ filter: "group:News", page: 1, providerContext });
  assert.equal(news.length, 4);
  assert.equal(news[0].title, "Free News");
  assert.equal(news[1].title, "Cookie Channel");
  assert.equal(news[2].title, "Logo Fallback Channel");
  assert.equal(news[3].title, "Escaped Logo Channel");

  const search = await getSearchPosts({ searchQuery: "public", page: 1, providerContext });
  assert.equal(search.length, 1);
  assert.equal(search[0].title, "Public TV");
  assert.equal(search[0].tag, "Entertainment", "single-quoted M3U attributes should be parsed");
  assert.equal(search[0].aspectRatio, 4 / 3);

  const protectedStreams = await getStream({ link: all[2].link, type: "movie", providerContext });
  assert.equal(protectedStreams.length, 1, "ClearKey streams should now be returned to Vega");
  assert.equal(protectedStreams[0].link, "https://cdn.example.com/protected/index.mpd?token=fresh");
  assert.equal(protectedStreams[0].type, "mpd");
  assert.deepEqual(protectedStreams[0].drm, {
    type: "clearkey",
    clearKeys: {
      eb19113c11ce5cfb80c89696765a0187: "b2797ce5e403ee22d8e36c6d5f2b6630",
    },
  });
  assert.ok(calls.includes("https://livetgtv.lovable.app/api/public/channels/drm-1"));

  const binaryProtectedStreams = await getStream({ link: all[2].link, type: "movie", providerContext: binaryProviderContext });
  assert.equal(binaryProtectedStreams.length, 1, "ArrayBuffer channel-detail JSON must preserve protected streams");
  assert.deepEqual(binaryProtectedStreams[0].drm, protectedStreams[0].drm);
  const multiKeyStreams = await getStream({ link: all[3].link, type: "movie", providerContext });
  assert.equal(multiKeyStreams.length, 1, "multi-key ClearKey channels should be returned");
  assert.deepEqual(multiKeyStreams[0].drm.clearKeys, {
    "00112233445566778899aabbccddeeff": "ffeeddccbbaa99887766554433221100",
    "11223344556677889900aabbccddeeff": "0011aabbccddeeff0011aabbccddeeff",
  });

  const missingAuth = await getStream({ link: all[6].link, type: "movie", providerContext });
  assert.equal(missingAuth.length, 0, "auth-required streams without credentials must not be returned");

  const meta = await getMeta({ link: all[0].link, providerContext });
  assert.equal(meta.title, "Free News");
  assert.equal(meta.image, backdropImage("https://api.example.com/news.png"), "channel details should use the current API artwork");
  assert.equal(meta.linkList[0].directLinks[0].link, all[0].link);
  const binaryMeta = await getMeta({ link: all[0].link, providerContext: binaryProviderContext });
  assert.equal(binaryMeta.image, backdropImage("https://api.example.com/news.png"), "binary API catalogue responses must preserve metadata artwork");

  const streams = await getStream({ link: all[0].link, type: "movie", providerContext });
  assert.equal(streams.length, 2, "a matching backup playlist stream should be exposed after the primary");
  assert.equal(streams[0].server, "LiveTGTV (Primary)");
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].link, "https://example.com/news.m3u8?token=temporary");
  assert.equal(streams[0].headers["User-Agent"], "TestPlayer/1.0");
  assert.equal(streams[0].headers.Referer, "https://example.com/");
  assert.equal(streams[1].server, "LiveTGTV (Backup)");
  assert.equal(streams[1].link, "https://backup.example.com/news/index.m3u8");

  const protectedBackupStreams = await getStream({ link: all[5].link, type: "movie", providerContext });
  assert.equal(protectedBackupStreams.length, 1, "a DRM-protected backup must not be exposed as a fallback");
  assert.equal(protectedBackupStreams[0].server, "LiveTGTV (Primary)");

  const cookieStreams = await getStream({ link: all[4].link, type: "movie", providerContext });
  assert.equal(cookieStreams.length, 1, "playlist-provided cookie credentials should be passed to playback");
  assert.equal(cookieStreams[0].headers.Cookie, "private-session");
  assert.equal(cookieStreams[0].headers.Referer, "https://example.com/watch");

  console.log("LiveTGTV playlist, artwork, and DRM playback regression tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
