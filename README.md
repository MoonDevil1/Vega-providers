# Vega Providers

Community providers for Vega.

## LiveTGTV

- Source: [TG Hub M3U playlist](https://tghub.lindahicks827.workers.dev/)
- Home shelves: Movies and Kids; the in-player channel selector retains the playlist's full category list.
- Channel cards are returned in pages of 10.
- The catalogue cache stores only channel identity and artwork metadata, never expiring stream URLs.
- Playback refreshes the TG Hub playlist with a unique cache-busting query and parses only the selected channel's entries, preserving playlist headers and supported ClearKey metadata.
- Playlist requests use binary-safe UTF-8 decoding for Vega Desktop's HTTP bridge.

The TG Hub URL returns one complete M3U document. The provider cannot fetch a true byte-range channel slice unless the upstream endpoint supports HTTP Range or exposes a channel lookup API; it therefore downloads the document for catalogue refresh and for each selected-channel playback refresh.

## Jio TV Plus

Jio TV Plus continues to use the configured CNCVerse manifest profile. Its implementation is unchanged by the LiveTGTV restoration.
