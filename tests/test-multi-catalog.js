const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { catalog, genres } = require("../dist/multi/catalog.js");
const { getPosts, getSearchPosts } = require("../dist/multi/posts.js");
const { getMeta } = require("../dist/multi/meta.js");

const landingPage = '<a href="https://catalog.example.test/">Visit MultiMovies</a>';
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
let activeListingPage = listingPage;
const providerContext = {
  cheerio,
  axios: {
    get: async (url) => {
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
      return { data: activeListingPage, status: 200 };
    },
  },
};

// Match Vega's mobile sandbox, where provider pages are loaded through the
// sandboxed native fetch implementation rather than Axios.
const originalFetch = global.fetch;
global.fetch = async (url) => {
  const requestUrl = new URL(String(url));
  requests.push(requestUrl);
  return {
    ok: true, status: 200, statusText: "OK",
    text: async () => requestUrl.pathname === "/episodes" ? episodesPage : activeListingPage,
  };
};

(async () => {
  const expectedHomeCategories = [
    ["Recently Added Movies", "latest-movies"],
    ["Recently Added Series", "latest-series"],
    ["Most Watched", "most-watched"],
    ["Top Rated", "top-rated"],
    ["Latest Episodes", "episodes"],
  ];
  assert.deepEqual(
    catalog.map((item) => [item.title, item.filter]),
    expectedHomeCategories,
    "homepage must contain exactly the five requested MultiMovies categories in order",
  );
  for (const filter of ["episodes", "trending", "provider/amazon-prime", "provider/netflix", "genre/action", "genre/anime-series"]) {
    assert.ok(genres.some((item) => item.filter === filter), "browse genres must expose " + filter);
  }
  for (const filter of ["provider/amazon-prime", "provider/netflix", "genre/action", "genre/anime-series"]) {
    assert.ok(genres.some((item) => item.filter === filter), "browse genres must expose " + filter);
  }
  assert.ok(catalog.length <= 8, "home catalog must stay small to avoid a large concurrent request burst");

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
    assert.equal(posts[0].link, "https://catalog.example.test/movie/sample-title");
    assert.equal(requests.length, 1);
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
  assert.equal(lazyPosts[0].image, "https://catalog.example.test/poster-original.jpg",
    "data-original must win over a transparent lazy-load placeholder in src");
  assert.equal(lazyPosts[1].image, "https://catalog.example.test/poster-large.jpg",
    "the highest-resolution source srcset candidate should be selected");
  assert.equal(lazyPosts[2].image, "https://catalog.example.test/poster-background.jpg",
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
  assert.equal(heroPosts[0].image, "https://catalog.example.test/hero-poster.jpg",
    "hero-slide fallback must resolve its own poster element");

  activeListingPage = listingPage;

  requests.length = 0;
  const latestEpisodes = await getPosts({ filter: "episodes", page: 1, providerContext });
  assert.equal(requests[0].pathname, "/episodes");
  assert.equal(latestEpisodes.length, 1, "latest episodes page should parse episode-preview cards");
  assert.equal(latestEpisodes[0].title, "Sample Show - S1 · E2 - Episode Two");
  assert.equal(latestEpisodes[0].link, "https://catalog.example.test/series/sample-show/season/1/episode/2");
  assert.equal(latestEpisodes[0].image, "https://catalog.example.test/episode.jpg");

  requests.length = 0;
  const results = await getSearchPosts({
    searchQuery: "sample title",
    page: 3,
    providerContext,
  });
  assert.equal(results.length, 1);
  assert.equal(requests[0].pathname, "/catalog");
  assert.equal(requests[0].searchParams.get("q"), "sample title");
  assert.equal(requests[0].searchParams.get("page"), "3");

  const movieMeta = await getMeta({
    link: "https://catalog.example.test/movie/og-sample",
    providerContext,
  });
  assert.equal(movieMeta.title, "Sample Movie");
  assert.equal(movieMeta.image, "https://images.example.test/sample.jpg");
  assert.equal(movieMeta.synopsis, "Sample synopsis.");
  assert.equal(movieMeta.type, "movie");

  const seriesMeta = await getMeta({
    link: "https://catalog.example.test/series/og-sample",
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
  global.fetch = async (url) => {
    fallbackRequests.push(new URL(String(url)));
    return {
      ok: true, status: 200, statusText: "OK",
      text: async () => listingPage,
    };
  };
  const fallbackContext = {
    cheerio,
    axios: {
      get: async (url) => {
        if (url === "https://multimovies.wtf/") {
          return { data: "<html><body>No domain link</body></html>", status: 200 };
        }
        return { data: "<html><body>Landing</body></html>", status: 200 };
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
  assert.equal(fallbackRequests[0].origin, "https://m1.multimovies.bar",
    "MultiMovies must use the live canonical .bar host without a redirect");
  assert.equal(fallbackPosts[0].link, "https://m1.multimovies.bar/movie/sample-title");

  global.fetch = originalFetch;
  console.log("MultiMovies catalog and Open Graph metadata regression tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
