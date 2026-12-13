const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { catalog, genres } = require("../dist/multi/catalog.js");
const { getPosts, getSearchPosts } = require("../dist/multi/posts.js");
const { getMeta } = require("../dist/multi/meta.js");

const landingPage = '<a href="https://m1.multimovies.bar/">Visit MultiMovies</a>';
const listingPage =
  '<article class="poster-card">' +
  '<a class="poster-art" href="/movie/sample-title"><img src="/poster.jpg" alt="Sample Title"></a>' +
  '<div class="poster-caption"><a href="/movie/sample-title">Sample Title</a></div>' +
  '</article>';
const tmdbMovieListingPage =
  '<article class="poster-card">' +
  '<a class="poster-art" href="/movie/tmdb-movie"><img src="https://image.tmdb.org/t/p/w500/movie-poster.jpg" alt="TMDB Movie"></a>' +
  '<div class="poster-caption"><a href="/movie/tmdb-movie">TMDB Movie</a></div></article>';
const tmdbSeriesListingPage =
  '<article class="poster-card">' +
  '<a class="poster-art" href="/series/tmdb-series"><img src="https://image.tmdb.org/t/p/w500/series-poster.jpg" alt="TMDB Series"></a>' +
  '<div class="poster-caption"><a href="/series/tmdb-series">TMDB Series</a></div></article>';
const heroListingPage =
  '<article class="cinema-slide"><a class="button-light" href="/movie/hero-movie">Watch</a>' +
  '<img class="cinema-backdrop" src="/hero-poster.jpg" alt="Hero Movie"><h1>Hero Movie</h1></article>';
const lazyListingPage =
  '<article class="poster-card">' +
  '<a class="poster-art" href="/movie/lazy-poster"><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" data-original="/poster-original.jpg" alt="Lazy Poster"></a>' +
  '<div class="poster-caption"><a href="/movie/lazy-poster">Lazy Poster</a></div>' +
  '</article>' +
  '<article class="poster-card">' +
  '<a class="poster-art" href="/movie/srcset-poster"><picture><source data-srcset="/poster-small.jpg 300w, /poster-large.jpg 900w"><img src="/placeholder.jpg" alt="Srcset Poster"></picture></a>' +
  '<div class="poster-caption"><a href="/movie/srcset-poster">Srcset Poster</a></div>' +
  '</article>' +
  '<article class="poster-card">' +
  '<a class="poster-art" href="/movie/background-poster"><div class="poster-artwork" style="background-image: url(\'/poster-background.jpg\')"></div></a>' +
  '<div class="poster-caption"><a href="/movie/background-poster">Background Poster</a></div>' +
  '</article>';

const episodesPage =
  '<div class="recent-episode-grid">' +
  '<a class="episode-preview" href="/series/sample-show/season/1/episode/2">' +
  '<div><img src="/episode.jpg" alt=""><span>S1 · E2</span></div>' +
  '<h3>Sample Show</h3><p>Episode Two</p></a></div>';

const requests = [];
const requestConfigs = [];
let activeListingPage = listingPage;
const providerContext = {
  commonHeaders: { "User-Agent": "Vega Desktop Test" },
  cheerio,
  axios: {
    get: async (url, config = {}) => {
      const requestUrl = new URL(String(url));
      requestConfigs.push(config);
      if (url === "https://multimovies.wtf/") return { data: landingPage, status: 200 };
      if (url.endsWith("/movie/og-sample")) {
        return { data: '<html><head>' +
          '<meta property="og:title" content="Sample Movie - MultiMovies 2.0">' +
          '<meta property="og:type" content="video.movie">' +
          '<meta property="og:image" content="https://images.example.test/sample.jpg">' +
          '<meta property="og:description" content="Sample synopsis.">' +
          '</head><body></body></html>', status: 200 };
      }
      if (url.endsWith("/series/og-sample")) {
        return { data: '<html><head>' +
          '<meta property="og:title" content="Sample Series - MultiMovies 2.0">' +
          '<meta property="og:type" content="video.tv_show">' +
          '<meta property="og:image" content="https://images.example.test/series.jpg">' +
          '<meta property="og:description" content="Series synopsis.">' +
          '</head><body></body></html>', status: 200 };
      }
      requests.push(requestUrl);
      return {
        data: requestUrl.pathname === "/episodes" ? episodesPage : activeListingPage,
        status: 200,
      };
    },
  },
};

