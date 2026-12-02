const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const { catalog } = require("../dist/livetgtv/catalog");
const {
  channels,
  parsePlaylist,
  parseChannelDetail,
  decodeResponseText,
  parseResponseJson,
  loadSources,
} = require("../dist/livetgtv/playlist");

const logoUrl = (url, width, height) =>
  "https://wsrv.nl/?url=" + encodeURIComponent(url) +
  "&w=" + width + "&h=" + height + "&fit=contain&bg=grey&cbg=grey&output=png";
const cardLogo = (url) => logoUrl(url, 400, 300);
const backdropLogo = (url) => logoUrl(url, 1280, 720);
const posterLogo = (url) => logoUrl(url, 300, 450);

const kid = "a".repeat(32);
const key = "b".repeat(32);
const m3uFixture = [
  "#EXTM3U url-tvg=\\"https://livetgtv.lovable.app/api/public/tv-eps.xml\\"",
  '#EXTINF:-1 tvg-id="1" tvg-name="Alpha, HD" tvg-logo="https://example.com/alpha.png" group-title="Sports, live",Alpha, HD',
  "#KODIPROP:inputstream.adaptive.license_type=org.w3.clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=" + kid + ":" + key + "," + "c".repeat(32) + ":" + "d".repeat(32),
  "#EXTVLCOPT:http-user-agent=Player",
  '#EXTHTTP:{"Cookie":"original","Referrer":"https://example.com/"}',
  "https://example.com/signed.mpd|cookie=encoded%3Dvalue%2B1&origin=https%3A%2F%2Fexample.com",
  '#EXTINF:-1 tvg-id="1" group-title="Backup",Alpha, HD',
  "https://example.com/alpha.m3u8",
  '#EXTINF:-1 tvg-id="2" tvg-name="Beta" group-title="News",Beta',
  "https://example.com/beta.m3u8",
].join("\n");

const backupFixture = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="143" tvg-name="CNBC TV18 Prime" tvg-logo="https://backup.example.com/cnbc.png" group-title="Business",CNBC TV18 Prime',
  "https://backup.example.com/cnbc.m3u8",
].join("\n");

const apiCatalogue = {
  count: 2,
  channels: [
    { id: "143", name: "CNBC TV18 Prime", category: "English", logo: "/api/public/ls-image/143" },
    { id: "143", name: "CNBC TV18 Prime", category: "Business", logo: "" },
    { id: "502", name: "Good News Today", category: "News", logo: "https://api.example.com/gnt.png" },
  ],
};

const calls = [];
const store = new Map();
const providerContext = {
  commonHeaders: {},
  kvStore: {
    get: async (name) => store.get(name),
    set: async (name, value) => store.set(name, value),
  },
  axios: {
    get: async (url, config = {}) => {
      calls.push(url);
      assert.equal(config.responseType, "arraybuffer");
      if (url.startsWith("https://livetgtv.lovable.app/api/public/channels/143")) {
        return {
          data: Buffer.from(JSON.stringify({
            id: "143",
            name: "CNBC TV18 Prime",
            category: "English",
            logo: "/api/public/ls-image/143",
            sources: [
              "https://cdn.example.com/live.mpd|referer=https%3A%2F%2Fexample.com%2F",
              "https://cdn.example.com/live.m3u8",
            ],
            drm: {
              type: "clearkey",
              clearKeys: {
                [kid]: key,
                ["c".repeat(32)]: "d".repeat(32),
              },
            },
          })),
        };
      }
      if (url.startsWith("https://livetgtv.lovable.app/api/public/channels/502")) {
        return {
          data: Buffer.from(JSON.stringify({
            id: "502",
            name: "Good News Today",
            category: "News",
            sources: ["https://cdn.example.com/gnt.m3u8"],
          })),
        };
      }
      if (url.startsWith("https://livetgtv.lovable.app/api/public/channels")) {
        return { data: Buffer.from(JSON.stringify(apiCatalogue)) };
      }
      if (url.startsWith("https://hjh-545.pages.dev/")) {
        return { data: Buffer.from(backupFixture) };
      }
      if (url.startsWith("https://livetgtv.lovable.app/api/public/playlist.m3u")) {
        return { data: Buffer.from(m3uFixture) };
      }
      const error = new Error("Not found: " + url);
      error.response = { status: 404 };
      throw error;
    },
  },
};

