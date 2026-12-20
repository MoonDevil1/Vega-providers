const assert = require("node:assert/strict");
const { catalog } = require("../dist/livetgtv2/catalog.js");
const { getPosts, getSearchPosts } = require("../dist/livetgtv2/posts.js");
const { getMeta } = require("../dist/livetgtv2/meta.js");
const { getEpisodes } = require("../dist/livetgtv2/episodes.js");
const { getStream } = require("../dist/livetgtv2/stream.js");
const {
  PLAYLIST_URL_SETTING_KEY,
  SITE_METADATA_PLAYLIST,
  channelId,
  parsePlaylistMetadata,
  parsePlaylistStreams,
} = require("../dist/livetgtv2/posts.js");

const userPlaylistUrl = "https://user.example/my-own-playlist.m3u";
const websitePlaylist = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="movie.1" tvg-name="Movie Channel" tvg-logo="https://logos.site.example/movie.png" group-title="Movies",Movie Channel',
  "https://metadata-only.example/ignored-movie.m3u8",
  '#EXTINF:-1 tvg-id="kids.1" tvg-name="Kids Channel" tvg-logo="https://logos.site.example/kids.png" group-title="Kids",Kids Channel',
  "https://metadata-only.example/ignored-kids.m3u8",
].join("\n");
const userPlaylist = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="movie.1" tvg-name="Movie Channel" tvg-logo="https://logos.user.example/movie.png" group-title="Movies",Movie Channel',
  '#EXTHTTP:{"User-Agent":"PlaylistAgent/1.0","Referer":"https://provider.example/watch","Cookie":"session=test-cookie"}',
  "https://media.user.example/movie/index.m3u8",
  '#EXTINF:-1 tvg-id="kids.1" tvg-name="Kids Channel" group-title="Kids",Kids Channel',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=0123456789abcdef0123456789abcdef:abcdef0123456789abcdef0123456789",
  "#EXTVLCOPT:http-user-agent=KidsAgent/2.0",
  "https://media.user.example/kids/index.m3u8",
  '#EXTINF:-1 tvg-id="sport.1" tvg-name="Sports Channel" group-title="Sports",Sports Channel',
  "https://media.user.example/sports/index.m3u8",
].join("\n");

function makeContext() {
  const calls = [];
  const values = new Map([[PLAYLIST_URL_SETTING_KEY, userPlaylistUrl]]);
  const kvStore = {
    get: async (key) => values.get(key),
    set: async (key, value) => values.set(key, value),
    delete: async (key) => values.delete(key),
  };
  const axios = {
    get: async (url, config = {}) => {
      calls.push({ url, config });
      const source = url === SITE_METADATA_PLAYLIST ? websitePlaylist : userPlaylist;
      const bytes = new TextEncoder().encode(source);
      const range = config.headers?.Range;
      if (range) {
        const match = /^bytes=(\d+)-(\d+)$/.exec(range);
        assert.ok(match, "Desktop requests should use valid byte ranges");
        const start = Number(match[1]);
        const end = Math.min(Number(match[2]), bytes.length - 1);
        if (bytes.length > 1024 * 1024) {
          const chunk = bytes.slice(start, end + 1);
          return {
            status: 206,
            data: chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength),
            headers: { "content-range": "bytes " + start + "-" + end + "/" + bytes.length },
          };
        }
      }
      return { status: 200, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), headers: { "content-length": String(bytes.length) } };
    },
  };
  return { calls, context: { axios, commonHeaders: {}, kvStore } };
}

