# Vega Providers

Community providers for Vega.

## LiveTGTV

- Source: [TG Hub M3U playlist](https://tghub.lindahicks827.workers.dev/)
- Home shelves: Movies and Kids; the in-player channel selector retains the playlist's full category list.
- Home shelves remain limited to Movies and Kids; channel cards, category results, and search results are returned in pages of 10.
- The first catalogue request builds a compact metadata-only index (channel ID, title, category, language, logo, and TVG ID); it never stores stream URLs or request headers.
- The compact index is cached for five minutes in memory and, when supported by the Vega runtime, in its key-value store. Loading the next page reads that index instead of requesting the playlist again.
- `providers/livetgtv/api.ts` exposes API-style JSON records and paginated queries with category/language filtering, search, and category discovery.
- Playback is separate: selecting a channel fetches the latest TG Hub playlist with cache-busting and extracts only that channel's current stream entry, preserving headers, duplicate source alternatives, and supported ClearKey metadata.
- Playlist responses are decoded as UTF-8 from ArrayBuffer for Desktop compatibility; the same provider functions are used by Vega Mobile.

TG Hub currently returns one complete M3U document, not a paginated JSON API, and ignores byte-range requests. Therefore the first metadata refresh and each selected-channel playback refresh still download the complete playlist. The provider does not turn that complete response into 1,201 stream objects: the catalogue keeps only compact metadata, each home/category/search response sends at most 10 cards, and playback retains only the selected channel's stream data.

## Jio TV Plus

Jio TV Plus continues to use the configured CNCVerse manifest profile. Its implementation is unchanged by the LiveTGTV adapter.