(async () => {
  const expectedHomeCategories = [
    ["Movies", "movies"],
    ["Series", "series"],
  ];
  assert.deepEqual(
    catalog.map((item) => [item.title, item.filter]),
    expectedHomeCategories,
    "homepage must contain only the canonical Movies and Series categories",
  );
  assert.ok(!catalog.some((item) => /preview|episode/i.test(item.title + " " + item.filter)),
    "episode previews must not appear as a homepage category");
  for (const filter of ["trending", "provider/amazon-prime", "provider/netflix", "genre/action", "genre/anime-series"]) {
    assert.ok(genres.some((item) => item.filter === filter), "browse genres must expose " + filter);
  }
  assert.equal(new Set(catalog.map((item) => item.filter)).size, catalog.length,
    "home catalog must not contain duplicate filters");

  const cases = [
    ["latest-movies", "/catalog", "type", "movie", "sort", "latest"],
    ["latest-series", "/catalog", "type", "tv", "sort", "latest"],
    ["most-watched", "/catalog", "sort", "views"],
    ["top-rated", "/catalog", "sort", "rating"],
    ["featured", "/catalog", "featured", "1"],
    ["movies", "/movies", null, null],
    ["series", "/series", null, null],
    ["top-imdb-movies", "/movies", "sort", "imdb"],
    ["top-imdb-series", "/series", "sort", "imdb"],
    ["genre/action", "/genre/action", null, null],
    ["provider/amazon-prime", "/provider/amazon-prime", null, null],
  ];

  for (const [filter, pathname, queryKey, queryValue, extraKey, extraValue] of cases) {
    requests.length = 0;
    const posts = await getPosts({ filter, page: 2, providerContext });
    assert.equal(posts.length, 1, filter + " should parse the poster card");
    assert.equal(posts[0].title, "Sample Title");
    assert.equal(posts[0].link, "https://m1.multimovies.bar/movie/sample-title");
    assert.equal(requests.length, 1);
    assert.equal(requestConfigs[requestConfigs.length - 1].headers["User-Agent"], "Vega Desktop Test",
      "catalog requests must use Vega's platform User-Agent");
    assert.equal(requests[0].pathname, pathname);
    assert.equal(requests[0].searchParams.get("page"), "2");
    if (queryKey) assert.equal(requests[0].searchParams.get(queryKey), queryValue);
    if (extraKey) assert.equal(requests[0].searchParams.get(extraKey), extraValue);
    if (filter === "top-imdb-movies" || filter === "top-imdb-series") {
      assert.equal(requests[0].searchParams.get("top"), "1");
    }
  }

  activeListingPage = lazyListingPage;
  const lazyPosts = await getPosts({ filter: "latest-movies", page: 1, providerContext });
  assert.equal(lazyPosts.length, 3, "all homepage card layouts should be parsed");
  assert.equal(lazyPosts[0].image, "https://m1.multimovies.bar/poster-original.jpg",
    "data-original must win over a transparent lazy-load placeholder in src");
  assert.equal(lazyPosts[1].image, "https://m1.multimovies.bar/poster-large.jpg",
    "the highest-resolution source srcset candidate should be selected");
  assert.equal(lazyPosts[2].image, "https://m1.multimovies.bar/poster-background.jpg",
    "CSS background-image artwork should be extracted when a card has no img element");
  activeListingPage = listingPage;

  activeListingPage = tmdbMovieListingPage;
  const tmdbMovies = await getPosts({ filter: "latest-movies", page: 1, providerContext });
  assert.equal(tmdbMovies.length, 1);
  assert.equal(tmdbMovies[0].image, "https://image.tmdb.org/t/p/w500/movie-poster.jpg",
    "keep TMDB URLs native so Vega Desktop can generate its own thumbnail srcset");

  activeListingPage = tmdbSeriesListingPage;
  const tmdbSeries = await getPosts({ filter: "latest-series", page: 1, providerContext });
  assert.equal(tmdbSeries.length, 1);
  assert.equal(tmdbSeries[0].image, "https://image.tmdb.org/t/p/w500/series-poster.jpg",
    "series shelf posters must retain native TMDB image URLs");

  activeListingPage = tmdbMovieListingPage;
  const tmdbSearchResults = await getSearchPosts({ searchQuery: "tmdb movie", page: 1, providerContext });
  assert.equal(tmdbSearchResults.length, 1);
  assert.equal(tmdbSearchResults[0].image, "https://image.tmdb.org/t/p/w500/movie-poster.jpg",
    "search-result posters must retain native TMDB image URLs");

  activeListingPage = heroListingPage;
  const heroPosts = await getPosts({ filter: "featured", page: 1, providerContext });
  assert.equal(heroPosts.length, 1, "hero-slide fallback should remain usable when poster cards are absent");
  assert.equal(heroPosts[0].image, "https://m1.multimovies.bar/hero-poster.jpg",
    "hero-slide fallback must resolve its own poster element");

  activeListingPage = listingPage;

  requests.length = 0;
  const latestEpisodes = await getPosts({ filter: "episodes", page: 1, providerContext });
  assert.equal(requests[0].pathname, "/episodes");
  assert.equal(latestEpisodes.length, 1, "latest episodes page should parse episode-preview cards");
  assert.equal(latestEpisodes[0].title, "Sample Show - S1 · E2 - Episode Two");
  assert.equal(latestEpisodes[0].link, "https://m1.multimovies.bar/series/sample-show/season/1/episode/2");
  assert.equal(latestEpisodes[0].image, "https://m1.multimovies.bar/episode.jpg");

  requests.length = 0;
  const results = await getSearchPosts({
    searchQuery: "sample title",
    page: 3,
    providerContext,
  });
  assert.equal(results.length, 1);
  assert.equal(requests[0].pathname, "/catalog");
  assert.equal(requestConfigs[requestConfigs.length - 1].headers["User-Agent"], "Vega Desktop Test",
    "search requests must use Vega's platform User-Agent");
  assert.equal(requests[0].searchParams.get("q"), "sample title");
  assert.equal(requests[0].searchParams.get("page"), "3");

  const movieMeta = await getMeta({
    link: "https://m1.multimovies.bar/movie/og-sample",
    providerContext,
  });
  assert.equal(movieMeta.title, "Sample Movie");
  assert.equal(movieMeta.image, "https://images.example.test/sample.jpg");
  assert.equal(movieMeta.synopsis, "Sample synopsis.");
  assert.equal(movieMeta.type, "movie");

  const seriesMeta = await getMeta({
    link: "https://m1.multimovies.bar/series/og-sample",
    providerContext,
  });
  assert.equal(seriesMeta.title, "Sample Series");
  assert.equal(seriesMeta.type, "series");
  assert.equal(seriesMeta.linkList.length, 1);
  assert.ok(seriesMeta.linkList[0].episodesLink);

  // The legacy .courses host now redirects to .bar. Exercise the no-discovery
  // path so Desktop can use the canonical host directly instead of relying on
  // a cross-host redirect in its checked provider network bridge.
  const fallbackRequests = [];
  const fallbackContext = {
    cheerio,
    axios: {
      get: async (url) => {
        if (url === "https://multimovies.wtf/") {
          return { data: "<html><body>No domain link</body></html>", status: 200 };
        }
        fallbackRequests.push(new URL(String(url)));
        return { data: listingPage, status: 200 };
      },
    },
  };
  const fallbackPosts = await getPosts({
    filter: "latest-movies",
    page: 1,
    providerContext: fallbackContext,
  });
  assert.equal(fallbackPosts.length, 1,
    "MultiMovies must return home posts when domain discovery has no usable link");
  assert.equal(fallbackRequests.length, 1,
    "MultiMovies should issue only the listing request and skip legacy host discovery");
  assert.equal(fallbackRequests[0].origin, "https://m1.multimovies.bar",
    "MultiMovies must use the live canonical .bar host without a redirect");
  assert.equal(fallbackPosts[0].link, "https://m1.multimovies.bar/movie/sample-title");

  const paginationCache = new Map();
  const paginationRequests = [];
  const paginationContext = {
    cheerio,
    commonHeaders: {},
    kvStore: {
      get: async (key) => paginationCache.get(key),
      set: async (key, value) => paginationCache.set(key, value),
    },
    axios: {
      get: async (url) => {
        const requestUrl = new URL(String(url));
        if (requestUrl.origin === "https://multimovies.wtf") return { data: landingPage, status: 200 };
        paginationRequests.push(requestUrl);
        const firstIndex = (Number(requestUrl.searchParams.get("page") || "1") - 1) * 12;
        const cards = Array.from({ length: 12 }, (_item, index) => {
          const number = firstIndex + index + 1;
          return '<article class="poster-card"><a class="poster-art" href="/movie/pagination-' + number +
            '"><img src="/poster-' + number + '.jpg" alt="Pagination ' + number +
            '"></a><div class="poster-caption"><a href="/movie/pagination-' + number +
            '">Pagination ' + number + '</a></div></article>';
        }).join("");
        return { data: cards, status: 200 };
      },
    },
  };
  const firstTen = await getPosts({ filter: "latest-movies", page: 1, providerContext: paginationContext });
  const nextTen = await getPosts({ filter: "latest-movies", page: 2, providerContext: paginationContext });
  assert.equal(firstTen.length, 10, "MultiMovies pages should return ten posts");
  assert.equal(nextTen.length, 10, "the next Vega page should return the next ten posts");
  assert.equal(firstTen[0].title, "Pagination 1");
  assert.equal(firstTen[9].title, "Pagination 10");
  assert.equal(nextTen[0].title, "Pagination 11",
    "posts remaining on an upstream page must not be skipped between Vega pages");
  assert.equal(nextTen[9].title, "Pagination 20");
  assert.deepEqual(paginationRequests.map((url) => url.searchParams.get("page")), ["1", "2"],
    "cached upstream pages should be reused while fetching only the next required source page");

  const emptyCache = new Map();
  const emptyRequests = [];
  const emptyContext = {
    cheerio,
    commonHeaders: {},
    kvStore: {
      get: async (key) => emptyCache.get(key),
      set: async (key, value) => emptyCache.set(key, value),
    },
    axios: {
      get: async (url) => {
        emptyRequests.push(String(url));
        return { data: "<html><body>No listing cards</body></html>", status: 200 };
      },
    },
  };
  await getPosts({ filter: "movies", page: 1, providerContext: emptyContext });
  assert.equal(emptyRequests.length, 1,
    "an empty upstream page must stop pagination after one request");

  console.log("MultiMovies catalog and Open Graph metadata regression tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
