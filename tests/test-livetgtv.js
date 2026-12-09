const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const publicChannelsUrl = "https://livetgtv.lovable.app/api/public/channels";
const publicChannelUrl = (id) => publicChannelsUrl + "/" + encodeURIComponent(id);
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
  '#EXTINF:-1 tvg-id="476" tvg-name="Sony Max HD" tvg-logo="https://cdn.example.test/logos/Sony_MAX.png" group-title="Movies", Sony Max HD',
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
  // Same channel name, different tvg-id and source record: this is provider 2,
  // not a second channel tile.
  '#EXTINF:-1 tvg-id="166" tvg-name="Zee Cinema HD" tvg-logo="https://backup.example.test/logos/zee.png" group-title="Movies", Zee Cinema HD',
  "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
  "#KODIPROP:inputstream.adaptive.license_type=clearkey",
  "#KODIPROP:inputstream.adaptive.license_key=" + keyId + ":" + key,
  "#EXTVLCOPT:http-user-agent=Vega Backup Player/1.0",
  '#EXTHTTP:{"cookie":"session=zee-backup"}',
  "https://backup.example.test/zee/index.mpd",
  '#EXTINF:-1 tvg-id="173" tvg-name="Aaj Tak" tvg-logo="https://cdn.example.test/logos/aajtak.png" group-title="News", Aaj Tak',
  "#EXTVLCOPT:http-user-agent=Vega Test Player/1.0",
  '#EXTHTTP:{"cookie":"session=aajtak"}',
  "https://cdn.example.test/aajtak/live.m3u8?token=live",
  '#EXTINF:-1 tvg-id="460" tvg-name="Star Sports Select 1 Hindi" tvg-logo="https://cdn.example.test/logos/star-select.png" group-title="Sports", Star Sports Select 1 Hindi',
  "https://cdn.example.test/star-select/live.m3u8",
  ""
].join("\n");

function makeContext() {
  const calls = [];
  const store = new Map();
  const officialKeyId = "c".repeat(32);
  const officialKey = "d".repeat(32);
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
          if (url === playlistUrl) {
            assert.equal(config.timeout, 20000);
            assert.equal(config.responseType, "text");
            return { data: playlistFixture };
          }
          if (url === publicChannelsUrl) {
            assert.equal(config.timeout, 15000);
            assert.equal(config.responseType, "json");
            return {
              data: {
                count: 2,
                channels: [
                  {
                    id: "sl-sony-max-hd",
                    name: "Sony MAX",
                    logo: "https://images.example.test/logos/Sony_MAX_HD.png",
                  },
                  {
                    id: "sl-zee-cinema-hd",
                    name: "Zee Cinema HD",
                    logo: "/api/public/ls-image/zee-cinema-hd",
                  },
                  {
                    id: "jo-460",
                    name: "Star Sports Select 1 HD",
                    logo: "https://img.media.jio.com/tvpimages/96/65/302113_1753203781039_l_medium.jpg",
                  },
                ],
              },
            };
          }
          if (url.startsWith(publicChannelsUrl + "/")) {
            assert.equal(config.timeout, 12000);
            assert.equal(config.responseType, "json");
            const id = decodeURIComponent(url.slice((publicChannelsUrl + "/").length));
            if (id === "476") {
              return {
                data: {
                  id,
                  name: "Sony MAX HD",
                  category: "Movies",
                  sources: ["https://official.example.test/sony/index.mpd?token=api"],
                  drm: {
                    type: "clearkey",
                    keyId: officialKeyId,
                    key: officialKey,
                  },
                },
              };
            }
            if (id === "165") {
              return {
                data: {
                  id,
                  name: "Zee Cinema HD",
                  sources: ["https://official.example.test/zee/index.mpd?token=api"],
                  drm: { type: "clearkey", clearKeys: { [keyId]: key } },
                },
              };
            }
            return { data: { id, sources: [] } };
          }
          throw new Error("Unexpected LiveTGTV request: " + url);
        },
      },
    },
  };
}