(async () => {
  assert.deepEqual(await catalog(), [
    { title: "Movies", filter: "category:Movies" },
    { title: "Kids", filter: "category:Kids" },
  ], "LiveTGTV2 should expose only the first two test shelves");

  const metadata = parsePlaylistMetadata(websitePlaylist, SITE_METADATA_PLAYLIST);
  assert.equal(metadata.length, 2);
  assert.equal(metadata[0].id, "id:movie.1");
  assert.equal(metadata[0].logo, "https://logos.site.example/movie.png");

  const directStreams = parsePlaylistStreams(userPlaylist, userPlaylistUrl, "id:movie.1");
  assert.equal(directStreams.length, 1);
  assert.equal(directStreams[0].url, "https://media.user.example/movie/index.m3u8");
  assert.equal(directStreams[0].headers["User-Agent"], "PlaylistAgent/1.0");
  assert.equal(directStreams[0].headers.Referer, "https://provider.example/watch");
  assert.equal(directStreams[0].headers.Cookie, "session=test-cookie");

  const mock = makeContext();
  const movies = await getPosts({ filter: "category:Movies", page: 1, providerContext: mock.context });
  assert.equal(movies.length, 1);
  assert.equal(movies[0].title, "Movie Channel");
  assert.equal(movies[0].image, "https://logos.site.example/movie.png",
    "the Lovable catalogue supplies artwork while the user's playlist supplies playback");
  assert.ok(movies[0].link.startsWith("livetgtv2://channel/"));
  assert.equal(channelId(movies[0].link), "id:movie.1");

  const kids = await getPosts({ filter: "category:Kids", page: 1, providerContext: mock.context });
  assert.equal(kids.length, 1);
  assert.equal(kids[0].image, "https://logos.site.example/kids.png");

  const search = await getSearchPosts({ searchQuery: "Movie", providerContext: mock.context });
  assert.equal(search[0].title, "Movie Channel");

  const info = await getMeta({ link: movies[0].link, providerContext: mock.context });
  assert.equal(info.title, "Movie Channel");
  assert.equal(info.image, "https://logos.site.example/movie.png");
  assert.ok(info.linkList.some((item) => item.title === "Kids"));

  const episodes = await getEpisodes({
    url: "livetgtv2-channels|Movies|" + encodeURIComponent("id:movie.1"),
    providerContext: mock.context,
  });
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].title, "Movie Channel");

  const streams = await getStream({ link: movies[0].link, type: "series", providerContext: mock.context });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].link, "https://media.user.example/movie/index.m3u8");
  assert.equal(streams[0].headers["User-Agent"], "PlaylistAgent/1.0");
  assert.equal(streams[0].headers.Cookie, "session=test-cookie");
  const kidsStreams = await getStream({ link: kids[0].link, type: "series", providerContext: mock.context });
  assert.equal(kidsStreams[0].type, "mpd", "manifest hints from the user's M3U should be retained");
  assert.equal(kidsStreams[0].headers["User-Agent"], "KidsAgent/2.0");
  assert.deepEqual(kidsStreams[0].drm, {
    type: "clearkey",
    clearKeys: { "0123456789abcdef0123456789abcdef": "abcdef0123456789abcdef0123456789" },
  });
  assert.ok(mock.calls.some((call) => call.url === SITE_METADATA_PLAYLIST));
  assert.ok(mock.calls.some((call) => call.url === userPlaylistUrl));

  const cachedCalls = mock.calls.length;
  await getPosts({ filter: "category:Movies", page: 1, providerContext: mock.context });
  assert.equal(mock.calls.length, cachedCalls,
    "the compact channel index should persist between Desktop's separate provider worker calls");

  const paginationBody = "#EXTM3U\n" + Array.from({ length: 12 }, (_value, index) =>
    '#EXTINF:-1 tvg-id="movie.page.' + index + '" group-title="Movies",Movie Page ' + (index + 1) +
    "\nhttps://media.user.example/movie/page-" + index + ".m3u8",
  ).join("\n");
  const paginationValues = new Map([[PLAYLIST_URL_SETTING_KEY, "https://user.example/pagination.m3u"]]);
  const paginationContext = {
    commonHeaders: {},
    kvStore: {
      get: async (key) => paginationValues.get(key),
      set: async (key, value) => paginationValues.set(key, value),
    },
    axios: {
      get: async (url) => {
        const body = url === SITE_METADATA_PLAYLIST ? websitePlaylist : paginationBody;
        const bytes = new TextEncoder().encode(body);
        return { status: 200, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
      },
    },
  };
  const firstTen = await getPosts({ filter: "category:Movies", page: 1, providerContext: paginationContext });
  const nextTwo = await getPosts({ filter: "category:Movies", page: 2, providerContext: paginationContext });
  assert.equal(firstTen.length, 10, "Windows cards should be returned in batches of ten");
  assert.equal(nextTwo.length, 2, "the next page should return only the remaining two channels");

  const invalidContext = {
    commonHeaders: {},
    axios: { get: async () => ({ status: 200, data: new TextEncoder().encode("#EXTM3U\n").buffer }) },
    kvStore: { get: async () => "", set: async () => undefined },
  };
  await assert.rejects(
    getPosts({ filter: "category:Movies", providerContext: invalidContext }),
    /add your own M3U playlist URL/,
  );

  // Force the playlist past the 1 MiB range boundary.
  const largeUrl = "https://user.example/large.m3u";
  const largeBody = "#EXTM3U\n#" + "x".repeat(1024 * 1024 + 100) +
    '\n#EXTINF:-1 tvg-id="movie.large" group-title="Movies",Large Movie\nhttps://media.example/large.m3u8\n';
  const rangeContext = {
    commonHeaders: {},
    kvStore: {
      get: async (key) => key === PLAYLIST_URL_SETTING_KEY ? largeUrl : undefined,
      set: async () => undefined,
    },
    axios: {
      get: async (url, config = {}) => {
        const body = url === SITE_METADATA_PLAYLIST ? websitePlaylist : largeBody;
        const bytes = new TextEncoder().encode(body);
        const match = /^bytes=(\d+)-(\d+)$/.exec(config.headers?.Range || "");
        if (!match) return { status: 200, data: bytes.buffer };
        const start = Number(match[1]);
        const end = Math.min(Number(match[2]), bytes.length - 1);
        const chunk = bytes.slice(start, end + 1);
        return {
          status: 206,
          data: chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength),
          headers: { "content-range": "bytes " + start + "-" + end + "/" + bytes.length },
        };
      },
    },
  };
  const largePosts = await getPosts({ filter: "category:Movies", providerContext: rangeContext });
  assert.equal(largePosts[0].title, "Large Movie",
    "range-based reading should parse playlists larger than one Desktop response chunk");

  console.log("LiveTGTV2 tests passed: website-only logos, user-playlist streams, Movies/Kids filtering, ten-item paging, persistent metadata cache, stream headers, and chunked Windows playlist scanning.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
