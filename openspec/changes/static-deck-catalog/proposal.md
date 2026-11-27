## Why

The app's reading functionality already runs in the browser, but automatic server-side deck discovery prevents a complete deployment by uploading `web/` alone. Adding decks is developer/deployment work, so a published static catalog can remove that server dependency without introducing an in-app deck management feature.

## What Changes

- Publish `web/decks/catalog.json` as the runtime source of deck definitions, replacing browser requests to `/api/decks` and hardcoded bundled-deck fallback lists.
- Supply dependency-free developer tooling to generate and check the catalog from valid deck directories before deployment. Adding files on the server alone does not register a deck: rebuild/check and deploy the catalog with its assets.
- Load and cache the catalog using the existing network-first, last-known-good offline policy. Retain complete-deck checks, cache ownership and usable legacy offline data.
- Support static root-hosted deployment of the complete `web/` directory with HTTPS and SPA navigation fallback. Go/Python servers remain optional local hosting conveniences, not runtime API requirements.
- Update Settings guidance to distinguish installing/caching published decks from developer-only deck addition.

## Capabilities

### New Capabilities

- `static-web-deployment`: Static hosting contract and developer catalog generation/check workflow.

### Modified Capabilities

- `reading-ui-pages-and-navigation`: Replace server directory discovery with developer-published catalog discovery.
- `pwa-install-and-offline-view`: Prepare all catalog-listed decks and retain offline behavior/catalog migration.

## Impact

Browser deck loading, service worker, cache helper/tests, developer tooling, browser fixture/journeys and hosting documentation change. Saved-reading schemas and card content are unchanged. Existing root-relative URLs remain; subdirectory hosting, server-side user storage, dynamic runtime directory scanning and in-app deck installation/authoring are out of scope. User explicitly authorized proposal followed by implementation. Work is tracked in Beads `card-reader-codex-4id`, not a Markdown task checklist.
