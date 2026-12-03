# Vega Providers

Community providers for [Vega](https://github.com/vega-org/vega-app). This repository currently publishes **MultiMovies** and **LiveTGTV**. It does not modify Vega App, Vega Desktop, or their players.

## Providers

### MultiMovies

- Browse the supported movie and series catalog shelves, genres, networks, and latest episodes.
- Search titles and retrieve metadata, seasons, and episodes.
- Resolve supported source servers into playable media streams and preserve available quality, subtitle, and playback metadata.
- Uses the current MultiMovies domain discovered from its landing page.

### LiveTGTV

- Uses the official LiveTGTV website's **V1 channel directory** at \`/api/public/channels\`; no M3U playlist is used for the catalogue, search, categories or playback.
- Loads the site's category and language metadata and exposes both as Vega catalogue filters.
- Uses the site's \`q\`, \`category\`, and \`lang\` query parameters for search and filtering.
- Uses official channel IDs, names, language labels, categories, logos, watch URLs and embed URLs.
- Resolves playable sources and ClearKey metadata through \`/api/public/channels/{id}\` immediately before playback.
- Does not invent missing channels or streams. If the site has no playable source for a channel, the provider reports it as unavailable.

## Install in Vega

1. Open Vega's provider or extension settings.
2. Add this repository as a provider source: \`https://github.com/MoonDevil1/Vega-providers\`.
3. Refresh the provider list after the GitHub build workflow has completed.
4. Select **MultiMovies** or **LiveTGTV V1**.

## Development

Provider source code is in \`providers/\`; generated Vega bundles are in \`dist/\`. Do not edit generated bundles manually. The GitHub Actions build regenerates them from TypeScript source.

\`\`\`sh
npm ci
npm run build
npm test
\`\`\`

For the live, network-dependent provider smoke test:

\`\`\`sh
npm run test:integration
\`\`\`

The regression suite covers LiveTGTV's official V1 site catalogue, search, category and language filters, official logos, public stream resolution and DRM, plus MultiMovies catalog, episode and stream extraction.

## Compatibility and limitations

- Vega's provider SDK and platform networking implementation define the runtime contract; provider code must not assume browser or Node-only globals are available.
- Source websites can change without notice. Tests protect known behaviour but do not guarantee every live stream remains available.
- The provider passes supported media and DRM metadata to Vega's existing player; it does not replace the player.
