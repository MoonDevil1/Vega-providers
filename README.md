# Vega Providers

Community providers for Vega.

## LiveTGTV

- Source: [TG Hub M3U playlist](https://tghub.lindahicks827.workers.dev/)
- Home shelves: Movies and Kids; the in-player channel selector retains the playlist's full category list.
- Channel cards are returned in pages of 10.
- `providers/livetgtv/api.ts` adapts M3U entries into normalized JSON records: `id`, `name`, `category`, `language`, `logo`, and `tvgId`.
- The JSON adapter supports category/language filtering, search, channel lookup, and category discovery; catalogue records never include expiring stream URLs or request headers.
- Playback resolves the selected channel against a fresh TG Hub playlist with a unique cache-busting query, preserving playlist headers, duplicate source alternatives, and supported ClearKey metadata.
- Playlist requests use binary-safe UTF-8 decoding for Vega Desktop's HTTP bridge.

The TG Hub URL returns one complete M3U document, not a JSON API. The adapter runs inside the provider and presents API-style JSON records to Vega. The provider cannot fetch a true byte-range channel slice unless the upstream endpoint supports HTTP Range or exposes a channel lookup API, so it downloads the full M3U for catalogue refresh and fresh playback resolution.

## Jio TV Plus

Jio TV Plus continues to use the configured CNCVerse manifest profile. Its implementation is unchanged by the LiveTGTV adapter.
