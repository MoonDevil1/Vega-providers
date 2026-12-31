# Vega Providers

Community providers for Vega.


## Castle TV

- Standalone Castle TV integration using Castle's own API at `https://api.hlowb.com`; it does not call CNCVerse or depend on a CNCVerse manifest.
- Supports home shelves, search, title metadata, season/episode navigation, subtitles returned by Castle, and HLS playback links with the Castle request headers.
- Castle API responses are AES-CBC encrypted. Configure the authorized Castle API key suffix in the provider's settings before using catalogue, search, metadata, or playback. The suffix is deliberately not bundled or copied from another app.
- Catalogue artwork and titles are supplied by Castle; no external catalogue bridge is used.
- Playback currently exposes the source URL and its upstream headers directly. Multi-audio track extraction and adaptive quality expansion remain future work.

## LiveTGTV

- Catalogue metadata and playlist fallback streams come from the LiveTVByTG extended M3U: [primary playlist](https://livetvbytg.lovable.app/api/public/playlist.m3u). Automatic fallback endpoints are `/playlist.m3u` and `/tv.m3u`.
- The playlist endpoint returns M3U text, not JSON. It supplies channel IDs (`tvg-id`), names, categories, languages, logos, stream URLs, headers and supported ClearKey metadata. Catalogue generation parses only compact channel summaries; stream URLs and headers are not included in catalogue cards.
- Playback first requests the separate channel-detail JSON endpoint: `https://livetvbytg.lovable.app/api/public/channels/{tvg-id}`. It resolves fresh source URLs and DRM metadata for the selected channel. If that endpoint has no usable source, the provider refreshes the M3U and extracts only the selected channel's entry.
- The playlist URL and detail-API base are independent constants in `channels.ts`; do not derive one from the other. They currently share the same host but have different paths and response formats.
- The live primary M3U response measured 896,300 bytes (0.855 MiB) and contained 1,253 `#EXTINF` entries. That is about 10.7% of Vega Desktop's 8 MiB provider-response limit, so this specific response is currently below the limit. Recheck when the playlist grows; catalogue paging limits the provider's returned cards but cannot shrink the upstream HTTP response.
- Home shelves remain limited to Movies and Kids; channel cards, category results, and search results are returned in pages of 10.

The public `/api/public/channels` endpoint is a separate JSON directory (currently 143 records), while `/api/public/channels/{id}` returns the selected channel's detail JSON. Neither should be mistaken for the M3U playlist endpoint.


## Jio TV Plus

Jio TV Plus continues to use the configured CNCVerse manifest profile. Its implementation is unchanged by the LiveTGTV adapter.

## LiveTGTV 2 (Windows-focused experiment)

- The catalogue and artwork metadata come from the public LiveTVByTG M3U metadata feed. The provider reads only channel IDs, names, categories, languages and logo URLs from that feed; it never uses that feed's stream URLs or DRM values for playback.
- Initial home shelves are Movies and Kids, with 10 channel cards per request.
- Playback uses the user's own configurable M3U URL (default: TG Hub). The selected channel is matched by exact `tvg-id` first and normalized channel name second.
- Only after selection does the provider fetch the user's playlist and extract the matching stream entry, including its User-Agent, Referer, Origin, Cookie, Authorization and supported ClearKey metadata.
- Website metadata is about 0.855 MiB in the checked response and contained 1,253 records, each with a `tvg-id` and `tvg-logo`. The homepage's 2,126 figure is not the count of that specific M3U endpoint.
- Vega Desktop currently enforces an 8 MB maximum for a provider HTTP response. The provider does not bypass this application limit; a user's playback M3U larger than that still needs a Desktop-level change or a source that supports safe range/chunk requests.
- This provider is separate from LiveTGTV and does not change the existing LiveTGTV or Jio TV Plus modules.
