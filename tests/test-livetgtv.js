const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const { catalog, genres, channels, parseChannelsApi } = require("../dist/livetgtv/catalog");
const {
  website,
  decodeSiteResponseNode,
  parseSitePlayerResponse,
  signedPlayerUrl,
} = require("../dist/livetgtv/catalog");

const CHANNELS_API = website + "/api/public/channels";
const SITE_ICON = "https://wsrv.nl/?url=https%3A%2F%2Flivetgtv.lovable.app%2Ffavicon.ico&w=512&h=512&fit=contain&output=png";
const keyId = "a".repeat(32);
const key = "b".repeat(32);
const cookie = "__hdnea__=st=1796212838~exp=1796234438~acl=/bpk-tv/Star_Plus_HD/WDVLive/*~hmac=test-signature";

const catalogueFixture = {
  count: 4,
  channels: [
    {
      id: "jo-1132",
      name: "Star Plus HD",
      category: "Entertainment",
      language: "Hindi",
      logo: "https://img.media.jio.com/tvpimages/79/39/301998_1753187047337_l_medium.jpg",
      tags: ["Hindi", "Entertainment"],
    },
    {
      id: "jo-165",
      name: "Zee Cinema HD",
      category: "Movies",
      language: "Hindi",
      logo: "https://img.media.jio.com/tvpimages/76/6/300330_1768289569650_l_medium.jpg",
      tags: ["Hindi", "Movies"],
    },
    {
      id: "ls-tu08p2",
      name: "SPORTS LIVE Vs SPORTS LIVE",
      category: "Live Sports",
      language: "Multi",
      logo: "https://livetgtv.lovable.app/api/public/ls-image/ls-tu08p2",
      tags: ["Multi", "Live Sports"],
    },
    {
      id: "jo-460",
      name: "Star Sports Select 1 HD",
      category: "Sports",
      language: "Hindi",
    },
  ],
};

const sitePlayerResponse = {
  t: 10, i: 0,
  p: {
    k: ["result", "error", "context"],
    v: [
      {
        t: 10, i: 1,
        p: {
          k: ["id", "name", "logo", "category", "urls", "cookie", "clearKeys", "backups", "epg"],
          v: [
            { t: 1, s: "jo-1132" },
            { t: 1, s: "Star Plus HD" },
            { t: 1, s: "https://img.media.jio.com/tvpimages/79/39/301998_1753187047337_l_medium.jpg" },
            { t: 1, s: "Entertainment" },
            { t: 9, i: 2, a: [{ t: 1, s: "https://jiotvpllive.cdn.jio.com/bpk-tv/Star_Plus_HD/WDVLive/index.mpd" }], o: 0 },
            { t: 1, s: cookie },
            {
              t: 10, i: 3, o: 0,
              p: { k: [keyId], v: [{ t: 1, s: key }] },
            },
            {
              t: 9, i: 4, o: 0,
              a: [{
                t: 10, i: 5, o: 0,
                p: {
                  k: ["label", "urls", "cookie", "clearKeys"],
                  v: [
                    { t: 1, s: "Backup 1" },
                    { t: 9, i: 6, o: 0, a: [{ t: 1, s: "https://backup.example.test/starplus.m3u8" }] },
                    { t: 1, s: cookie },
                    { t: 10, i: 7, o: 0, p: { k: [keyId], v: [{ t: 1, s: key }] } },
                  ],
                },
              }],
            },
            { t: 2, s: 0 },
          ],
        },
        o: 0,
      },
      { t: 2, s: 1 },
      { t: 11, i: 8, p: { k: [], v: [] }, o: 0 },
    ],
  },
  o: 0,
};

function makeContext(resolver) {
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
          assert.equal(config.timeout, 15000);
          assert.equal(config.responseType, "json");
          return resolver(url, config);
        },
      },
    },
  };
}

function absolute(url) {
  return new URL(url, website).toString();
}

function responseForPlayer(url, config) {
  const parsed = new URL(url, website);
  assert.equal(parsed.origin, website);
  assert.equal(parsed.pathname, new URL(CHANNELS_API + "/jo-1132").pathname);
  assert.equal(config.headers.Referer, website + "/watch/jo-1132");
  return { data: sitePlayerResponse };
}