(async () => {
  const unicode = "LiveTGTV हिंदी – channels";
  assert.equal(decodeResponseText(Buffer.from(unicode)), unicode);
  const parsedJson = { channels: [{ id: "1", name: "News" }] };
  assert.deepEqual(parseResponseJson(Buffer.from(JSON.stringify(parsedJson))), parsedJson);
  assert.deepEqual(parseResponseJson([{ id: "1" }]), [{ id: "1" }]);

  const all = await getPosts({ filter: "all", page: 1, providerContext });
  assert.equal(all.length, 2, "the JSON API should be the primary catalogue");
  assert.equal(all[0].title, "CNBC TV18 Prime");
  assert.equal(all[0].image, cardLogo("https://livetgtv.lovable.app/api/public/ls-image/143"));
  assert.match(all[0].image, /&output=png$/, "desktop logos must be delivered as PNG");
  assert.equal(all[0].aspectRatio, 4 / 3);

  const categories = await catalog({ providerContext });
  assert.deepEqual(categories.map((item) => item.title), [
    "All Channels", "Business", "English", "News",
  ]);
  assert.equal(categories[1].filter, "group:Business");
  assert.equal((await getPosts({ filter: "group:Business", providerContext })).length, 1);
  assert.equal((await getSearchPosts({ searchQuery: "NEWS", providerContext }))[0].title, "Good News Today");
  assert.equal((await getSearchPosts({ searchQuery: "business", providerContext }))[0].title, "CNBC TV18 Prime");

  const meta = await getMeta({ link: all[0].link, providerContext });
  assert.equal(meta.title, "CNBC TV18 Prime");
  assert.equal(meta.image, backdropLogo("https://livetgtv.lovable.app/api/public/ls-image/143"));
  assert.equal(meta.poster, posterLogo("https://livetgtv.lovable.app/api/public/ls-image/143"));
  assert.deepEqual(JSON.parse(JSON.stringify(meta.tags)), ["Live TV", "English", "Business"]);

  const streams = await getStream({ link: all[0].link, type: "movie", providerContext });
  assert.equal(streams.length, 3, "all API sources and the matching backup source should be exposed");
  assert.equal(streams[0].type, "m3u8", "HLS should be preferred in stream ordering");
  const dash = streams.find((source) => source.type === "mpd");
  assert.equal(dash.link, "https://cdn.example.com/live.mpd");
  assert.equal(dash.headers.Referer, "https://example.com/");
  assert.deepEqual(JSON.parse(JSON.stringify(dash.drm)), {
    type: "clearkey",
    clearKeys: {
      [kid]: key,
      ["c".repeat(32)]: "d".repeat(32),
    },
  });
  assert.ok(streams.some((source) => source.server.startsWith("LiveTGTV Backup")));
  assert.equal((await getStream({ link: all[0].link, type: "movie", providerContext, isDownload: true })).length, 0,
    "DRM-protected API sources must not be exposed as downloads");

  const parsedSources = parsePlaylist(m3uFixture);
  assert.equal(parsedSources.length, 3);
  assert.equal(parsedSources[0].channel.title, "Alpha, HD");
  assert.deepEqual(parsedSources[0].channel.groups, ["Sports, live"]);
  assert.equal(parsedSources[0].headers["User-Agent"], "Player");
  assert.equal(parsedSources[0].headers.Cookie, "encoded=value+1");
  assert.equal(parsedSources[0].headers.Referer, "https://example.com/");
  const drm = require("../dist/livetgtv/playlist").sourceDrm(parsedSources[0]);
  assert.equal(Object.keys(drm.clearKeys).length, 2);
  assert.equal(parsedSources[0].url, "https://example.com/signed.mpd");

  const jioDetail = {
    name: "Sony Ten 1 HD",
    sources: ["https://jiotvmblive.cdn.jio.com/channel/index.mpd?__hdnea__=st%3D1~exp%3D2~hmac%3Dtest"],
    headers: { Cookie: "other=value" },
  };
  const jioSource = parseChannelDetail("162:sony ten 1 hd", jioDetail)[0];
  assert.equal(jioSource.headers.Cookie, "other=value; __hdnea__=st=1~exp=2~hmac=test");
  jioDetail.headers.Cookie = "__hdnea__=explicit";
  assert.equal(parseChannelDetail("162:sony ten 1 hd", jioDetail)[0].headers.Cookie, "__hdnea__=explicit");

  const playlistOnlyContext = {
    commonHeaders: {},
    axios: {
      get: async (url, config = {}) => {
        assert.equal(config.responseType, "arraybuffer");
        if (url.startsWith("https://livetgtv.lovable.app/api/public/channels")) {
          const error = new Error("API unavailable");
          error.response = { status: 502 };
          throw error;
        }
        if (url.startsWith("https://livetgtv.lovable.app/api/public/playlist.m3u")) {
          return { data: Buffer.from(m3uFixture) };
        }
        if (url.startsWith("https://hjh-545.pages.dev/")) {
          return { data: Buffer.from("#EXTM3U\n") };
        }
        const error = new Error("Not found");
        error.response = { status: 404 };
        throw error;
      },
    },
  };
  const playlistChannels = await channels(playlistOnlyContext);
  assert.equal(playlistChannels.length, 2, "the primary M3U must remain a fallback when the JSON catalogue is unavailable");
  assert.deepEqual(playlistChannels[0].groups, ["Sports, live", "Backup"]);

  const playlistPosts = await getPosts({ providerContext: playlistOnlyContext });
  const protectedLink = playlistPosts.find((post) => post.title === "Alpha, HD").link;
  const playlistStreams = await getStream({ link: protectedLink, type: "movie", providerContext: playlistOnlyContext });
  assert.equal(playlistStreams.length, 2, "duplicate M3U entries for a channel should be resolved as separate sources");
  assert.equal(playlistStreams.some((source) => source.type === "mpd" && source.drm), true);
  assert.equal((await getStream({
    link: protectedLink,
    type: "movie",
    providerContext: playlistOnlyContext,
    isDownload: true,
  })).length, 1, "non-DRM alternative sources remain downloadable");

  const invalidDrmContext = {
    commonHeaders: {},
    axios: {
      get: async (url, config = {}) => {
        assert.equal(config.responseType, "arraybuffer");
        if (url.startsWith("https://livetgtv.lovable.app/api/public/channels")) {
          const error = new Error("API unavailable");
          error.response = { status: 502 };
          throw error;
        }
        if (url.startsWith("https://livetgtv.lovable.app/api/public/playlist.m3u")) {
          return {
            data: Buffer.from([
              "#EXTM3U",
              '#EXTINF:-1 tvg-id="bad" tvg-name="Bad DRM" group-title="Sports",Bad DRM',
              "#KODIPROP:inputstream.adaptive.license_type=clearkey",
              "#KODIPROP:inputstream.adaptive.license_key=bad:bad",
              "https://example.com/bad.mpd",
            ].join("\n")),
          };
        }
        const error = new Error("Not found");
        error.response = { status: 404 };
        throw error;
      },
    },
  };
  const invalidLink = (await getPosts({ providerContext: invalidDrmContext }))[0].link;
  await assert.rejects(
    getStream({ link: invalidLink, type: "movie", providerContext: invalidDrmContext }),
    /supported DRM/,
    "invalid DRM metadata must not leak out as an unprotected stream",
  );

  console.log("LiveTGTV Zenda-parity, logo, playlist, header, DRM, and backup tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
