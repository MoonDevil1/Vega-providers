const assert = require("node:assert/strict");
const { getPosts, getSearchPosts } = require("../dist/livetgtv/posts");
const { getMeta } = require("../dist/livetgtv/meta");
const { getStream } = require("../dist/livetgtv/stream");
const { catalog } = require("../dist/livetgtv/catalog");
const {
  channels,
  parsePlaylist,
  sourceDrm,
  decodeResponseText,
} = require("../dist/livetgtv/catalog");

const PRIMARY = "https://livetgtv.lovable.app/api/public/playlist.m3u";
const ALTERNATIVE = "https://still-haze-50d5.lindahicks827.workers.dev/playlist.m3u";
const BACKUP = "https://hjh-545.pages.dev/";
const TG_HUB = "https://tghub.lindahicks827.workers.dev/";
const logoUrl = (url, width, height) =>
  "https://wsrv.nl/?url=" + encodeURIComponent(url) +
  "&w=" + width + "&h=" + height + "&fit=contain&bg=grey&cbg=grey&output=png";
const cardLogo = (url) => logoUrl(url, 400, 300);
const backdropLogo = (url) => logoUrl(url, 1280, 720);
const kid = "a".repeat(32);
const key = "b".repeat(32);

const alternativeFixture = String.raw`#EXTM3U
#EXTINF:-1 tvg-id="1132" tvg-name="Star Plus HD" tvg-logo="https://jiotv.catchup.cdn.jio.com/dare\_images/images/Star\_Plus\_HD.png" group-title="Entertainment", Star Plus HD
#KODIPROP:inputstream.adaptive.manifest\_type=mpd
#KODIPROP:inputstream.adaptive.license\_type=clearkey
#KODIPROP:inputstream.adaptive.license\_key=${kid}:${key}
#EXTVLCOPT:http-user-agent=PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7
#EXTHTTP:{"cookie":"\_\_hdnea\_\_=st=1796212835~exp=1796234435~acl=/bpk-tv/Star\_Plus\_HD\_MOB/WDVLive/*~hmac=test"}
https://jiotvmblive.cdn.jio.com/bpk-tv/Star\_Plus\_HD\_MOB/WDVLive/index.mpd
#EXTINF:-1 tvg-id="1132" tvg-name="Star Plus HD" tvg-logo="https://jiotv.catchup.cdn.jio.com/dare\_images/images/Star\_Plus\_HD.png" group-title="Backup", Star Plus HD
https://backup.example.com/starplus.m3u8
#EXTINF:-1 tvg-id="165" tvg-name="Zee Cinema HD" tvg-logo="https://img.media.jio.com/tvpimages/76/6/300330\_1768289569650\_l\_medium.jpg" group-title="Movies", Zee Cinema HD
#KODIPROP:inputstream.adaptive.manifest\_type=mpd
#KODIPROP:inputstream.adaptive.license\_type=org.w3.clearkey
#KODIPROP:inputstream.adaptive.license\_key=${'c'.repeat(32)}:${'d'.repeat(32)}
#EXTVLCOPT:http-user-agent=PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7
#EXTHTTP:{"cookie":"\_\_hdnea\_\_=st=1~exp=2~acl=/bpk-tv/ZeeCinemaHD\_BTS/WDVLive/*~hmac=token"}
https://jiotvpllive.cdn.jio.com/bpk-tv/ZeeCinemaHD\_BTS/WDVLive/index.mpd
`;

const primaryFixture = String.raw`#EXTM3U
#EXTINF:-1 tvg-id="1132" tvg-name="Star Plus HD" tvg-logo="https://jiotv.catchup.cdn.jio.com/dare\\_images/images/Star\\_Plus\\_HD.png" group-title="Entertainment", Star Plus HD
https://primary.example.com/starplus.mp4
#EXTINF:-1 tvg-id="1132" tvg-name="Star Plus" tvg-logo="https://jiotv.catchup.cdn.jio.com/dare\\_images/images/Star\\_Plus.png" group-title="Entertainment", Star Plus
https://primary.example.com/starplus-sd.m3u8
`;

