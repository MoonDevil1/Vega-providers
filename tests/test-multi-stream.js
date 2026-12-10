const assert = require("node:assert/strict");
const { getStream, getServers, resolveServer } = require("../dist/multi/stream.js");

const episodeUrl = "https://m1.multimovies.courses/series/demo/season/1/episode/1";
const iqUrl = "https://streams.iqsmartgames.com/embed/tv/34391/1/1?key=test-key";
const evidUrl = "https://pro.iqsmartgames.com/evid/test-file";
const mirrorUrl = "https://hanerix.com/e/test-mirror";
const mirrorUrl2 = "https://multimovies.rpmhub.site/#a65ok";
const mirrorUrl3 = "https://multimovies.p2pplay.pro/#nlhzl";
const mediaUrl = "https://cdn.example.test/video/master.m3u8?token=fixture";
const mediaUrl2 = "https://cdn.example.test/video/rpmshare.m3u8?token=fixture";
const mediaUrl3 = "https://cdn.example.test/video/p2p.m3u8?token=fixture";
const vidoutUrl = "https://vidout.pages.dev/movie/12345";
const nexusUrl = "https://www.moviesnexus.fun/movie/12345";
const vidoutMediaUrl = "https://cdn.example.test/video/vidout.m3u8";


const episodeHtml = '<script>const watchConfig = ' + JSON.stringify({
  titleId: 1,
  season: 1,
  episode: 1,
  // This config intentionally contains only the selected server. The full
  // rendered server grid below must still be scraped.
  initialServers: [{ id: "gd", name: "GD mirror", type: "iframe", url: iqUrl, quality: "HD" }],
}) + ';</script>' +
  '<div id="playerServerGrid">' +
  '<button class="server-chip" data-id="gd" data-server-index="0" data-url="' + iqUrl + '"><span class="server-name">GD mirror</span></button>' +
  '<button class="server-chip" data-id="vidout" data-server-index="1" data-url="' + vidoutUrl + '"><span class="server-name">VIDOUT</span></button>' +
  '<button class="server-chip" data-id="nexus" data-server-index="2" data-url="' + nexusUrl + '"><span class="server-name">Nexus</span></button>' +
  '</div>';

const iqHtml = [
  '<script>let FinalID = "34391"; let idType = "tmdbid"; let myKey = "test-key"; let season = "1"; let epname = "1";</script>',
  '<a href="#" data-link="' + evidUrl + '">Open source</a>',
].join("\n");

const evidHtml = '<ul>' +
  '<li class="server-item" data-link="' + mirrorUrl + '">STREAMHG</li>' +
  '<li class="server-item" data-link="' + mirrorUrl2 + '">RPMSHARE</li>' +
  '<li class="server-item" data-link="' + mirrorUrl3 + '">STREAMP2P</li>' +
  '</ul>';
const mirrorHtml = '<script>var file = "' + mediaUrl + '";</script>';
const mirrorHtml2 = '<script>var file = "' + mediaUrl2 + '";</script>';
const mirrorHtml3 = '<script>var file = "' + mediaUrl3 + '";</script>';

const axios = {
  async get(url) {
    if (url === episodeUrl) return { data: episodeHtml, status: 200, headers: {} };
    if (url === vidoutUrl) return { data: "<html><body>VIDOUT embed</body></html>", status: 200, headers: {} };
    if (url === nexusUrl) return { data: "<html><body>Client-rendered player</body></html>", status: 200, headers: {} };
    if (url === "https://raw.githubusercontent.com/Watchout2025/api/refs/heads/main/hls/movie/12345") {
      return { data: vidoutMediaUrl, status: 200, headers: {} };
    }
    if (url === iqUrl) return { data: iqHtml, status: 200, headers: {} };
    if (url.startsWith("https://streams.iqsmartgames.com/myseriesapi?")) {
      return { data: "{}", status: 200, headers: {} };
    }
    if (url === evidUrl) return { data: evidHtml, status: 200, headers: {} };
    if (url === mirrorUrl) return { data: mirrorHtml, status: 200, headers: {} };
    if (url === mirrorUrl2) return { data: mirrorHtml2, status: 200, headers: {} };
    if (url === mirrorUrl3) return { data: mirrorHtml3, status: 200, headers: {} };
    throw new Error("Unexpected test URL: " + url);
  },
};

