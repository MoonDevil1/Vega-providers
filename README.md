# Vega Providers

Community provider for Vega: Jio TV Plus.

## Jio TV Plus

- Loads channels and categories from the configured CNCVerse profile.
- Includes channel search and in-player channel switching.
- Resolves current stream URLs and passes through supported headers, quality labels, subtitles, and DRM metadata.
- Lets you configure the CNCVerse manifest URL in provider settings.

## Install in Vega

1. Open Vega's provider or extension settings.
2. Add this repository as a provider source: https://github.com/MoonDevil1/Vega-providers
3. Refresh the provider list after the GitHub build workflow completes.
4. Select Jio TV Plus.

## Development

Provider source is in providers/jiotvplus; generated bundles are in dist/jiotvplus. Bundles are generated from TypeScript by the GitHub Actions workflow.

Run npm ci, npm run build, and npm test to build and validate Jio TV Plus.
