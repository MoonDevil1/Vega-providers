const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const { catalog, genres } = require("../dist/livetgtv/catalog");
const channelsUrl = "https://livetgtv.lovable.app/api/public/channels";
const channelLink = (id) => "livetgtv://channel/" + encodeURIComponent(id);

const drm = { type: "clearkey", keyId: "a".repeat(32), key: "b".repeat(32) };
const list = {
  count: 3,
  categories: ["News", "Sports"],
  languages: ["English", "Hindi"],
  channels: [
    { id: "143", name: "CNBC TV18 Prime", category: "News", language: "English", logo: "https://livetgtv.lovable.app/logos/cnbc.png", tags: ["English", "News"], status: "LIVE" },
    { id: "144", name: "Colors HD", category: "Entertainment", language: "Hindi", logo: "https://livetgtv.lovable.app/logos/colors.png", tags: ["Hindi"], status: "LIVE" },
    { id: "fc-4251072", name: "Sharjah Warriorz", category: "Sports", language: "English", logo: "https://www.fancode.com/logo.png", tags: ["English", "Sports"], status: "LIVE" }
  ]
};

function makeContext() {
  const calls = [];
  return {
    calls,
    context: {
      commonHeaders: {},
      axios: {
        get: async (url, config = {}) => {
          calls.push({ url, config });
          assert.equal(config.responseType, "json");
          if (url === channelsUrl) return { data: list };
          if (url === channelsUrl + "/143") return {
            data: { id: "143", name: "CNBC TV18 Prime", category: "News",
              sources: ["https://cdn.example.test/cnbc/index.mpd?token=fresh"], drm }
          };
          if (url === channelsUrl + "/144") return {
            data: { id: "144", name: "Colors HD", sources: ["https://cdn.example.test/colors/live.m3u8"] }
          };
          throw new Error("Unexpected website API request: " + url);
        }
      }
    }
  };
}

(async () => {
  const mock = makeContext();
  const posts = await getPosts({ filter: "all", page: 1, providerContext: mock.context });
  assert.equal(posts.length, 3);
  assert.equal(posts[0].title, "CNBC TV18 Prime");
  assert.equal(posts[0].image, "https://livetgtv.lovable.app/logos/cnbc.png");
  assert.equal(posts[0].link, channelLink("143"));
  assert.equal(posts[0].tag, "News");
  assert.equal(posts[0].cornerTag, "LIVE");

  const news = await getPosts({ filter: "category:News", providerContext: mock.context });
  assert.deepEqual(news.map((item) => item.title), ["CNBC TV18 Prime"]);
  const hindi = await getPosts({ filter: "language:Hindi", providerContext: mock.context });
  assert.deepEqual(hindi.map((item) => item.title), ["Colors HD"]);
  const search = await getSearchPosts({ searchQuery: "warriorz", providerContext: mock.context });
  assert.equal(search[0].title, "Sharjah Warriorz");

  const home = await catalog({ providerContext: mock.context });
  assert.deepEqual(home.map((item) => item.title), ["All Channels", "News", "Sports"]);
  const languageCatalog = await genres({ providerContext: mock.context });
  assert.deepEqual(languageCatalog.map((item) => item.title), ["English", "Hindi"]);

  const meta = await getMeta({ link: posts[0].link, providerContext: mock.context });
  assert.equal(meta.title, "CNBC TV18 Prime");
  assert.equal(meta.image, posts[0].image);
  assert.equal(meta.poster, posts[0].image);
  assert.equal(meta.webUrl, "https://livetgtv.lovable.app/watch/143");
  assert.equal(meta.type, "series");
  assert.equal(meta.linkList[0].directLinks.length, 3);
  assert.equal(meta.linkList[0].directLinks[0].link, posts[0].link);
  assert.equal(meta.linkList[0].directLinks[2].image, posts[2].image);

  const streams = await getStream({ link: posts[0].link, type: "movie", providerContext: mock.context });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].link, "https://cdn.example.test/cnbc/index.mpd?token=fresh");
  assert.equal(streams[0].type, "mpd");
  assert.deepEqual(JSON.parse(JSON.stringify(streams[0].drm)), {
    type: "clearkey", clearKeys: { ["a".repeat(32)]: "b".repeat(32) }
  });
  const clear = await getStream({ link: channelLink("144"), type: "movie", providerContext: mock.context });
  assert.equal(clear[0].type, "m3u8");
  assert.equal(clear[0].drm, undefined);

  assert.equal(mock.calls.some((call) => call.url.includes("playlist.m3u")), false);
  assert.equal(mock.calls.every((call) => call.url.startsWith("https://livetgtv.lovable.app/api/public/channels")), true);
  console.log("LiveTGTV website-only catalogue, logos, categories, search, channel picker, signed streams and ClearKey tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
