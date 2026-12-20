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

## LiveTGTV 2 (Windows-focused experiment)

- The catalogue and artwork metadata come from the public LiveTVByTG M3U metadata feed. The provider reads only channel IDs, names, categories, languages and logo URLs from that feed; it never uses that feed's stream URLs or DRM values for playback.
- Initial home shelves are Movies and Kids, with 10 channel cards per request.
- Playback uses the user's own configurable M3U URL (default: TG Hub). The selected channel is matched by exact `tvg-id` first and normalized channel name second.
- Only after selection does the provider fetch the user's playlist and extract the matching stream entry, including its User-Agent, Referer, Origin, Cookie, Authorization and supported ClearKey metadata.
- Website metadata is about 0.8 MB in the checked response and contained 1,264 records, each with a `tvg-id` and `tvg-logo`. The homepage's 2,126 figure is not the count of that specific M3U endpoint.
- Vega Desktop currently enforces an 8 MB maximum for a provider HTTP response. The provider does not bypass this application limit; a user's playback M3U larger than that still needs a Desktop-level change or a source that supports safe range/chunk requests.
- This provider is separate from LiveTGTV and does not change the existing LiveTGTV or Jio TV Plus modules.
