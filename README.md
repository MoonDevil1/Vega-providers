# Vega Providers

Community providers for Vega. This repository currently publishes MultiMovies and LiveTGTV. It does not modify Vega App, Vega Desktop, or their players.

## Providers

### MultiMovies

- Browse the supported movie and series catalog shelves, genres, networks, and latest episodes.
- Search titles and retrieve metadata, seasons, and episodes.
- Resolve supported source servers into playable media streams and preserve available quality, subtitle, and playback metadata.
- Uses the current MultiMovies domain discovered from its landing page.

### LiveTGTV

- Uses the public playlist endpoint at https://livetgtv.lovable.app/api/public/playlist.m3u as the only channel catalogue and stream source.
- Parses the full 1,200+ entry extended M3U playlist, including tvg-id, tvg-name, tvg-logo, and group-title.
- Groups exact same-name channel records into one channel tile while retaining each unique provider URL as a selectable Vega server, including records that use different tvg-id values.
- Keeps Vega Desktop's no-argument category and language filters aligned with every current playlist group, with live playlist discovery when a provider context is available.
- Preserves per-channel HTTP user-agent and cookie metadata from EXT-VLCOPT and EXTHTTP tags.
- Preserves HLS and DASH/MPD types and playlist-supplied ClearKey metadata for Vega's existing player.
- Uses playlist categories for catalogue filters and local search; it does not call LiveTGTV channel APIs or watch-page resolvers.
- Refreshes the playlist when playback starts so expiring stream URLs and cookies are not reused from the short-lived catalogue cache.
- Does not modify Vega Desktop, Vega App, or the player.

## Install in Vega

1. Open Vega's provider or extension settings.
2. Add this repository as a provider source: https://github.com/MoonDevil1/Vega-providers
3. Refresh the provider list after the GitHub build workflow has completed.
4. Select MultiMovies or LiveTGTV.

## Development

Provider source code is in providers/; generated Vega bundles are in dist/. Do not edit generated bundles manually. The GitHub Actions build regenerates them from TypeScript source.

Run npm ci, npm run build, and npm test to build and validate the provider bundles.

For the live, network-dependent provider smoke test, run npm run test:integration.

The deterministic regression suite covers 1,200+ channel parsing, alternate-provider grouping across separate M3U records, channel logo metadata, dynamic category filters, per-channel headers and cookies, HLS/DASH stream metadata, playlist-provided ClearKey metadata, and fresh playback resolution, plus MultiMovies catalog, episode and stream extraction.

## Compatibility and limitations

- Vega's provider SDK and platform networking implementation define the runtime contract; provider code must not assume browser or Node-only globals are available.
- The public playlist and its stream hosts can change without notice. CI fixtures protect known parser behaviour but do not guarantee every live stream remains available.
- The provider passes supported media and playback metadata to Vega's existing player; it does not replace the player.
