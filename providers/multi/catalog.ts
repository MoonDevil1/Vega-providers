import { Catalog, ProviderContext } from "../types";
import { getBaseUrl } from "../getBaseUrl";

// Discover and persist the canonical host before Vega Desktop requests each
// homepage shelf in a separate provider execution.
export async function catalog(params?: { providerContext?: ProviderContext }): Promise<Catalog[]> {
  const context = params?.providerContext;
  if (context) await getBaseUrl("multi", context.axios, context.cheerio);
  return [
    { title: "Recently Added Movies", filter: "latest-movies" },
    { title: "Recently Added Series", filter: "latest-series" },
    { title: "Most Watched", filter: "most-watched" },
    { title: "Top Rated", filter: "top-rated" },
    { title: "Latest Episodes", filter: "episodes" },
  ];
}

export const genres: Catalog[] = [
  { title: "Latest Episodes", filter: "episodes" },
  { title: "Trending", filter: "trending" },
  { title: "Bollywood Movies", filter: "genre/bollywood-movies" },
  { title: "Hollywood", filter: "genre/hollywood" },
  { title: "South Indian", filter: "genre/south-indian" },
  { title: "Punjabi", filter: "genre/punjabi" },
  { title: "Amazon Prime", filter: "provider/amazon-prime" },
  { title: "Disney Hotstar", filter: "provider/disney-hotstar" },
  { title: "Jio OTT", filter: "provider/jio-ott" },
  { title: "K-drama", filter: "provider/k-drama" },
  { title: "MX Player", filter: "provider/mx-player" },
  { title: "Netflix", filter: "provider/netflix" },
  { title: "Sony Liv", filter: "provider/sony-liv" },
  { title: "Zee 5", filter: "provider/zee-5" },
  { title: "Hindi Dub Anime", filter: "genre/anime-hindi" },
  { title: "Anime Movies", filter: "genre/anime-movies" },
  { title: "Anime Series", filter: "genre/anime-series" },
  { title: "Cartoon Network", filter: "genre/cartoon-network" },
  { title: "Disney Channel", filter: "genre/disney-channel" },
  { title: "Disney XD", filter: "genre/disney-xd" },
  { title: "Hungama", filter: "genre/hungama" },
  { title: "Nick", filter: "genre/nick" },
  { title: "Pogo", filter: "genre/pogo" },
  { title: "Action", filter: "genre/action" },
  { title: "Adventure", filter: "genre/adventure" },
  { title: "Animation", filter: "genre/animation" },
  { title: "Comedy", filter: "genre/comedy" },
  { title: "Crime", filter: "genre/crime" },
  { title: "Horror", filter: "genre/horror" },
  { title: "Mystery", filter: "genre/mystery" },
  { title: "Romance", filter: "genre/romance" },
  { title: "Thriller", filter: "genre/thriller" },
];