(async () => {
  const parsed = parsePlaylist(playlistFixture);
  assert.equal(parsed.length, 4, "alternate provider records must not create duplicate channel tiles");
  assert.equal(parsed[0].tvgId, "476");
  assert.deepEqual(parsed[0].tvgIds, ["476"]);
  assert.equal(parsed[0].title, "Sony Max HD");
  assert.equal(parsed[0].image, "https://cdn.example.test/logos/Sony_MAX.png");
  assert.equal(parsed[0].category, "Movies");
  assert.equal(parsed[0].sources.length, 2, "multiple URLs inside one M3U entry must be retained");
  assert.equal(parsed[0].sources[0].type, "mpd");
  assert.equal(parsed[0].sources[0].headers["User-Agent"], "Vega Test Player/1.0");
  assert.equal(parsed[0].sources[0].headers.Cookie, "session=sony; token=playlist-cookie");
  assert.deepEqual(JSON.parse(JSON.stringify(parsed[0].sources[0].drm)), {
    type: "clearkey",
    clearKeys: { [keyId]: key },
  });

  assert.equal(parsed[1].title, "Zee Cinema HD");
  assert.deepEqual(parsed[1].tvgIds, ["165", "166"]);
  assert.equal(parsed[1].sources.length, 2, "separate same-name playlist records must become provider choices");
  assert.equal(parsed[1].sources[1].headers.Cookie, "session=zee-backup");
  assert.equal(parsed[1].sources[1].drm.type, "clearkey");

  assert.equal(parsed[2].sources[0].type, "m3u8");
  assert.equal(parsed[2].sources[0].drm, undefined);
  assert.throws(() => parsePlaylist("#EXTM3U\n# no channels"), /no valid channel entries/);

  // A real-world-sized fixture guards against accidentally truncating the
  // 1,200+ channel playlist and verifies cross-record provider grouping.
  const largeFixture = ["#EXTM3U"];
  for (let index = 0; index < 1209; index++) {
    const channelIndex = index < 1206 ? index : index - 1206;
    const name = "Channel " + (channelIndex + 1);
    largeFixture.push(
      '#EXTINF:-1 tvg-id="' + (5000 + index) + '" tvg-name="' + name +
        '" tvg-logo="https://cdn.example.test/' + channelIndex + '.png" group-title="Entertainment", ' + name,
      "#KODIPROP:inputstream.adaptive.manifest_type=mpd",
      "https://provider" + (index + 1) + ".example.test/channel.mpd"
    );
  }
  const largeParsed = parsePlaylist(largeFixture.join("\n"));
  assert.equal(largeParsed.length, 1206, "all 1,209 records should parse into 1,206 unique channels");
  assert.equal(largeParsed[0].sources.length, 2);
  assert.equal(largeParsed[1].sources.length, 2);
  assert.equal(largeParsed[2].sources.length, 2);

  const context = makeContext();
  const posts = await getPosts({
    filter: "all",
    page: 1,
    providerContext: context.context,
  });
  assert.equal(posts.length, 4);
  assert.equal(posts[0].title, "Sony Max HD");
  assert.equal(posts[0].image,
    "https://images.example.test/logos/Sony_MAX_HD.png",
    "use the exact logo URL from the LiveTGTV website catalogue");
  assert.equal(posts[1].image,
    "https://livetgtv.lovable.app/api/public/ls-image/zee-cinema-hd",
    "resolve website-relative channel artwork and preserve the site's exact image URL");
  assert.equal(posts[2].image,
    "https://raw.githubusercontent.com/MoonDevil1/Vega-providers/main/assets/livetgtv/channel.svg",
    "channels without website artwork must use the neutral fallback, never the M3U logo");
  assert.equal(posts[3].title, "Star Sports Select 1 Hindi");
  assert.equal(posts[3].image,
    "https://img.media.jio.com/tvpimages/96/65/302113_1753203781039_l_medium.jpg",
    "match the site's jo-460 logo using the M3U numeric tvg-id when channel names differ");
  assert.equal(posts[0].tag, "Movies");
  assert.equal(posts[0].cornerTag, "LIVE");
  assert.equal(context.calls.filter((entry) => entry.url === playlistUrl).length, 1,
    "the M3U channel catalogue should be cached briefly");
  assert.equal(context.calls.filter((entry) => entry.url === publicChannelsUrl).length, 1,
    "the official artwork catalogue should be cached briefly");

  // Desktop's QuickJS provider VM does not currently expose String.normalize().
  // Posts must still be returned when that browser-only method is unavailable.
  const originalNormalize = String.prototype.normalize;
  try {
    String.prototype.normalize = undefined;
    const quickJsPosts = await getPosts({
      filter: "all",
      page: 1,
      providerContext: context.context,
    });
    assert.equal(quickJsPosts.length, 3,
      "LiveTGTV home posts must not depend on String.prototype.normalize");
  } finally {
    String.prototype.normalize = originalNormalize;
  }

  const movies = await getPosts({
    filter: "group:Movies",
    providerContext: context.context,
  });
  assert.deepEqual(movies.map((item) => item.title), ["Sony Max HD", "Zee Cinema HD"]);
  assert.equal((await getPosts({
    filter: "language:News",
    providerContext: context.context,
  }))[0].title, "Aaj Tak");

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
  assert.equal(meta.image, posts[0].image,
    "meta backdrop artwork must use the exact LiveTGTV site logo URL");
  assert.equal(meta.poster, posts[0].image,
    "meta poster artwork must use the exact LiveTGTV site logo URL");
  assert.equal(meta.type, "series", "LiveTGTV channel picker must use series mode for the player episode sidebar");
  assert.equal(meta.linkList.length, 1);
  assert.equal(meta.linkList[0].title, "All Channels");
  const channelRows = meta.linkList[0].directLinks;
  assert.equal(channelRows.length, 4, "all playlist channels must be selectable in the player sidebar");
  assert.deepEqual(channelRows.map((item) => item.title), ["Sony Max HD", "Zee Cinema HD", "Aaj Tak", "Star Sports Select 1 Hindi"]);
  assert.equal(channelRows[0].link, posts[0].link, "the clicked channel must remain the initial selection");
  assert.equal(channelRows[0].type, "series");
  assert.equal(channelRows[0].image, posts[0].image);
  assert.equal(channelRows[1].image, posts[1].image);
  assert.equal(channelRows[2].image, posts[2].image,
    "the in-player channel list must also avoid playlist logo URLs");
  assert.equal(channelRows[3].image, posts[3].image,
    "the in-player channel list must use the matched LiveTGTV website logo");
  assert.equal(channelRows[1].description, "Movies");
  assert.equal(channelRows[3].description, "Sports");
  assert.equal(meta.webUrl, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(meta.tags)), ["Live TV", "Movies"]);

  const callsBeforePlayback = context.calls.length;
  const sonyStreams = await getStream({
    link: posts[0].link,
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(context.calls.length, callsBeforePlayback + 2,
    "playback must refresh the M3U and resolve the current official channel source");
  assert.equal(sonyStreams.length, 3);
  assert.equal(sonyStreams[0].server.startsWith("LiveTGTV Official"), true);
  assert.equal(sonyStreams[0].type, "mpd");
  assert.equal(sonyStreams[0].link, "https://official.example.test/sony/index.mpd?token=api");
  assert.equal(sonyStreams[0].headers, undefined,
    "official signed URLs must not inherit M3U Cookie or User-Agent headers");
  assert.deepEqual(JSON.parse(JSON.stringify(sonyStreams[0].drm)), {
    type: "clearkey",
    clearKeys: { ["c".repeat(32)]: "d".repeat(32) },
  });
  assert.equal(sonyStreams[1].link, "https://cdn.example.test/sony/index.mpd?token=primary");
  assert.equal(sonyStreams[1].headers.Cookie, "session=sony; token=playlist-cookie");
  assert.equal(sonyStreams[1].headers["User-Agent"], "Vega Test Player/1.0");
  assert.equal(sonyStreams[2].server.includes("Server 2"), true);
  assert.equal(sonyStreams[2].link, "https://backup.example.test/sony/index.mpd?token=backup");

  const zeeStreams = await getStream({
    link: posts[1].link,
    type: "movie",
    providerContext: context.context,
  });
  assert.equal(zeeStreams.length, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(zeeStreams[0].drm)), {
    type: "clearkey",
    clearKeys: { [keyId]: key },
  }, "the official resolver's clearKeys map format must remain supported");
  assert.equal(zeeStreams[1].link, "https://cdn.example.test/zee/index.mpd");
  assert.equal(zeeStreams[2].link, "https://backup.example.test/zee/index.mpd");
  assert.equal(zeeStreams[2].server.includes("backup.example.test"), true);
  assert.equal(zeeStreams[2].headers.Cookie, "session=zee-backup");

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

  const downloadStreams = await getStream({
    link: posts[0].link,
    type: "movie",
    providerContext: context.context,
    isDownload: true,
  });
  assert.equal(downloadStreams.length, 0,
    "ClearKey-protected live streams are not exposed as downloads");

  // Vega Desktop loads each catalogue row in a separate worker and requests
  // every row concurrently. A single All Channels row avoids dozens of
  // simultaneous downloads of the same M3U.
  const desktopCatalog = await catalog();
  assert.deepEqual(desktopCatalog, [{ title: "All Channels", filter: "all" }]);
  const desktopGenres = await genres();
  for (const language of ["Bengali", "Kannada", "Bangla"]) {
    assert.equal(desktopGenres.some((item) => item.title === language), true,
      "Desktop genre list must include playlist language " + language);
  }

  const dynamicCatalog = await catalog({ providerContext: context.context });
  assert.equal(dynamicCatalog[0].title, "All Channels");
  assert.equal(dynamicCatalog.some((item) => item.title === "Movies"), true);
  assert.equal(dynamicCatalog.some((item) => item.title === "News"), true);
  const dynamicGenres = await genres({ providerContext: context.context });
  assert.equal(Array.isArray(dynamicGenres), true);

  assert.equal(context.calls.every((entry) =>
    entry.url === playlistUrl ||
    entry.url === publicChannelsUrl ||
    entry.url.startsWith(publicChannelsUrl + "/")
  ), true, "LiveTGTV requests must stay within its official public API and playlist");

  const onlyChannels = await channels(context.context);
  assert.equal(onlyChannels.length, 4);
  console.log("LiveTGTV channel scale, alternate providers, dynamic categories, artwork metadata, HLS/DASH, headers, cookies, ClearKey and fresh playback tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