async function main() {
  const controller = new AbortController();
  const streams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: controller.signal,
    providerContext: { axios, cheerio: null },
  });
  const discoveredServers = await getServers({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: { axios, cheerio: null },
  });
  assert.equal(discoveredServers.length, 3, "discovery must return every advertised server, including unresolved ones");
  assert.ok(discoveredServers.some((server) => server.name === "Nexus"),
    "an unresolved server must remain visible in the discovery result");
  const selectedGdStreams = await resolveServer({
    server: discoveredServers[0],
    type: "tv",
    signal: new AbortController().signal,
    providerContext: { axios, cheerio: null },
  });
  assert.ok(selectedGdStreams.some((stream) => stream.link === mediaUrl),
    "selected-server resolution must resolve only the chosen GD Mirror entry");

  assert.ok(streams.length > 0, "expected a playable stream");
  assert.ok(streams[0].server.toLowerCase().includes("gd mirror"),
    "GD Mirror must be listed first when its stream resolves");
  assert.ok(streams.some((stream) => stream.link === mediaUrl && stream.type === "m3u8"),
    "expected the current GD mirror data-link chain to resolve to HLS");
  assert.ok(streams.some((stream) => stream.link === mediaUrl2 && stream.type === "m3u8"),
    "GD Mirror should retain the second advertised inner server as a fallback");
  assert.ok(streams.some((stream) => stream.link === mediaUrl3 && stream.type === "m3u8"),
    "GD Mirror should retain the third advertised inner server as a fallback");
  assert.ok(!streams.some((stream) => stream.link === nexusUrl || stream.type === "iframe"),
    "unresolved iframe embeds must not be returned as playable streams");
  // GD Mirror and Cineverse are always the first two priorities, regardless
  // of the source site's original button order or the saved single preference.
  const priorityHtml = '<div id="playerServerGrid">' +
    '<button data-id="cine" data-server-index="0" data-url="https://cdn.example.test/cineverse.m3u8"><span class="server-name">Cineverse</span></button>' +
    '<button data-id="other" data-server-index="1" data-url="https://cdn.example.test/other.m3u8"><span class="server-name">Nexus</span></button>' +
    '<button data-id="gd" data-server-index="2" data-url="https://cdn.example.test/gdmirror.m3u8"><span class="server-name">GD mirror</span></button>' +
    '</div>';
  const priorityStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: {
      axios: { async get(url) {
        if (url === episodeUrl) return { data: priorityHtml, status: 200, headers: {} };
        throw new Error("Unexpected priority test URL: " + url);
      }},
      cheerio: null,
      kvStore: { async get() { return "cineverse"; } },
    },
  });
  assert.ok(priorityStreams[0].server.toLowerCase().includes("gd mirror"),
    "GD Mirror must remain first even when Cineverse is the saved preference");
  assert.ok(priorityStreams[1].server.toLowerCase().includes("cineverse"),
    "Cineverse must remain second, ahead of all other servers");

  // Desktop may fail to resolve the GD extractor even when Mobile succeeds.
  // The original embed must remain available instead of disappearing.
  const failingContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: episodeHtml, status: 200, headers: {} };
        if (url === vidoutUrl) return { data: "<html><body>VIDOUT embed</body></html>", status: 200, headers: {} };
        if (url === "https://raw.githubusercontent.com/Watchout2025/api/refs/heads/main/hls/movie/12345") {
          return { data: vidoutMediaUrl, status: 200, headers: {} };
        }
        throw new Error("Simulated GD Mirror failure: " + url);
      },
    },
    cheerio: null,
  };
  const failedExtractionStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: failingContext,
  });
  assert.ok(
    !failedExtractionStreams.some((stream) => stream.link === iqUrl || stream.type === "iframe"),
    "failed IQST extraction must not expose an iframe as a playable stream",
  );

  // Current pages label the server "Cineverse HD", not exactly "Cineverse".
  // Its resolver needs more than the generic 12s budget to fetch the embed
  // page and resolve the StreamHG mirror.
  const cineverseUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id=76479&s=1&e=1";
  const cineverseEpisodeHtml =
    '<button data-id="cineverse" data-server-index="0" data-url="' + cineverseUrl + '">' +
    '<span class="server-name">Cineverse HD</span></button>';
  const cineverseEmbedHtml =
    '<div class="srv-item" data-url="https://hanerix.com/e/demo" data-platform="streamhg" data-pname="StreamHG" data-code="demo"></div>';
  const cineverseContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: cineverseEpisodeHtml, status: 200, headers: {} };
        if (url === cineverseUrl) {
          await new Promise((resolve) => setTimeout(resolve, 13000));
          return { data: cineverseEmbedHtml, status: 200, headers: {} };
        }
        if (url === "https://hanerix.com/e/demo") {
          return { data: '<script>var directSrc="https://cdn.example.test/cineverse/master.m3u8";</script>', status: 200, headers: {} };
        }
        throw new Error("Unexpected Cineverse test URL: " + url);
      },
    },
    cheerio: null,
  };
  const cineverseStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: cineverseContext,
  });
  assert.ok(
    cineverseStreams.some((stream) => stream.link === "https://cdn.example.test/cineverse/master.m3u8"),
    "Cineverse HD must not be cut off by the generic 12s timeout",
  );


  // Modern Cineverse .srv-item data-url values are real mirror URLs. They must
  // be fetched directly; the legacy proxy.php flow is only for switchServer().
  const modernMirrorUrl = "https://hanerix.com/e/cineverse-modern";
  const modernMediaUrl = "https://cdn.example.test/cineverse-modern/master.m3u8";
  const modernCineverseUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id=76479&s=1&e=1";
  const modernEpisodeHtml =
    '<button data-id="cineverse" data-server-index="0" data-url="' + modernCineverseUrl + '">' +
    '<span class="server-name">Cineverse HD</span></button>';
  const modernCineverseHtml =
    '<div class="srv-item" data-url="' + modernMirrorUrl + '" data-platform="streamhg" data-code="mirror-1" data-pname="StreamHG"></div>';
  const modernMirrorHtml = '<script>var directSrc="' + modernMediaUrl + '";</script>';
  let modernMirrorRequested = false;
  let legacyProxyRequested = false;
  const modernCineverseContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: modernEpisodeHtml, status: 200, headers: {} };
        if (url === modernCineverseUrl) return { data: modernCineverseHtml, status: 200, headers: {} };
        if (url === modernMirrorUrl) {
          modernMirrorRequested = true;
          return { data: modernMirrorHtml, status: 200, headers: {} };
        }
        if (url.includes("/proxy.php?")) {
          legacyProxyRequested = true;
          throw new Error("Modern mirror must not be sent through legacy proxy.php");
        }
        throw new Error("Unexpected modern Cineverse test URL: " + url);
      },
    },
    cheerio: null,
  };
  const modernCineverseStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: modernCineverseContext,
  });
  assert.ok(modernMirrorRequested, "modern Cineverse data-url mirror must be requested directly");
  assert.ok(!legacyProxyRequested, "modern Cineverse mirrors must not be rebuilt as legacy proxy.php URLs");
  assert.ok(
    modernCineverseStreams.some((stream) => stream.link === modernMediaUrl && stream.type === "m3u8"),
    "modern Cineverse StreamHG mirror must resolve to its playable HLS URL",
  );

  // Current MultiMovies Cineverse pages expose an active playerFrame proxy
  // alongside .srv-item third-party links. Resolve the proxy directly because
  // its redirect may be the only response containing the native HLS URL.
  const liveProxyEmbedUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/movie?id=656908";
  const liveProxyMedia = "https://cdn.example.test/ramayana/master.m3u8";
  const liveProxyPage = '<iframe id="playerFrame" src="/proxy.php?p=vidrift&c=656908%3Amovie%3A0%3A0&title=Ramayana&noredirect=1" data-platform="vidrift" data-code="656908:movie:0:0"></iframe>' +
    '<div class="srv-item" data-url="https://vsembed.com/gofkk" data-platform="vsembed" data-code="gofkk" data-pname="VidShared"></div>';
  const liveProxyContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: '<button data-url="' + liveProxyEmbedUrl + '"><span class="server-name">Cineverse</span></button>', status: 200, headers: {} };
        if (url === liveProxyEmbedUrl) return { data: liveProxyPage, status: 200, headers: {} };
        if (url.includes("/proxy.php?p=vidrift&")) return { data: "", status: 302, headers: { location: liveProxyMedia } };
        if (url === "https://vsembed.com/gofkk") return { data: "<html><body>Loading video</body></html>", status: 200, headers: {} };
        throw new Error("Unexpected live proxy test URL: " + url);
      },
    },
    cheerio: null,
  };
  const liveProxyStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: liveProxyContext,
  });
  assert.ok(liveProxyStreams.some((stream) => stream.link === liveProxyMedia && stream.type === "m3u8"),
    "active playerFrame proxy redirects must be resolved into native HLS streams");

  // Live Panchayat episode pages expose the active Cineverse embed through
  // #mainPlayerIframe[src], not a data-url server button. This was the missing
  // discovery path that caused getStream() to return [] before extraction.
  const panchayatEpisodeUrl = "https://m1.multimovies.courses/series/panchayat-5749/season/1/episode/1";
  const panchayatEmbedUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id=101352&s=1&e=1";
  const panchayatMediaUrl = "https://cdn.example.test/panchayat/s01e01/master.m3u8";
  const panchayatPage = '<div id="mainPlayerIframe" src="' + panchayatEmbedUrl + '" data-platform="cineverse"></div>';
  const panchayatMirrorUrl = "https://hanerix.com/e/panchayat";
  const panchayatEmbed = '<div class="srv-item" data-url="' + panchayatMirrorUrl + '" data-platform="streamhg" data-code="panchayat" data-pname="StreamHG"></div>';
  const panchayatMirror = '<script>var source="' + panchayatMediaUrl + '";</script>';
  const panchayatContext = {
    axios: {
      async get(url) {
        if (url === panchayatEpisodeUrl) return { data: panchayatPage, status: 200, headers: {} };
        if (url === panchayatEmbedUrl) return { data: panchayatEmbed, status: 200, headers: {} };
        if (url === panchayatMirrorUrl) return { data: panchayatMirror, status: 200, headers: {} };
        throw new Error("Unexpected Panchayat URL: " + url);
      },
    },
    cheerio: null,
  };
  const panchayatStreams = await getStream({
    link: panchayatEpisodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: panchayatContext,
  });
  assert.ok(panchayatStreams.some((stream) => stream.link === panchayatMediaUrl && stream.type === "m3u8"),
    "Panchayat active #mainPlayerIframe src must be discovered and resolved");

  // The current StreamHG mirror packs its JWPlayer source object. Vega must
  // decode the packed config, prefer hls4, and resolve relative HLS URLs.
  const packedMoviePageUrl = "https://m1.multimovies.courses/movie/avengers-endgame-encore";
  const packedEmbedUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/movie?id=1824694";
  const packedMirrorUrl = "https://hanerix.com/e/pexfy6b96bc9";
  const packedHls4Url = "https://hanerix.com/stream/demo/master.m3u8";
  const packedHls2Url = "https://cdn.example.test/hls2/master.m3u8";
  const packedMovieHtml =
    '<button data-url="' + packedEmbedUrl + '"><span class="server-name">Cineverse HD</span></button>';
  const packedEmbedHtml =
    '<div class="srv-item" data-url="' + packedMirrorUrl + '" data-platform="streamhg" data-code="pexfy6b96bc9" data-pname="StreamHG"></div>';
  const packedMirrorHtml = String.raw`<script>eval(function(p,a,c,k,e,d){while(c--)if(k[c])p=p.replace(new RegExp('\\b'+c.toString(a)+'\\b','g'),k[c]);return p}('var 0={1:"/stream/demo/master.m3u8",2:"https://cdn.example.test/hls2/master.m3u8"};',36,3,'links|hls4|hls2'.split('|')));</script>`;
  const packedCineverseContext = {
    axios: {
      async get(url) {
        if (url === packedMoviePageUrl) return { data: packedMovieHtml, status: 200, headers: {} };
        if (url === packedEmbedUrl) return { data: packedEmbedHtml, status: 200, headers: {} };
        if (url === packedMirrorUrl) return { data: packedMirrorHtml, status: 200, headers: {} };
        throw new Error("Unexpected packed Cineverse URL: " + url);
      },
    },
    cheerio: null,
  };
  const packedCineverseStreams = await getStream({
    link: packedMoviePageUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: packedCineverseContext,
  });
  assert.equal(packedCineverseStreams[0]?.link, packedHls4Url,
    "Cineverse should prefer its hls4 source and resolve its relative URL");
  assert.ok(packedCineverseStreams.some((stream) => stream.link === packedHls2Url),
    "Cineverse should retain hls2 as a native-player fallback");
  assert.equal(packedCineverseStreams[0]?.type, "m3u8",
    "packed StreamHG HLS source must be returned as native m3u8 media");


  // Desktop's provider bridge has a limited pending-operation budget. Keep
  // the provider's own resolver fan-out bounded so a page with many healthy
  // server buttons does not start every timeout/request simultaneously.
  const fanoutServers = Array.from({ length: 6 }, (_, index) => ({
    name: "Mirror " + index,
    url: "https://mirror" + index + ".example.test/embed",
  }));
  const fanoutHtml = '<div>' + fanoutServers.map((server, index) =>
    '<button data-id="mirror-' + index + '" data-server-index="' + index +
    '" data-url="' + server.url + '"><span class="server-name">' +
    server.name + '</span></button>'
  ).join("") + '</div>';
  let activeMirrorRequests = 0;
  let maxActiveMirrorRequests = 0;
  const fanoutContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: fanoutHtml, status: 200, headers: {} };
        if (url.indexOf("https://mirror") === 0 && url.endsWith("/embed")) {
          activeMirrorRequests++;
          maxActiveMirrorRequests = Math.max(maxActiveMirrorRequests, activeMirrorRequests);
          await new Promise((resolve) => setTimeout(resolve, 30));
          activeMirrorRequests--;
          const id = url.match(/mirror(\d+)/)[1];
          return {
            data: '<script>var source="https://cdn.example.test/mirror' + id + '.m3u8";</script>',
            status: 200,
            headers: {},
          };
        }
        throw new Error("Unexpected fan-out test URL: " + url);
      },
    },
    cheerio: null,
  };
  const fanoutStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: fanoutContext,
  });
  assert.equal(fanoutStreams.length, 6, "all healthy mirrors must still resolve");
  assert.ok(maxActiveMirrorRequests <= 1,
    "server resolvers must stay within the single-server concurrency limit");


  // Numeric movie IDs are treated as TMDB IDs and use title-specific VIDOUT endpoints.
  const vidoutMovieUrl = "https://vidout.pages.dev/movie/12345";
  const vidoutMovieHtml = '<button data-id="vidout-movie" data-server-index="0" data-url="' + vidoutMovieUrl +
    '"><span class="server-name">VIDOUT</span></button>';
  const vidoutMovieContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: vidoutMovieHtml, status: 200, headers: {} };
        if (url === "https://raw.githubusercontent.com/Watchout2025/api/refs/heads/main/hls/movie/12345") {
          return { data: vidoutMediaUrl, status: 200, headers: {} };
        }
        if (url === "https://raw.githubusercontent.com/Watchout2025/api/refs/heads/main/movie/12345") {
          return { data: "", status: 200, headers: {} };
        }
        throw new Error("Unexpected VIDOUT movie URL: " + url);
      },
    },
    cheerio: null,
  };
  const vidoutMovieStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: vidoutMovieContext,
  });
  assert.ok(vidoutMovieStreams.some((stream) => stream.link === vidoutMediaUrl),
    "numeric TMDB movie IDs must still resolve through VIDOUT");

  // VIDOUT TV embeds are not supported by the current dedicated resolver.
  // A generic playlist found in the page must never be mislabeled as the
  // requested episode's media.
  const vidoutTvUrl = "https://vidout.pages.dev/tv/12345/1/1";
  const vidoutTvHtml = '<button data-id="vidout-tv" data-server-index="0" data-url="' + vidoutTvUrl +
    '"><span class="server-name">VIDOUT</span></button>';
  let vidoutTvFallbackRequested = false;
  const vidoutTvContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: vidoutTvHtml, status: 200, headers: {} };
        if (url === vidoutTvUrl) {
          vidoutTvFallbackRequested = true;
          return { data: '<script>var source="https://cdn.example.test/default-sample.m3u8";</script>', status: 200, headers: {} };
        }
        throw new Error("Unexpected VIDOUT TV URL: " + url);
      },
    },
    cheerio: null,
  };
  const vidoutTvStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: vidoutTvContext,
  });
  assert.equal(vidoutTvStreams.length, 0, "unsupported VIDOUT TV embeds must not produce a guessed stream");
  assert.ok(!vidoutTvFallbackRequested, "unsupported VIDOUT TV URLs must not be scraped for generic fallback playlists");

  // An IMDb tt-id is not a TMDB id. Without an explicit TMDB mapping, VIDOUT
  // must not query guessed IDs or accept a generic page playlist.
  const vidoutImdbUrl = "https://vidout.pages.dev/movie/tt1234567";
  const vidoutImdbHtml = '<button data-id="vidout-imdb" data-server-index="0" data-url="' + vidoutImdbUrl +
    '"><span class="server-name">VIDOUT</span></button>';
  let vidoutImdbLookupCount = 0;
  const vidoutImdbContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: vidoutImdbHtml, status: 200, headers: {} };
        if (url.indexOf("raw.githubusercontent.com/Watchout2025/api/") === 0) {
          vidoutImdbLookupCount++;
          return { data: "https://cdn.example.test/wrong-default.m3u8", status: 200, headers: {} };
        }
        if (url === vidoutImdbUrl) {
          return { data: '<script>var source="https://cdn.example.test/default-sample.m3u8";</script>', status: 200, headers: {} };
        }
        throw new Error("Unexpected VIDOUT IMDb URL: " + url);
      },
    },
    cheerio: null,
  };
  const vidoutImdbStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: vidoutImdbContext,
  });
  assert.equal(vidoutImdbStreams.length, 0, "IMDb IDs without a TMDB mapping must not resolve to a guessed media URL");
  assert.equal(vidoutImdbLookupCount, 0, "VIDOUT must not query its movie endpoint with an IMDb ID");


  // Bingr/StreamHG may use a blob video element while the actual HLS transport
  // is exposed through a relative stream_proxy.php URL in player JavaScript.
  const relayCineverseUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id=76479&s=1&e=1";
  const relayMirrorUrl = "https://bingr.example.test/proxy.php?id=abc";
  const relayUrl = "https://bingr.example.test/stream_proxy.php?url=https%3A%2F%2Fcdn.example.test%2Fmaster.m3u8&seg=direct";
  const relayContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: '<button data-url="' + relayCineverseUrl + '"><span class="server-name">Cineverse HD</span></button>', status: 200, headers: {} };
        if (url === relayCineverseUrl) return { data: '<div class="srv-item" data-url="' + relayMirrorUrl + '" data-platform="bingr" data-pname="Bingr"></div>', status: 200, headers: {} };
        if (url === relayMirrorUrl) return {
          data: '<video src="blob:https://bingr.example.test/player-id"></video><script>const stream = "/stream_proxy.php?url=https%3A%2F%2Fcdn.example.test%2Fmaster.m3u8";</script>',
          status: 200, headers: {},
        };
        throw new Error("Unexpected relay test URL: " + url);
      },
    },
    cheerio: null,
  };
  const relayStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: relayContext,
  });
  assert.ok(relayStreams.some((stream) => stream.link === relayUrl && stream.type === "m3u8"),
    "relative stream_proxy.php relay must be returned instead of the browser-only blob URL");

  // VIDOUT's Don 2 master playlist advertises a 1080p "tiles.m3u8"
  // storyboard lasting about two minutes before the real 720p/480p VOD
  // variants. The provider must expose the full-length video variants only.
  const vidoutMaster = "https://img.rousav.tech/media/demo/index.m3u8?api_key=fixture";
  const vidoutMasterContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: vidoutMovieHtml, status: 200, headers: {} };
        if (url === "https://raw.githubusercontent.com/Watchout2025/api/refs/heads/main/hls/movie/12345") {
          return { data: vidoutMaster, status: 200, headers: {} };
        }
        if (url === vidoutMaster) return {
          data: "#EXTM3U\n" +
            '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",URI="subtitles_english.m3u8"\n' +
            "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\n" +
            "tiles.m3u8\n" +
            "#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\n" +
            "video_720p.m3u8\n" +
            "#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480\n" +
            "video_480p.m3u8",
          status: 200, headers: {},
        };
        throw new Error("Unexpected VIDOUT master test URL: " + url);
      },
    },
    cheerio: null,
  };
  const vidoutMasterStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: vidoutMasterContext,
  });
  assert.deepEqual(vidoutMasterStreams.map((stream) => stream.quality), ["720", "480"],
    "VIDOUT should expose real 720p and 480p video variants in quality order");
  assert.ok(vidoutMasterStreams.every((stream) => stream.link.includes("/video_")),
    "VIDOUT must not return the two-minute tiles/storyboard playlist");
  assert.ok(!vidoutMasterStreams.some((stream) => stream.link === vidoutMaster),
    "VIDOUT master must be expanded when it contains a thumbnail-only variant");

  // Current MultiMovies GD Mirror uses the Theneozen embed API. The old
  // IQSmart-only route treated this domain as a generic iframe and returned
  // no native media URL even though its Vidara mirror exposes /api/stream.
  const theneozenEmbedUrl = "https://streams.theneozen.com/embed/movie/tt35866986?key=fixture";
  const theneozenEvidUrl = "https://pro.theneozen.com/evid/gvjk20t";
  const vidaraUrl = "https://vidara.to/e/dd1e14a6bcc6";
  const vidaraPlayerUrl = "https://goqbiqgfas.com/e/dd1e14a6bcc6";
  const theneozenMediaUrl = "https://cdn.example.test/theneozen/master.m3u8?token=fixture";
  const theneozenWatchHtml = '<script>const watchConfig = ' + JSON.stringify({
    initialServers: [{
      id: "gd",
      name: "GD mirror",
      type: "iframe",
      url: theneozenEmbedUrl,
      quality: "HD",
    }],
  }) + ';</script>';
  const theneozenEmbedHtml = '<div id="quality-links"><a href="#" data-link="' +
    theneozenEvidUrl + '" class="active">Movie file</a></div>';
  const theneozenEvidHtml = '<ul><li class="server-item active" data-link="' +
    vidaraUrl + '" data-source-key="vdr"><div class="server-name">VIDARA</div></li></ul>';
  const vidaraHtml = "var MIRROR = '" + vidaraPlayerUrl +
    "'; var MIRROR_ORIGIN = 'https://goqbiqgfas.com';";
  let theneozenApiPayload = null;
  const theneozenContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: theneozenWatchHtml, status: 200, headers: {} };
        if (url === theneozenEmbedUrl) return { data: theneozenEmbedHtml, status: 200, headers: {} };
        if (url === theneozenEvidUrl) return { data: theneozenEvidHtml, status: 200, headers: {} };
        if (url === vidaraUrl) return { data: vidaraHtml, status: 200, headers: {} };
        throw new Error("Unexpected Theneozen test URL: " + url);
      },
      async post(url, body, config) {
        assert.equal(url, "https://goqbiqgfas.com/api/stream");
        assert.equal(body.filecode, "dd1e14a6bcc6");
        assert.equal(body.device, "web");
        assert.deepEqual(body.codecs, []);
        assert.equal(config.headers.Origin, "https://goqbiqgfas.com");
        theneozenApiPayload = {
          streaming_url: theneozenMediaUrl,
          title: "Fixture movie",
          subtitles: null,
        };
        return { data: theneozenApiPayload, status: 200, headers: {} };
      },
    },
    cheerio: null,
  };
  const theneozenStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: theneozenContext,
  });
  assert.ok(theneozenStreams.some((stream) =>
    stream.link === theneozenMediaUrl && stream.type === "m3u8" &&
    stream.server.toLowerCase().includes("vidara")),
  "Theneozen GD Mirror must resolve Vidara's filecode API into a native HLS stream");
  assert.ok(theneozenApiPayload, "Theneozen playback API must be called for the active Vidara mirror");


  // Current MultiMovies Panchayat GD Mirror exposes STREAMHG and EARNVIDS.
  // Both pages use a packed JWPlayer config with hls4 (relative) preferred
  // over hls2 (absolute CDN fallback).
  const currentEpisodeUrl = "https://m1.multimovies.bar/series/panchayat-5749/season/1/episode/1";
  const currentEmbedUrl = "https://streams.theneozen.com/embed/tv/101352/1/1?key=fixture";
  const currentEvidUrl = "https://pro.theneozen.com/evid/mkcqi96";
  const streamHgUrl = "https://hanerix.com/e/l41h3n4ksi4n";
  const earnVidsUrl = "https://morencius.com/v/ikhgqnvo3g46";
  const streamHgHls4 = "https://hanerix.com/stream/test-token/server/1796965267/43702596/master.m3u8";
  const streamHgHls2 = "https://cdn.example.test/streamhg/master.m3u8?token=fixture";
  const earnVidsHls4 = "https://morencius.com/stream/test-token/server/1796965275/19672462/master.m3u8";
  const earnVidsHls2 = "https://cdn.example.test/earnvids/master.m3u8?token=fixture";
  const packedPlayer = (hls4, hls2) => {
    const payload = 'var links={"hls4":"' + hls4 + '","hls2":"' + hls2 + '"};';
    return "eval(function(p,a,c,k,e,d){return p}('" + payload +
      "',36,0,''.split('|'),0,{}))";
  };
  const currentWatchHtml = '<script>const watchConfig = ' + JSON.stringify({
    initialServers: [{
      id: "gd",
      name: "GD mirror",
      type: "iframe",
      url: currentEmbedUrl,
      quality: "HD",
    }],
  }) + ';</script>';
  const currentEmbedHtml = '<a class="active" data-link="' + currentEvidUrl + '">Episode</a>';
  const runCurrentMirrorFixture = async (mirrorUrl, mirrorName, hls4, hls2, packed) => {
    const evidHtml = '<ul><li class="server-item active" data-link="' + mirrorUrl +
      '"><div class="server-name">' + mirrorName + '</div></li></ul>';
    const ctx = {
      axios: {
        async get(url) {
          if (url === currentEpisodeUrl) return { data: currentWatchHtml, status: 200, headers: {} };
          if (url === currentEmbedUrl) return { data: currentEmbedHtml, status: 200, headers: {} };
          if (url === currentEvidUrl) return { data: evidHtml, status: 200, headers: {} };
          if (url === mirrorUrl) return { data: packed, status: 200, headers: {} };
          throw new Error("Unexpected current Theneozen test URL: " + url);
        },
      },
      cheerio: null,
    };
    const resolved = await getStream({
      link: currentEpisodeUrl,
      type: "tv",
      signal: new AbortController().signal,
      providerContext: ctx,
    });
    assert.ok(resolved.some((item) => item.link === hls4 && item.type === "m3u8"),
      mirrorName + " must return the preferred relative hls4 playlist");
    assert.ok(resolved.some((item) => item.link === hls2 && item.type === "m3u8"),
      mirrorName + " must retain the hls2 CDN fallback");
    assert.ok(resolved[0].server.toLowerCase().includes(mirrorName.toLowerCase()),
      mirrorName + " should be labelled as the resolved inner server");
    return resolved;
  };
  await runCurrentMirrorFixture(
    streamHgUrl, "STREAMHG", streamHgHls4, streamHgHls2,
    packedPlayer("/stream/test-token/server/1796965267/43702596/master.m3u8", streamHgHls2),
  );
  await runCurrentMirrorFixture(
    earnVidsUrl, "EARNVIDS", earnVidsHls4, earnVidsHls2,
    packedPlayer("/stream/test-token/server/1796965275/19672462/master.m3u8", earnVidsHls2),
  );


  const combinedEvidHtml =
    '<ul><li class="server-item active" data-link="' + streamHgUrl +
    '"><div class="server-name">STREAMHG</div></li>' +
    '<li class="server-item" data-link="' + earnVidsUrl +
    '"><div class="server-name">EARNVIDS</div></li></ul>';
  const combinedContext = {
    axios: {
      async get(url) {
        if (url === currentEpisodeUrl) return { data: currentWatchHtml, status: 200, headers: {} };
        if (url === currentEmbedUrl) return { data: currentEmbedHtml, status: 200, headers: {} };
        if (url === currentEvidUrl) return { data: combinedEvidHtml, status: 200, headers: {} };
        if (url === streamHgUrl) return {
          data: packedPlayer("/stream/test-token/server/1796965267/43702596/master.m3u8", streamHgHls2),
          status: 200, headers: {},
        };
        if (url === earnVidsUrl) return {
          data: packedPlayer("/stream/test-token/server/1796965275/19672462/master.m3u8", earnVidsHls2),
          status: 200, headers: {},
        };
        throw new Error("Unexpected combined Theneozen test URL: " + url);
      },
    },
    cheerio: null,
  };
  const combinedStreams = await getStream({
    link: currentEpisodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: combinedContext,
  });
  assert.ok(combinedStreams.some((item) => item.link === streamHgHls4),
    "GD Mirror should retain STREAMHG when another packed mirror is also listed");
  assert.ok(combinedStreams.some((item) => item.link === earnVidsHls4),
    "GD Mirror should retain EARNVIDS as an alternate when STREAMHG also resolves");

  console.log("MultiMovies playable-media-only regression tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