const aggregateBackupFixture = String.raw`#EXTM3U
#EXTINF:-1 tvg-id="1132" tvg-name="Star Plus HD" group-title="Backup", Star Plus HD
https://backup.example.com/starplus-backup.m3u8
`;

const backupFixture = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-id="165" tvg-name="Zee Cinema HD" tvg-logo="https://backup.example.com/zee.png" group-title="Movies",Zee Cinema HD',
  "https://backup.example.com/zee.m3u8",
].join("\n");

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
          calls.push(url);
          assert.equal(config.responseType, "arraybuffer");
          assert.equal(config.timeout, 12000);
          assert.ok(config.headers["Cache-Control"].includes("no-cache"));
          return resolver(url);
        },
      },
    },
  };
}

function httpError(status, body = "") {
  const error = new Error("HTTP " + status);
  error.response = { status, data: Buffer.from(body) };
  throw error;
}

(async () => {
  const unicode = "LiveTGTV हिंदी – channels";
  assert.equal(decodeResponseText(Buffer.from(unicode)), unicode);

  const parsed = parsePlaylist(alternativeFixture);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].channel.title, "Star Plus HD");
  assert.equal(parsed[0].channel.apiId, "1132");
  assert.equal(parsed[0].channel.image, "https://jiotv.catchup.cdn.jio.com/dare_images/images/Star_Plus_HD.png");
  assert.equal(parsed[0].properties["inputstream.adaptive.manifest_type"], "mpd",
    "escaped KODIPROP manifest_type must be normalized");
  assert.equal(parsed[0].properties["inputstream.adaptive.license_type"], "clearkey",
    "escaped KODIPROP license_type must be normalized");
  assert.equal(parsed[0].headers["User-Agent"], "PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7");
  assert.match(parsed[0].headers.Cookie, /^__hdnea__=st=1796212835/);
  assert.ok(parsed[0].url.includes("Star_Plus_HD_MOB"));
  const clearKey = sourceDrm(parsed[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(clearKey)), {
    type: "clearkey",
    clearKeys: { [kid]: key },
  });

  // Primary is currently served as an empty #EXTM3U/502 in some regions.
  // The provider must reject that response and use the alternative playlist.
  const altContext = makeContext(async (url) => {
    if (url === PRIMARY) httpError(502, "#EXTM3U\n");
    if (url === ALTERNATIVE) return { data: Buffer.from(alternativeFixture) };
    if (url === BACKUP) return { data: Buffer.from(backupFixture) };
    throw new Error("Unexpected request: " + url);
  });
  const all = await getPosts({ filter: "all", page: 1, providerContext: altContext.context });
  assert.equal(all.length, 2, "the first valid playlist must be the channel catalogue");
  assert.equal(all[0].title, "Star Plus HD");
  assert.equal(all[0].image, cardLogo("https://jiotv.catchup.cdn.jio.com/dare_images/images/Star_Plus_HD.png"));
  assert.match(all[0].image, /&output=png$/);
  assert.equal(all[0].aspectRatio, 4 / 3);
  assert.equal(all[0].tag, "Entertainment");

  const categories = await catalog({ providerContext: altContext.context });
  assert.deepEqual(categories.map((item) => item.title), [
    "All Channels", "Backup", "Entertainment", "Movies",
  ]);
  assert.equal((await getPosts({
    filter: "group:Movies",
    providerContext: altContext.context,
  }))[0].title, "Zee Cinema HD");
  assert.equal((await getSearchPosts({
    searchQuery: "zee",
    providerContext: altContext.context,
  }))[0].title, "Zee Cinema HD");

  const meta = await getMeta({ link: all[0].link, providerContext: altContext.context });
  assert.equal(meta.title, "Star Plus HD");
  assert.equal(meta.image, backdropLogo("https://jiotv.catchup.cdn.jio.com/dare_images/images/Star_Plus_HD.png"));
  assert.deepEqual(JSON.parse(JSON.stringify(meta.tags)), ["Live TV", "Entertainment", "Backup"]);

  const streams = await getStream({
    link: all[0].link,
    type: "movie",
    providerContext: altContext.context,
  });
  assert.equal(streams.length, 2, "the playlist's multiple source entries must all be returned");
  const dash = streams.find((source) => source.type === "mpd");
  const hls = streams.find((source) => source.type === "m3u8");
  assert.ok(dash);
  assert.ok(hls);
  assert.match(dash.server, /^Alternative/);
  assert.equal(dash.headers["User-Agent"], "PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7");
  assert.match(dash.headers.Cookie, /^__hdnea__=st=1796212835/);
  assert.deepEqual(JSON.parse(JSON.stringify(dash.drm)), {
    type: "clearkey",
    clearKeys: { [kid]: key },
  });
  assert.equal((await getStream({
    link: all[0].link,
    type: "movie",
    providerContext: altContext.context,
    isDownload: true,
  })).length, 1, "ClearKey streams must not be exposed as downloads");
  assert.ok(!altContext.calls.some((url) => url === TG_HUB),
    "the generic TG Hub API homepage must never be used as a playlist");
  assert.ok(!altContext.calls.some((url) => url.includes("/api/public/channels")),
    "the JSON channel API must no longer be the catalogue or playback source");

  // When the primary feed contains a channel, still retain alternative and
  // backup stream URLs in strict priority order. Same tvg-id HD/SD variants
  // must remain separate channels and must not leak into the selected stream.
  const aggregateContext = makeContext(async (url) => {
    if (url === PRIMARY) return { data: Buffer.from(primaryFixture) };
    if (url === ALTERNATIVE) return { data: Buffer.from(alternativeFixture) };
    if (url === BACKUP) return { data: Buffer.from(aggregateBackupFixture) };
    throw new Error("Unexpected request: " + url);
  });
  const aggregatePosts = await getPosts({
    providerContext: aggregateContext.context,
  });
  assert.equal(aggregatePosts.length, 2, "HD and SD channels sharing a tvg-id must stay distinct");
  assert.equal(aggregatePosts[0].title, "Star Plus HD");
  const aggregateStreams = await getStream({
    link: aggregatePosts[0].link,
    type: "movie",
    providerContext: aggregateContext.context,
  });
  assert.equal(aggregateStreams.length, 4,
    "matching source entries from primary, alternative and backup feeds must all be exposed");
  assert.deepEqual(
    aggregateStreams.map((entry) => entry.server.split(" • ")[0]),
    ["Primary", "Alternative", "Alternative", "Backup"],
    "playback sources must preserve primary-to-backup order",
  );
  assert.ok(
    aggregateStreams.every((entry) => !entry.link.includes("starplus-sd")),
    "a same-ID SD channel must not be mixed into the selected HD channel",
  );

  // If both user-provided playlists fail, the previous known backup remains last.
  const backupContext = makeContext(async (url) => {
    if (url === PRIMARY || url === ALTERNATIVE) httpError(502, "#EXTM3U\n");
    if (url === BACKUP) return { data: Buffer.from(backupFixture) };
    throw new Error("Unexpected request: " + url);
  });
  const backupPosts = await getPosts({ providerContext: backupContext.context });
  assert.equal(backupPosts.length, 1);
  assert.equal(backupPosts[0].title, "Zee Cinema HD");
  const backupStreams = await getStream({
    link: backupPosts[0].link,
    type: "movie",
    providerContext: backupContext.context,
  });
  assert.equal(backupStreams.length, 1);
  assert.match(backupStreams[0].server, /^Backup/);

  // A homepage/HTML response and an empty playlist must not be accepted as a feed.
  const unavailableContext = makeContext(async (url) => {
    if (url === PRIMARY || url === ALTERNATIVE || url === BACKUP) {
      return { data: Buffer.from("<html><body>not an M3U playlist</body></html>") };
    }
    throw new Error("Unexpected request: " + url);
  });
  await assert.rejects(
    channels(unavailableContext.context),
    /no usable M3U playlist/,
    "an empty or HTML response must not create an empty catalogue",
  );

  console.log("LiveTGTV playlist-first fallback, escaping, logos, categories, headers and ClearKey tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