(async () => {
  const parsedChannels = parseChannelsApi(catalogueFixture);
  assert.equal(parsedChannels.length, 4);
  assert.equal(parsedChannels[0].id, "jo-1132:star plus hd");
  assert.equal(parsedChannels[0].apiId, "jo-1132");
  assert.equal(parsedChannels[0].category, "Entertainment");
  assert.equal(parsedChannels[0].language, "Hindi");
  assert.deepEqual(parsedChannels[0].groups, ["Entertainment"]);
  assert.deepEqual(parsedChannels[0].tags, ["Hindi", "Entertainment"]);
  assert.equal(parsedChannels[3].image, "");

  const decoded = decodeSiteResponseNode(sitePlayerResponse);
  assert.equal(decoded.result.id, "jo-1132");
  assert.equal(decoded.result.name, "Star Plus HD");
  assert.equal(decoded.result.urls[0], "https://jiotvpllive.cdn.jio.com/bpk-tv/Star_Plus_HD/WDVLive/index.mpd");
  assert.equal(decoded.result.clearKeys[keyId], key);

  const directConfig = parseSitePlayerResponse({
    id: "sd-AndTV.in",
    name: "&TV",
    sources: ["https://streams.example.test/andtv.m3u8?sig=site"],
    drm: { type: "clearkey", keyId, key },
  });
  assert.equal(directConfig.id, "sd-AndTV.in");
  assert.deepEqual(directConfig.urls, ["https://streams.example.test/andtv.m3u8?sig=site"]);
  assert.deepEqual(directConfig.clearKeys, { [keyId]: key });

  const sonyRelativeConfig = parseSitePlayerResponse({
    id: "sl-sony-max-hd",
    name: "Sony MAX HD",
    urls: ["/api/public/v2/proxy?u=https%3A%2F%2Fcdn.example.test%2Fsony.m3u8%3Ftoken%3Dfresh&r=https%3A%2F%2Fwww.sonyliv.com%2F"],
    backups: [{ label: "Server 2", urls: ["/api/public/v2/proxy?u=https%3A%2F%2Fbackup.example.test%2Fsony.m3u8&r="] }],
  });
  assert.equal(sonyRelativeConfig.urls[0],
    website + "/api/public/v2/proxy?u=https%3A%2F%2Fcdn.example.test%2Fsony.m3u8%3Ftoken%3Dfresh&r=https%3A%2F%2Fwww.sonyliv.com%2F",
    "site-relative Sony proxy URLs must be resolved against the LiveTGTV origin");
  assert.equal(sonyRelativeConfig.backups[0].urls[0],
    website + "/api/public/v2/proxy?u=https%3A%2F%2Fbackup.example.test%2Fsony.m3u8&r=",
    "site-relative backup URLs must also be resolved against the LiveTGTV origin");

  const config = parseSitePlayerResponse(sitePlayerResponse);
  assert.equal(config.id, "jo-1132");
  assert.equal(config.urls.length, 1);
  assert.equal(config.backups.length, 1);
  assert.deepEqual(config.clearKeys, { [keyId]: key });
  assert.equal(signedPlayerUrl(config.urls[0], cookie), config.urls[0],
    "the API source URL must remain intact when a separate CDN cookie is supplied");
  assert.equal(signedPlayerUrl("https://cdn.example.test/live.mpd?token=already-signed", cookie),
    "https://cdn.example.test/live.mpd?token=already-signed",
    "signed query parameters must never be replaced by a cookie");
  assert.equal(signedPlayerUrl(config.urls[0], undefined), config.urls[0]);

  const context = makeContext(async (url, requestConfig) => {
    const parsed = new URL(url, website);
    if (parsed.pathname === "/api/public/channels") {
      const q = (parsed.searchParams.get("q") || "").toLowerCase();
      const category = parsed.searchParams.get("category");
      const language = (parsed.searchParams.get("lang") || "").toLowerCase();
      let items = catalogueFixture.channels;
      if (q) items = items.filter((channel) => channel.name.toLowerCase().includes(q));
      if (category) items = items.filter((channel) => channel.category === category);
      if (language) items = items.filter((channel) => channel.language.toLowerCase() === language);
      return { data: { ...catalogueFixture, count: items.length, channels: items } };
    }
    if (parsed.pathname === "/api/public/channels/jo-1132") {
      return responseForPlayer(url, requestConfig);
    }
    throw new Error("Unexpected request: " + url);
  });

  const posts = await getPosts({ filter: "all", page: 1, providerContext: context.context });
  assert.equal(posts.length, 4);
  assert.equal(posts[0].title, "Star Plus HD");
  assert.equal(posts[0].image, catalogueFixture.channels[0].logo);
  assert.equal(posts[0].tag, "Entertainment");
  assert.equal(posts[2].image.startsWith("https://wsrv.nl/"), true,
    "the TG TV SVG image route must be converted for Vega Desktop");
  assert.equal(posts[3].image, SITE_ICON, "missing artwork uses the official TG TV icon");

  assert.equal(Array.isArray(catalog), true, "Vega invokes catalog without providerContext");
  assert.equal(Array.isArray(genres), true, "Vega invokes genres without providerContext");
  assert.equal(catalog[0].title, "All Channels");
  assert.equal(catalog.some((item) => item.title === "Entertainment"), true);
  assert.equal(catalog.some((item) => item.title === "Live Sports"), true);
  assert.equal(genres.some((item) => item.title === "Hindi" && item.filter === "language:Hindi"), true);
  assert.equal((await getPosts({
    filter: "group:Movies",
    providerContext: context.context,
  }))[0].title, "Zee Cinema HD");
  assert.equal((await getPosts({
    filter: "language:Hindi",
    providerContext: context.context,
  })).length, 3);
  const searched = await getSearchPosts({
    searchQuery: "Star",
    providerContext: context.context,
  });
  assert.equal(searched.length, 2);
  assert.equal(searched[0].title, "Star Plus HD");
  assert.equal((await getSearchPosts({
    searchQuery: "zee",
    providerContext: context.context,
  }))[0].title, "Zee Cinema HD");

  const meta = await getMeta({ link: posts[0].link, providerContext: context.context });
  assert.equal(meta.title, "Star Plus HD");
  assert.equal(meta.image, posts[0].image);
  assert.deepEqual(JSON.parse(JSON.stringify(meta.tags)), ["Live TV", "Entertainment", "Hindi"]);

  const beforePlayback = context.calls.length;
  const streams = await getStream({
    link: posts[0].link,
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(context.calls.length, beforePlayback + 1);
  assert.equal(new URL(context.calls[beforePlayback].url, website).pathname, new URL(CHANNELS_API + "/jo-1132").pathname);
  assert.equal(streams.length, 2, "primary and iframe backup streams must be exposed");
  assert.equal(streams[0].type, "mpd");
  assert.equal(streams[0].link, config.urls[0], "playback must preserve the exact signed manifest URL returned by the site");
  assert.equal(streams[0].headers.Cookie, cookie);
  assert.equal(streams[0].headers.Referer, website + "/embed/jo-1132");
  assert.deepEqual(JSON.parse(JSON.stringify(streams[0].drm)), {
    type: "clearkey",
    clearKeys: { [keyId]: key },
  });
  assert.equal(streams[1].type, "m3u8");
  assert.equal(streams[1].server.startsWith("TG TV • Backup 1"), true);
  assert.equal(streams[1].link, "https://backup.example.test/starplus.m3u8", "backup signed URLs must also remain unchanged");

  // Direct public V1 sources are self-authenticating signed URLs. Do not attach
  // Origin/Referer headers: Vega routes header-bearing HLS streams via a proxy.
  const directContext = makeContext(async (url) => {
    const parsed = new URL(url, website);
    assert.equal(parsed.pathname, "/api/public/channels/sd-AndTV.in");
    return {
      data: {
        id: "sd-AndTV.in",
        name: "&TV",
        sources: ["https://streams.example.test/andtv.m3u8?sig=site"],
      },
    };
  });
  const directStreams = await getStream({
    link: "livetgtv://channel/sd-AndTV.in",
    type: "movie",
    providerContext: directContext.context,
  });
  assert.equal(directStreams.length, 1);
  assert.equal(directStreams[0].type, "m3u8");
  assert.equal(directStreams[0].link, "https://streams.example.test/andtv.m3u8?sig=site");
  assert.equal(directStreams[0].headers, undefined,
    "public HLS streams without a site cookie must be sent directly");
  assert.equal(directStreams[0].drm, undefined);

  // Sony MAX HD is listed in the V1 channel directory, but its details endpoint
  // returns metadata only. The website watch page resolves it through its
  // TanStack Start server function and supplies relative /api/public/v2/proxy URLs.
  const sonyPrimary = "/api/public/v2/proxy?u=https%3A%2F%2Fdishmt.slivcdn.com%2Fhls%2Flive%2F2011670%2FSonyMaxhd%2Fmaster.m3u8%3Fhdnea%3Dexp%3D1796310246~acl%3D%2F*~id%3D23512077892796928209225828071039~hmac%3De0bb8e397ba46dccfeb9d878ff71fae3090a1d3e2ad6602280263fe2992a97bf&r=https%3A%2F%2Fwww.sonyliv.com%2F";
  const sonyBackup = "/api/public/v2/proxy?u=https%3A%2F%2Fmini.allinonereborn.site%2Fsony-new%2Fplaylists%2Fsony_max_hd.m3u8&r=";
  const sonyContext = makeContext(async (url, requestConfig) => {
    const parsed = new URL(url, website);
    if (parsed.pathname === "/api/public/channels/sl-sony-max-hd") {
      return { data: {
        id: "sl-sony-max-hd",
        name: "Sony MAX HD",
        category: "Movies",
        logo: "https://jiotvimages.cdn.jio.com/dare_images/images/Sony_Max_HD.png",
        embed: website + "/embed/sl-sony-max-hd",
        watch: website + "/watch/sl-sony-max-hd",
      } };
    }
    if (parsed.pathname === "/_serverFn/211ba18c9fcbaf4e68e5bb262905070b60b7ed4ffe802d16fbbed00150f1c024") {
      assert.equal(requestConfig.headers["X-TSR-ServerFn"], "true",
        "the site's watch resolver requires the TanStack server-function header");
      assert.equal(requestConfig.headers.Referer, website + "/watch/sl-sony-max-hd");
      assert.equal(requestConfig.headers.Origin, website);
      const serialized = JSON.parse(parsed.searchParams.get("payload"));
      assert.equal(serialized.f, 127);
      assert.deepEqual(decodeSiteResponseNode(serialized.t), {
        data: { id: "sl-sony-max-hd" },
      }, "the watch resolver payload must match the official site client");
      return { data: {
        id: "sl-sony-max-hd",
        name: "Sony MAX HD",
        category: "Movies",
        urls: [sonyPrimary],
        cookie: "",
        backups: [{ label: "Server 2", urls: [sonyBackup], cookie: "" }],
      } };
    }
    throw new Error("Unexpected Sony resolver request: " + url);
  });
  const sonyStreams = await getStream({
    link: "livetgtv://channel/sl-sony-max-hd",
    type: "movie",
    providerContext: sonyContext.context,
  });
  assert.equal(sonyContext.calls.length, 2,
    "Sony MAX HD should fall back from metadata-only V1 detail to the site's watch resolver");
  assert.equal(new URL(sonyContext.calls[0].url, website).pathname,
    "/api/public/channels/sl-sony-max-hd");
  assert.equal(new URL(sonyContext.calls[1].url, website).pathname,
    "/_serverFn/211ba18c9fcbaf4e68e5bb262905070b60b7ed4ffe802d16fbbed00150f1c024");
  assert.equal(sonyStreams.length, 2, "Sony MAX HD should expose primary and backup site servers");
  assert.equal(sonyStreams[0].type, "m3u8");
  assert.equal(sonyStreams[0].link, website + sonyPrimary,
    "Sony MAX HD must pass the absolute LiveTGTV proxy URL to Vega");
  assert.equal(sonyStreams[1].type, "m3u8");
  assert.equal(sonyStreams[1].link, website + sonyBackup,
    "Sony MAX HD backup proxy URL must also be absolute");
  const expectedSonyHeaders = {
    Referer: website + "/embed/sl-sony-max-hd",
    Origin: website,
  };
  assert.deepEqual(sonyStreams[0].headers, expectedSonyHeaders,
    "Sony's site-owned relay must receive the same embed context as the official iframe");
  assert.deepEqual(sonyStreams[1].headers, expectedSonyHeaders,
    "the backup site-owned relay must also retain the embed request context");

  const downloadStreams = await getStream({
    link: posts[0].link,
    type: "movie",
    providerContext: context.context,
    isDownload: true,
  });
  assert.equal(downloadStreams.length, 0, "ClearKey iframe streams are not exposed as downloads");

  const channelCalls = context.calls.filter((entry) => absolute(entry.url) === CHANNELS_API);
  assert.equal(channelCalls.length, 1, "the site directory should be cached");
  assert.equal(context.calls.some((entry) => entry.url.includes(".m3u")), false,
    "no M3U playlist endpoint may be called for catalogue or playback");
  assert.equal(context.calls.some((entry) => absolute(entry.url).includes("/_serverFn/")), false,
    "playback must use the documented public channel details API");
  assert.equal(context.calls.some((entry) => new URL(entry.url, website).searchParams.get("q") === "star"), true,
    "search must use the website's q endpoint");
  assert.equal(context.calls.some((entry) => new URL(entry.url, website).searchParams.get("category") === "Movies"), true,
    "category browsing must use the website category endpoint");
  assert.equal(context.calls.some((entry) => new URL(entry.url, website).searchParams.get("lang") === "hindi"), true,
    "language browsing must use the website language endpoint");

  const emptyContext = makeContext(async (url) => {
    if (url === CHANNELS_API) return { data: { channels: [] } };
    throw new Error("Unexpected request: " + url);
  });
  await assert.rejects(
    channels(emptyContext.context),
    /site channel directory returned no valid channels/,
  );

  console.log("LiveTGTV site catalogue, official logos, Sony MAX watch-resolver fallback, relative proxy URLs, signed URLs, ClearKey, direct HLS and backup-server tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
