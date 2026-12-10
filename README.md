# Vega Providers

Community providers for Vega: MultiMovies, LiveTGTV, Jio TV Plus and HDHub4u. This repository does not modify Vega App, Vega Desktop, or their players.

## Providers

### MultiMovies
- Browse supported movie and series catalog shelves, genres, networks, and latest episodes.
- Search titles and retrieve metadata, seasons, and episodes.
- Resolve supported source servers into playable media streams and preserve available quality, subtitle, and playback metadata.

### LiveTGTV
- Uses the live TG Hub extended M3U playlist as the authoritative channel catalogue, categories, logos, and stream-source list.
- Builds home shelves from every playlist `group-title` and supports channel search and player-side channel switching.
- Keeps one channel tile per stable channel ID/title while preserving duplicate playlist entries as alternative playback servers.
- Refreshes the playlist immediately before playback so signed stream URLs and short-lived cookies are not reused from the catalogue cache.
- Parses M3U `EXTHTTP`, `EXTVLCOPT`, `KODIPROP`, and URL-pipe headers, preserving semicolons inside User-Agent values.
- Maps HLS/DASH manifest types and supported ClearKey metadata into Vega stream objects.
- Normalizes remote channel logos for Vega Desktop and exposes the channel list in the in-player episode selector.

### Jio TV Plus
- Uses the CNCVerse Bridge Jio TV Plus Stremio-compatible TV catalogue rather than a local M3U or a hardcoded channel list.
- Fetches channel names, Jio artwork/posters, and the current category groups from the profile manifest and catalogue at runtime.
- Includes All Channels and genre shelves, local channel search, and player-side channel switching through Vega's episode selector.
- Resolves the selected opaque `cnc:` channel ID against the live stream endpoint immediately before playback, so the bridge can return fresh stream URLs.
- Preserves playable HLS/DASH alternatives, bridge-provided request headers, quality labels, subtitles and valid ClearKey/Widevine/PlayReady/FairPlay metadata when supplied.
- Skips external/donation links and reports an unavailable channel when CNCVerse returns no playable media stream.
- Lets you change the CNCVerse profile manifest URL in Provider Manager > Jio TV Plus settings. The default is the profile used during integration.

## Install in Vega
1. Open Vega's provider or extension settings.
2. Add this repository as a provider source: https://github.com/MoonDevil1/Vega-providers
3. Refresh the provider list after the GitHub build workflow has completed.
4. Select MultiMovies, LiveTGTV, or Jio TV Plus.

## Development
Provider source code is in providers/; generated Vega bundles are in dist/. Do not edit generated bundles manually. The GitHub Actions build regenerates them from TypeScript source.

Run `npm ci`, `npm run build`, and `npm test` to build and validate the provider bundles. The deterministic LiveTGTV suite covers playlist parsing, semicolon-safe headers, ClearKey metadata, duplicate channel grouping, alternative stream selection, artwork, categories, search, and playback refresh. The Jio TV Plus suite covers CNCVerse manifest loading, category shelves, search, artwork, player-side channel switching, playback URL/header/DRM mapping, and profile settings.

## Compatibility and limitations
- Vega's provider SDK and platform networking implementation define the runtime contract; provider code must not assume browser or Node-only globals are available.
- CNCVerse controls the selected profile's catalogue, logos, and stream availability; some channels may legitimately return no playable stream.
- A bridge-provided `notWebReady` hint is surfaced as stream metadata, but actual playback compatibility depends on Vega's existing player and platform networking support.
- The provider passes through source-provided DRM metadata; it does not decrypt or bypass protected media.
