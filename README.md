# Vega Providers

Community providers for [Vega](https://github.com/vega-org/vega-app). This repository currently publishes **MultiMovies** and **LiveTGTV**. It does not modify Vega App, Vega Desktop, or their players.

## Providers

### MultiMovies

- Browse the supported movie and series catalog shelves, genres, networks, and latest episodes.
- Search titles and retrieve metadata, seasons, and episodes.
- Resolve supported source servers into playable media streams and preserve available quality, subtitle, and playback metadata.
- Uses the current MultiMovies domain discovered from its landing page.

### LiveTGTV

- Uses LiveTGTV's official V1 website channel directory at /api/public/channels as the only channel catalogue source; no M3U playlist is used.
- Exposes V1 categories and language filters as static Vega catalogue entries, because Vega loads catalog and genres without a provider context.
- Supports channel search through the site's search API, category/language filtering, official channel IDs, names, categories, languages, tags, and logos.
- Uses the site's `q`, `category`, and `lang` query parameters for search, category browsing, and language filters.
- Resolves signed stream URLs and ClearKey metadata through the site's public channel-details API, with a fallback to the official watch-page resolver for channels such as Sony MAX HD. Relative same-origin proxy URLs are converted to absolute URLs before being passed to Vega.
- Does not bypass authentication or DRM; protected streams are returned only when the site supplies supported playback details.

## Install in Vega

1. Open Vega's provider or extension settings.
2. Add this repository as a provider source: `https://github.com/MoonDevil1/Vega-providers`.
3. Refresh the provider list after the GitHub build workflow has completed.
4. Select **MultiMovies** or **LiveTGTV**.

## Development

Provider source code is in `providers/`; generated Vega bundles are in `dist/`. Do not edit generated bundles manually. The GitHub Actions build regenerates them from TypeScript source.

```sh
npm ci
npm run build
npm test
```

For the live, network-dependent provider smoke test:

```sh
npm run test:integration
```

The deterministic regression suite covers LiveTGTV site catalogue parsing, logos, watch-page resolution, HLS relay headers, signed URLs and DRM, plus MultiMovies catalog, episode and stream extraction.

## Compatibility and limitations

- Vega's provider SDK and platform networking implementation define the runtime contract; provider code must not assume browser or Node-only globals are available.
- Source websites and public playlists can change without notice. CI fixtures protect known behaviour but do not guarantee every live stream remains available.
- The provider passes supported media and DRM metadata to Vega's existing player; it does not replace the player.
