const assert = require("node:assert/strict");
const { parsePlaylist, playlistUrl } = require("../dist/livetgtv/channels");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const { catalog, genres } = require("../dist/livetgtv/catalog");

const playlist = `#EXTM3U
#EXTINF:-1 tvg-id="star.select1" tvg-name="Star Sports Select 1 HD" tvg-logo="https://logos.example/star.png" group-title="Sports" tvg-language="Hindi",Star Sports Select 1 HD
https://cdn.example/live/star/index.m3u8?token=abc
#EXTINF:-1 tvg-id="cnbc.prime" tvg-logo="https://logos.example/cnbc.png" group-title="News" tvg-language="English",CNBC TV18 Prime
https://cdn.example/live/cnbc/stream.mpd
#EXTINF:-1 group-title="Entertainment",Colors HD
https://cdn.example/live/colors/live.m3u8
`;

function makeContext() {
  const calls = [];
  return { calls, context: {
    commonHeaders: {},
    axios: { get: async (url, config = {}) => {
      calls.push({ url, config });
      assert.equal(url, playlistUrl);
      assert.equal(config.responseType, "text");
      return { data: playlist };
    } },
  } };
}

(async () => {
  const parsed = parsePlaylist(playlist);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].title, "Star Sports Select 1 HD");
  assert.equal(parsed[0].image, "https://logos.example/star.png");
  assert.equal(parsed[0].category, "Sports");
  assert.equal(parsed[0].url, "https://cdn.example/live/star/index.m3u8?token=abc");

  const mock = makeContext();
  const posts = await getPosts({ filter: "all", page: 1, providerContext: mock.context });
  assert.equal(posts.length, 3);
  assert.equal(posts[0].title, "Star Sports Select 1 HD");
  assert.equal(posts[0].image, "https://logos.example/star.png");
  assert.equal(posts[0].tag, "Sports");
  assert.equal(posts[0].cornerTag, "LIVE");

  const sports = await getPosts({ filter: "category:Sports", providerContext: mock.context });
  assert.deepEqual(sports.map((item) => item.title), ["Star Sports Select 1 HD"]);
  const hindi = await getPosts({ filter: "language:Hindi", providerContext: mock.context });
  assert.deepEqual(hindi.map((item) => item.title), ["Star Sports Select 1 HD"]);
  const search = await getSearchPosts({ searchQuery: "cnbc", providerContext: mock.context });
  assert.equal(search[0].title, "CNBC TV18 Prime");

  const home = await catalog({ providerContext: mock.context });
  assert.deepEqual(home.map((item) => item.title), ["All Channels", "Entertainment", "News", "Sports"]);
  const languageCatalog = await genres({ providerContext: mock.context });
  assert.deepEqual(languageCatalog.map((item) => item.title), ["English", "Hindi"]);

  const meta = await getMeta({ link: posts[0].link, providerContext: mock.context });
  assert.equal(meta.title, "Star Sports Select 1 HD");
  assert.equal(meta.image, posts[0].image);
  assert.equal(meta.poster, posts[0].image);
  assert.equal(meta.linkList[0].directLinks.length, 3);
  assert.equal(meta.linkList[0].directLinks[0].link, posts[0].link);

  const streams = await getStream({ link: posts[0].link, type: "movie", providerContext: mock.context });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].link, "https://cdn.example/live/star/index.m3u8?token=abc");
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].server, "TG Hub • Star Sports Select 1 HD");
  assert.equal(mock.calls.every((call) => call.url === playlistUrl), true);
  console.log("LiveTGTV TG Hub M3U parsing, logos, categories, search, channel selector and direct stream tests passed.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
