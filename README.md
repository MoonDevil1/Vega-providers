# Vega Providers

Community providers for Vega: MultiMovies, LiveTGTV and JioTV Plus. This repository does not modify Vega App, Vega Desktop, or their players.

## Providers

### MultiMovies
- Browse supported movie and series catalog shelves, genres, networks, and latest episodes.
- Search titles and retrieve metadata, seasons, and episodes.
- Resolve supported source servers into playable media streams and preserve available quality, subtitle, and playback metadata.

### LiveTGTV
- Uses the public extended M3U playlist as its channel catalogue and stream source.
- Groups same-name channel records into one tile while retaining each unique provider URL as a selectable Vega server.
- Uses one All Channels home row in Vega Desktop to avoid the app launching a separate full-playlist download for every category row in parallel; channel category labels remain visible on cards.
- Keeps raster logos on their original playlist image hosts and converts only SVG logos to PNG.
- Preserves channel categories, HLS/DASH types, per-channel user-agent/cookie headers, and playlist-provided ClearKey metadata.
- Refreshes stream metadata when playback starts so expiring signed URLs and cookies are not reused.

### JioTV Plus
- Fetches Jio's live channel list dynamically, including channel IDs, logos, categories, languages, and HD/SD metadata.
- Builds category shelves and language filters from the current channel catalogue.
- Provides in-player channel switching: the opened channel is the first playable item, and Vega's episode selector contains All Channels plus category groups. Selecting a different channel does not require returning to the catalogue.
- Uses OTP sign-in from Provider Manager > JioTV Plus settings. The session is stored in the provider's isolated key-value storage; playback remains subject to the signed-in account's Jio entitlements.
- Resolves fresh Auto/High/Medium/Low HLS links and returns Widevine metadata when Jio supplies a DASH manifest and license URL.
- Does not use a static M3U playlist or hardcode the channel list.

## Install in Vega
1. Open Vega's provider or extension settings.
2. Add this repository as a provider source: https://github.com/MoonDevil1/Vega-providers
3. Refresh the provider list after the GitHub build workflow has completed.
4. Select MultiMovies, LiveTGTV, or JioTV Plus.

## Development
Provider source code is in providers/; generated Vega bundles are in dist/. Do not edit generated bundles manually. The GitHub Actions build regenerates them from TypeScript source.

Run npm ci, npm run build, and npm test to build and validate the provider bundles. The deterministic JioTV Plus suite covers catalogue categories, language filters, search, player-side channel switching, OTP flow, and playback link mapping.

## Compatibility and limitations
- Vega's provider SDK and platform networking implementation define the runtime contract; provider code must not assume browser or Node-only globals are available.
- Jio may change its API, authentication flow, channel catalogue, logos, or stream response. Premium channels still require the corresponding Jio account entitlement.
- The provider passes supported media, request headers, and DRM metadata to Vega's existing player; it does not replace the player.
