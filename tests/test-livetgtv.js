const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const {
  catalog,
  genres,
  parseChannelsApi,
  parseChannelDirectory,
  parseSitePlayerResponse,
  signedPlayerUrl,
  website,
} = require("../dist/livetgtv/catalog");

const keyId = "a".repeat(32);
const key = "b".repeat(32);
const channelFixture = {
  count: 5,
  categories: ["Entertainment", "Movies", "Live Sports"],
  languages: ["English", "Hindi", "Multi"],
  channels: [
    {
      id: "sl-sony-hd",
      name: "SET HD",
      category: "Entertainment",
      language: "Hindi",
      logo: "https://jiotvimages.cdn.jio.com/dare_images/images/Sony_HD.png",
      tags: ["Hindi", "Entertainment"],
      embed: "https://livetgtv.lovable.app/embed/sl-sony-hd",
      watch: "https://livetgtv.lovable.app/watch/sl-sony-hd",
    },
    {
      id: "sd-AndTV.in",
      name: "&TV",
      category: "Movies",
      language: "Hindi",
      logo: "https://xstream.example.test/andtv.png",
      tags: ["Hindi", "Movies"],
      embed: "https://livetgtv.lovable.app/embed/sd-AndTV.in",
      watch: "https://livetgtv.lovable.app/watch/sd-AndTV.in",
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
      id: "sd-NoLogo.in",
      name: "Test Channel",
      category: "Entertainment",
      language: "English",
      tags: ["English", "Entertainment"],
    },
    {
      id: "sd-ZeeNews.in",
      name: "Zee News",
      category: "Movies",
      language: "Hindi",
      logo: "https://logos.example.test/zeenews.png",
      tags: ["Hindi", "Movies"],
    },
  ],
};
const streamFixture = {
  id: "sd-AndTV.in",
  name: "&TV",
  category: "Movies",
  sources: ["https://streams.example.test/andtv/index.m3u8?token=site-signed"],
  drm: { type: "clearkey", keyId, key },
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
          assert.equal(config.responseType, "json");
          assert.ok(config.timeout >= 15000);
          return resolver(url, config);
        },
      },
    },
  };
}

function fixtureResponse(url) {
  const parsed = new URL(url, website);
  if (parsed.pathname === "/api/public/channels") {
    let list = channelFixture.channels;
    const q = (parsed.searchParams.get("q") || "").toLowerCase();
    const category = parsed.searchParams.get("category");
    const lang = (parsed.searchParams.get("lang") || "").toLowerCase();
    if (q) list = list.filter((channel) => channel.name.toLowerCase().includes(q));
    if (category) list = list.filter((channel) => channel.category === category);
    if (lang) list = list.filter((channel) => channel.language.toLowerCase() === lang);
    return { data: { ...channelFixture, count: list.length, channels: list } };
  }
  if (parsed.pathname === "/api/public/channels/sd-AndTV.in") return { data: streamFixture };
  throw new Error("Unexpected site request: " + url);
}

(async () => {
  const parsed = parseChannelsApi(channelFixture);
  assert.equal(parsed.length, 5);
  assert.equal(parsed[0].id, "sl-sony-hd");
  assert.equal(parsed[0].apiId, "sl-sony-hd");
  assert.equal(parsed[0].language, "Hindi");
  assert.equal(parsed[1].id, "sd-AndTV.in");
  assert.equal(parsed[2].image, "https://livetgtv.lovable.app/api/public/ls-image/ls-tu08p2");
  assert.equal(parsed[3].image, "");

  const directory = parseChannelDirectory(channelFixture);
  assert.deepEqual(directory.categories, ["Entertainment", "Live Sports", "Movies"]);
  assert.deepEqual(directory.languages, ["English", "Hindi", "Multi"]);
  assert.equal(directory.count, 5);

  const siteConfig = parseSitePlayerResponse(streamFixture);
  assert.equal(siteConfig.id, "sd-AndTV.in");
  assert.deepEqual(siteConfig.urls, streamFixture.sources);
  assert.deepEqual(siteConfig.clearKeys, { [keyId]: key });
  assert.equal(signedPlayerUrl(streamFixture.sources[0]), streamFixture.sources[0]);
  assert.throws(
    () => parseSitePlayerResponse({ id: "sl-sony-max-hd", name: "Sony MAX HD" }),
    /no playable source on the site/,
  );

  const { context, calls } = makeContext(fixtureResponse);
  const posts = await getPosts({ filter: "v1:all", page: 1, providerContext: context });
  assert.equal(posts.length, 5);
  assert.equal(posts[0].title, "SET HD");
  assert.equal(posts[0].link, "livetgtv://channel/sl-sony-hd");
  assert.equal(posts[0].image, channelFixture.channels[0].logo);
  assert.equal(posts[0].tag, "Entertainment");

  const categories = await catalog({ providerContext: context });
  assert.deepEqual(categories.map((item) => item.title), [
    "All Channels", "Entertainment", "Live Sports", "Movies",
  ]);
  const languages = await genres({ providerContext: context });
  assert.deepEqual(languages.map((item) => item.filter), [
    "v1:language:English", "v1:language:Hindi", "v1:language:Multi",
  ]);

  assert.equal((await getPosts({
    filter: "v1:category:Movies",
    providerContext: context,
  }))[0].title, "&TV");
  assert.equal((await getPosts({
    filter: "v1:language:Hindi",
    providerContext: context,
  })).length, 3);

  const search = await getSearchPosts({
    searchQuery: "zee",
    page: 1,
    providerContext: context,
  });
  assert.equal(search.length, 1);
  assert.equal(search[0].title, "Zee News");
  assert.equal(new URL(calls.find((call) => new URL(call.url).searchParams.has("q")).url).searchParams.get("q"), "zee");

  const meta = await getMeta({ link: posts[1].link, providerContext: context });
  assert.equal(meta.title, "&TV");
  assert.equal(meta.image, posts[1].image);
  assert.deepEqual(JSON.parse(JSON.stringify(meta.tags)), ["Live TV", "Movies", "Hindi"]);

  const streams = await getStream({
    link: posts[1].link,
    type: "movie",
    providerContext: context,
  });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].link, streamFixture.sources[0]);
  assert.equal(streams[0].headers.Referer, website + "/embed/sd-AndTV.in");
  assert.deepEqual(JSON.parse(JSON.stringify(streams[0].drm)), {
    type: "clearkey",
    clearKeys: { [keyId]: key },
  });

  const noSource = makeContext(async (url) => {
    if (new URL(url).pathname === "/api/public/channels/sl-sony-max-hd") {
      return { data: { id: "sl-sony-max-hd", name: "Sony MAX HD" } };
    }
    throw new Error("Unexpected request: " + url);
  });
  await assert.rejects(
    getStream({
      link: "livetgtv://channel/sl-sony-max-hd",
      type: "movie",
      providerContext: noSource.context,
    }),
    /no playable source on the site/,
  );

  assert.equal(calls.some((call) => call.url.includes(".m3u")), false,
    "the provider must never request or parse a playlist");
  assert.equal(calls.some((call) => call.url.includes("/_serverFn/")), false,
    "playback must use the public channel details API, not the old private server function");
  assert.equal(calls.some((call) => new URL(call.url).searchParams.get("q") === "zee"), true);
  assert.equal(calls.some((call) => new URL(call.url).searchParams.get("category") === "Movies"), true);
  assert.equal(calls.some((call) => new URL(call.url).searchParams.get("lang") === "hindi"), true);
  console.log("LiveTGTV V1 site catalogue, official logos, search, category/language browsing, public stream API and ClearKey tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
