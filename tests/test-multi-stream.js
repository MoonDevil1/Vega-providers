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

  // Cineverse's modern embed can advertise many inner mirrors. They must be
  // resolved with bounded concurrency because each request uses Desktop's
  // limited QuickJS-to-host network bridge.
  const cineverseFanoutEmbed = "https://rozgarlelo.modiplay.xyz/embed/tmdb/movie?id=900001";
  const cineverseMirrors = Array.from({ length: 24 }, (_, index) => ({
    name: "Mirror " + index,
    url: "https://hanerix.com/e/desktop-" + index,
    media: "https://cdn.example.test/desktop/mirror-" + index + ".m3u8",
  }));
  const cineverseFanoutPage = '<button data-id="cine" data-server-index="0" data-url="' +
    cineverseFanoutEmbed + '"><span class="server-name">Cineverse HD</span></button>';
  const cineFanoutEmbedHtml = cineverseMirrors.map((mirror) =>
    '<div class="srv-item" data-url="' + mirror.url +
    '" data-platform="streamhg" data-code="desktop-' +
    mirror.name.slice(7) + '" data-pname="' + mirror.name + '"></div>'
  ).join("");
  let activeCineverseMirrors = 0;
  let maxActiveCineverseMirrors = 0;
  const cineverseFanoutContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: cineverseFanoutPage, status: 200, headers: {} };
        if (url === cineverseFanoutEmbed) return { data: cineFanoutEmbedHtml, status: 200, headers: {} };
        const mirror = cineverseMirrors.find((item) => item.url === url);
        if (mirror) {
          activeCineverseMirrors++;
          maxActiveCineverseMirrors = Math.max(maxActiveCineverseMirrors, activeCineverseMirrors);
          await new Promise((resolve) => setTimeout(resolve, 5));
          activeCineverseMirrors--;
          return { data: '<script>var directSrc="' + mirror.media + '";</script>', status: 200, headers: {} };
        }
        throw new Error("Unexpected Cineverse fan-out URL: " + url);
      },
    },
    cheerio: null,
  };
  const cineverseFanoutStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: cineverseFanoutContext,
  });
  assert.equal(cineverseFanoutStreams.length, cineverseMirrors.length,
    "Cineverse must retain every playable mirror when the server list is large");
  assert.equal(maxActiveCineverseMirrors, 2,
    "Cineverse mirror extraction must never exceed its two-request Desktop concurrency limit");

  // IQST/GD Mirror can expose several inner XVID mirrors on its embed page.
  // Resolve those nested pages sequentially so recursive branches cannot
  // overflow Desktop's host-request budget.
  const iqstFanoutUrl = "https://streams.iqsmartgames.com/embed/tv/77777/1/1?key=desktop";
  const iqstFanoutEpisode = '<button data-url="' + iqstFanoutUrl +
    '"><span class="server-name">GD mirror</span></button>';
  const iqstMirrorPages = Array.from({ length: 8 }, (_, index) => ({
    url: "https://hanerix.com/e/iqst-desktop-" + index,
    media: "https://cdn.example.test/iqst/desktop-" + index + ".m3u8",
  }));
  const iqstFanoutHtml = '<a data-link="https://pro.iqsmartgames.com/evid/desktop"></a>' +
    iqstMirrorPages.map((mirror) =>
      '<a data-link="' + mirror.url + '">Mirror</a>'
    ).join("");
  let activeIqstMirrors = 0;
  let maxActiveIqstMirrors = 0;
  const iqstFanoutContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: iqstFanoutEpisode, status: 200, headers: {} };
        if (url === iqstFanoutUrl) return { data: iqstFanoutHtml, status: 200, headers: {} };
        if (url === "https://pro.iqsmartgames.com/evid/desktop") {
          return { data: "<html>No additional mirrors</html>", status: 200, headers: {} };
        }
        const mirror = iqstMirrorPages.find((item) => item.url === url);
        if (mirror) {
          activeIqstMirrors++;
          maxActiveIqstMirrors = Math.max(maxActiveIqstMirrors, activeIqstMirrors);
          await new Promise((resolve) => setTimeout(resolve, 5));
          activeIqstMirrors--;
          return { data: '<script>var file="' + mirror.media + '";</script>', status: 200, headers: {} };
        }
        throw new Error("Unexpected IQST fan-out URL: " + url);
      },
    },
    cheerio: null,
  };
  const iqstFanoutStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: iqstFanoutContext,
  });
  assert.equal(iqstFanoutStreams.length, iqstMirrorPages.length,
    "IQST should preserve all playable nested mirrors");
  assert.equal(maxActiveIqstMirrors, 1,
    "IQST recursive mirror extraction must not run sibling network requests concurrently");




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


  // Live .bar pages must override stale site_ref values inherited from embed URLs.
  const barEpisodeUrl = "https://m1.multimovies.bar/series/panchayat-5749/season/1/episode/1";
  const barCineverseUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id=101352&s=1&e=1";
  const barProxyUrl = "https://rozgarlelo.modiplay.xyz/proxy.php?p=todayfiles&c=bar-fixture&title=Panchayat&site_ref=https%3A%2F%2Fwww.google.com%2F&noredirect=1";
  const barMediaUrl = "https://cdn.example.test/panchayat/bar-s01e01/master.txt";
  const barMediaAliasUrl = "https://cdn.example.test/panchayat/bar-s01e01/master.m3u8";
  let observedSiteRef = "";
  const barContext = {
    axios: {
      async get(url) {
        if (url === barEpisodeUrl) return { data: '<button data-url="' + barCineverseUrl + '"><span class="server-name">Cineverse</span></button>', status: 200, headers: {} };
        if (url === barCineverseUrl) return { data: '<div class="srv-item" data-url="' + barProxyUrl + '" data-platform="todayfiles" data-code="bar-fixture" data-pname="TodayFiles"></div>', status: 200, headers: {} };
        if (url.startsWith("https://rozgarlelo.modiplay.xyz/proxy.php?")) {
          observedSiteRef = new URL(url).searchParams.get("site_ref") || "";
          return {
            data: '<script>var directSrc="' + barMediaUrl + '";</script>',
            status: 200, headers: {},
          };
        }
        if (url === barMediaUrl || url === barMediaAliasUrl) {
          return {
            data: "#EXTM3U\n" +
              '#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1920x1080\n' +
              "index-1080p.txt\n",
            status: 200, headers: { "content-type": "application/vnd.apple.mpegurl" },
          };
        }
        throw new Error("Unexpected .bar referer test URL: " + url);
      },
    },
    cheerio: null,
  };
  const barStreams = await getStream({ link: barEpisodeUrl, type: "tv", signal: new AbortController().signal, providerContext: barContext });
  assert.equal(observedSiteRef, "https://m1.multimovies.bar/", "Cineverse proxy must use the live MultiMovies parent as site_ref");
  assert.ok(barStreams.some((stream) => stream.link === barMediaAliasUrl && stream.type === "m3u8"), "Cineverse must verify the native .m3u8 alias for a real HLS master served as .txt");

  // HDPlay4u publishes exact intervals used by its Auto skip player.
  const chapterEpisodeUrl = "https://m1.multimovies.bar/series/demo/season/1/episode/1";
  const chapterMediaUrl = "https://cdn.example.test/demo/master.m3u8";
  const hubCloudPageUrl = "https://hdplay4u.tv/series/tt1234567/s-01/ep-01";
  const hubCloudHtml = '<script>window.__PA_PLAY__ = {"item":{"duration_sec":1800}};window.__PA_SKIP__ = {"items":[{"type":"intro","start":306.91,"end":363.99},{"type":"credits","start":1700,"end":null}]};</script>';
  const chapterPageHtml = '<button data-url="' + chapterMediaUrl + '"><span class="server-name">Backup</span></button><button data-url="' + hubCloudPageUrl + '"><span class="server-name">HubCloud</span></button>';
  const chapterContext = {
    axios: {
      async get(url) {
        if (url === chapterEpisodeUrl) return { data: chapterPageHtml, status: 200, headers: {} };
        if (url === hubCloudPageUrl) return { data: hubCloudHtml, status: 200, headers: {} };
        throw new Error("Unexpected HubCloud chapter test URL: " + url);
      },
    },
    cheerio: null,
  };
  const chapterStreams = await getStream({ link: chapterEpisodeUrl, type: "tv", signal: new AbortController().signal, providerContext: chapterContext });
  const chapterStream = chapterStreams.find((stream) => stream.link === chapterMediaUrl);
  assert.deepEqual(chapterStream?.skip, [
    { title: "Intro", from: 306.91, to: 363.99 },
    { title: "Credits", from: 1700, to: 1800 },
  ], "HDPlay4u timestamps should appear as Vega skip chapters");


  // Current Cineverse player embeds a directSrc HLS master as master.txt.
  // Verify the valid text master remains a native HLS stream when its .m3u8 alias is missing.
  const directCineverseUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/movie?id=1824694";
  const directMasterTxt = "https://cdn.example.test/cineverse/master.txt?token=movie";
  const directMasterBody = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1920x1080\nindex-1080.txt";
  const directCineverseHtml =
    '<button data-url="' + directCineverseUrl + '"><span class="server-name">Cineverse</span></button>';
  const directCineverseContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: directCineverseHtml, status: 200, headers: {} };
        if (url === directCineverseUrl) {
          return { data: '<script>var directSrc="' + directMasterTxt + '";</script>', status: 200, headers: {} };
        }
        if (url === directMasterTxt) return { data: directMasterBody, status: 200, headers: {} };
        if (url === directMasterTxt.replace(".txt", ".m3u8")) {
          return { data: "404 Not Found", status: 404, headers: {} };
        }
        throw new Error("Unexpected current Cineverse URL: " + url);
      },
    },
    cheerio: null,
  };
  const directCineverseStreams = await getStream({
    link: episodeUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: directCineverseContext,
  });
  assert.ok(directCineverseStreams.some((stream) =>
    stream.link === directMasterTxt && stream.type === "m3u8"),
  "modern Cineverse should return a verified master.txt as native HLS when no .m3u8 alias exists");

  // Theneozen's current TV evid page advertises StreamHG rather than Vidara.
  // Its packed JWPlayer config contains the actual hls4 HLS URL.
  const currentNeoUrl = "https://streams.theneozen.com/embed/tv/101352/1/1?key=current";
  const currentEvidUrl = "https://pro.theneozen.com/evid/current";
  const currentStreamHgUrl = "https://hanerix.com/e/current-streamhg";
  const currentStreamHgMedia = "https://cdn.example.test/streamhg/current/master.m3u8";
  const currentNeoHtml = '<div data-link="' + currentEvidUrl + '"></div>';
  const currentEvidHtml =
    '<li class="server-item active" data-link="' + currentStreamHgUrl + '">' +
    '<div class="server-name"><span>STREAMHG</span></div></li>';
  const currentPackedStreamHgHtml =
    '<script>eval(function(p,a,c,k,e,d){while(c--)if(k[c])p=p.replace(new RegExp(\'\\\\\\\\b\'+c.toString(a)+\'\\\\\\\\b\',\'g\'),k[c]);return p}(\'var 0={1:"' +
    currentStreamHgMedia + '"};\',36,2,\'links|hls4\'.split(\'|\')));</script>';
  const currentNeoPageHtml =
    '<button data-url="' + currentNeoUrl + '"><span class="server-name">GD mirror</span></button>';
  const currentNeoContext = {
    axios: {
      async get(url) {
        if (url === episodeUrl) return { data: currentNeoPageHtml, status: 200, headers: {} };
        if (url === currentNeoUrl) return { data: currentNeoHtml, status: 200, headers: {} };
        if (url === currentEvidUrl) return { data: currentEvidHtml, status: 200, headers: {} };
        if (url === currentStreamHgUrl) return { data: currentPackedStreamHgHtml, status: 200, headers: {} };
        throw new Error("Unexpected current Theneozen URL: " + url);
      },
    },
    cheerio: null,
  };
  const currentNeoStreams = await getStream({
    link: episodeUrl,
    type: "tv",
    signal: new AbortController().signal,
    providerContext: currentNeoContext,
  });
  assert.ok(currentNeoStreams.some((stream) =>
    stream.link === currentStreamHgMedia && stream.type === "m3u8"),
  "GD Mirror must resolve the current StreamHG mirror from Theneozen's evidence page");

  // MultiMovies currently emits a malformed movie GD Mirror URL with no ID.
  // Rebuild it from the movie's title-specific Cineverse TMDB id.
  const movieDiscoveryUrl = "https://m1.multimovies.bar/movie/avengers-endgame-encore";
  const movieCineverseUrl = "https://rozgarlelo.modiplay.xyz/embed/tmdb/movie?id=1824694";
  const malformedMovieNeoUrl = "https://streams.theneozen.com/embed/movie/?key=movie-key";
  const movieDiscoveryHtml =
    '<button data-id="cine" data-server-index="0" data-url="' + movieCineverseUrl + '">' +
    '<span class="server-name">Cineverse</span></button>' +
    '<button data-id="gd" data-server-index="1" data-url="' + malformedMovieNeoUrl + '">' +
    '<span class="server-name">GD mirror</span></button>';
  const movieDiscoveryContext = {
    axios: {
      async get(url) {
        if (url === movieDiscoveryUrl) return { data: movieDiscoveryHtml, status: 200, headers: {} };
        throw new Error("Unexpected movie discovery URL: " + url);
      },
    },
    cheerio: null,
  };
  const movieServers = await getServers({
    link: movieDiscoveryUrl,
    type: "movie",
    signal: new AbortController().signal,
    providerContext: movieDiscoveryContext,
  });
  const repairedMovieGd = movieServers.find((server) => /gd mirror/i.test(server.name));
  assert.ok(repairedMovieGd, "movie GD Mirror server should remain discoverable");
  assert.equal(new URL(repairedMovieGd.url).pathname, "/embed/movie/1824694",
    "movie GD Mirror must include the valid Cineverse TMDB id in its Theneozen route");
  assert.equal(new URL(repairedMovieGd.url).searchParams.get("key"), "movie-key",
    "movie GD Mirror route must preserve its key");

  console.log("MultiMovies playable-media-only regression tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
