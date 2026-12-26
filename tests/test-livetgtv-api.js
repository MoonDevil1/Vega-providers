const assert = require("node:assert/strict");
const { getStream } = require("../dist/livetgtv/stream.js");

const kid = "0a5c230226cb5c62ae7b016e498aae4a";
const key = "3e43b2df9d296c5fde95a96487f8ccc7";
const now = Math.floor(Date.now() / 1000);
const playlistToken = `st=${now - 60}~exp=${now + 3600}~acl=/*~hmac=playlist-signature`;
const apiToken = `st=${now - 60}~exp=${now + 3600}~acl=/*~hmac=api-signature`;
const expiredToken = `st=${now - 7200}~exp=${now - 3600}~acl=/*~hmac=expired`;
const freshPlaylist = `#EXTM3U
#EXTINF:-1 tvg-id="156" tvg-name="Star Gold HD" group-title="Movies",Star Gold HD
#KODIPROP:inputstream.adaptive.manifest_type=mpd
#KODIPROP:inputstream.adaptive.license_type=clearkey
#KODIPROP:inputstream.adaptive.license_key=${kid}:${key}
#EXTVLCOPT:http-user-agent=PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7
#EXTHTTP:{"cookie":"__hdnea__=${playlistToken}"}
https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd
`;

function bytes(value) {
  return new TextEncoder().encode(value).buffer;
}

function makeContext(detailResponse, playlist = freshPlaylist) {
  const calls = [];
  return {
    calls,
    context: {
      commonHeaders: {},
      axios: {
        get: async (url, config = {}) => {
          const parsed = new URL(url);
          calls.push({ url, config });
          if (parsed.pathname === "/api/public/channels/156") {
            if (detailResponse instanceof Error) throw detailResponse;
            return { data: bytes(JSON.stringify(detailResponse)) };
          }
          if (parsed.pathname === "/api/public/playlist.m3u") {
            return { data: bytes(playlist) };
          }
          throw new Error("Unexpected URL: " + url);
        },
      },
    },
  };
}

(async () => {
  const apiDetail = {
    id: "156",
    name: "Star Gold HD",
    category: "Movies",
    logo: "https://jiotv.catchup.cdn.jio.com/dare_images/images/Star_Gold_HD.png",
    sources: [
      "https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd?__hdnea__=" + apiToken,
    ],
    drm: { type: "clearkey", clearKeys: { [kid]: key } },
  };
  const apiMock = makeContext(apiDetail);
  const apiStreams = await getStream({
    link: "livetgtv://channel/156",
    type: "movie",
    providerContext: apiMock.context,
  });
  assert.equal(apiMock.calls.length, 1, "a valid detail API entry should be used without downloading the full playlist");
  assert.equal(new URL(apiMock.calls[0].url).pathname, "/api/public/channels/156");
  assert.equal(apiMock.calls[0].config.responseType, "arraybuffer");
  assert.equal(apiStreams.length, 1);
  assert.equal(apiStreams[0].type, "mpd");
  assert.equal(apiStreams[0].link, apiDetail.sources[0]);
  assert.deepEqual(apiStreams[0].drm, { type: "clearkey", clearKeys: { [kid]: key } });
  assert.equal(apiStreams[0].headers.Cookie, "__hdnea__=" + apiToken,
    "a signed Jio manifest token must also be sent as a cookie for relative DASH requests");
  assert.equal(apiStreams[0].headers["User-Agent"], "PlayTV/7.1.5 (Linux;Android 8.1.0) ExoPlayerLib/2.11.7",
    "the per-channel API route must use the same playback identity declared by the M3U");

  const expiredDetail = {
    ...apiDetail,
    sources: [
      "https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd?__hdnea__=" + expiredToken,
    ],
  };
  const expiredMock = makeContext(expiredDetail);
  const fallbackStreams = await getStream({
    link: "livetgtv://channel/156",
    type: "movie",
    providerContext: expiredMock.context,
  });
  assert.equal(expiredMock.calls.length, 2, "an expired API token must trigger a fresh playlist request");
  assert.equal(new URL(expiredMock.calls[1].url).pathname, "/api/public/playlist.m3u");
  assert.equal(fallbackStreams[0].link,
    "https://jiotvmblive.cdn.jio.com/bpk-tv/Star_Gold_HD_MOB/WDVLive/index.mpd?__hdnea__=" + playlistToken);
  assert.equal(fallbackStreams[0].headers.Cookie, "__hdnea__=" + playlistToken);
  assert.deepEqual(fallbackStreams[0].drm, { type: "clearkey", clearKeys: { [kid]: key } });

  const missingMock = makeContext(new Error("404 Not Found"));
  const missingStreams = await getStream({
    link: "livetgtv://channel/156",
    type: "movie",
    providerContext: missingMock.context,
  });
  assert.equal(missingMock.calls.length, 2, "a missing detail API channel must fall back to the M3U");
  assert.equal(missingStreams[0].type, "mpd");
  assert.deepEqual(missingStreams[0].drm, { type: "clearkey", clearKeys: { [kid]: key } });

  console.log("LiveTGTV API-first resolution, ClearKey mapping, Jio token cookie, expiry detection and playlist fallback tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
