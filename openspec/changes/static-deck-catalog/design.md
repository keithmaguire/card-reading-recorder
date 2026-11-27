## Context

The native-web PWA currently requests `/api/decks`, produced by the Go/local HTTPS servers. Definitions are arrays of `{id,label,manifestPath,basePath,cardback}`; card names and deck metadata come from each manifest. Both the app cache helper and classic service worker persist discovery at the endpoint key. The browser otherwise needs only static resources, local storage and platform sharing APIs.

## Goals / Non-Goals

Goals are a self-contained `web/` deployment, explicit developer-owned deck registration, catalog completeness checks and preserved offline/custom-deck behavior. No bundler, framework, production Node process, Go service, new record schema, subfolder deployment or in-app authoring is introduced. Optional Go/Python servers serve the same static files; their superseded discovery endpoints are removed, not retained as a second publication policy.

## Decisions

### Publish a generated static catalog

Use `/decks/catalog.json` with the existing definition shape. A dependency-free Node development command scans sorted deck directories, validates matching manifests, card filenames and actual cardback/card assets, derives human-readable fallback labels, and writes deterministic JSON. A read-only check fails for invalid/missing assets or stale catalog content. Ignore unrelated non-deck directories; fail for directories that look like decks but are incomplete. Asset path validation must prevent traversal and unsafe filenames. Node is developer tooling only. Deploy generated output and all referenced assets together.

The catalog is authoritative; no runtime server scanning or separate hardcoded list determines published decks. A valid empty catalog means no published decks, not permission to resurrect bundled defaults. An empty or unavailable catalog must show no playable decks and actionable guidance rather than inventing demo cards. Saved-reading snapshots remain usable, but unavailable catalog data must not claim decks are ready offline.

### Reuse the current offline machinery

Change active discovery/cache keys to `/decks/catalog.json`, explicitly handle it before generic deck-manifest requests in the worker, and advance the shell version. Network-first fetches use revalidation to discover catalog updates and retain the last valid catalog on fetch/parse/storage failures. Preserve complete-manifest publishing, independent image revalidation, complete-deck status and per-app cache clearing.

Previously valid discovery stored under `/api/decks` is a migration-only fallback when no valid current catalog exists; never fetch that endpoint. Use valid legacy discovery as a read-through migration fallback without republishing cached/page snapshots as a current catalog. Only a fresh network catalog response can publish the current key, avoiding races with a concurrently updated or empty catalog. A successfully fetched new catalog, even an empty one, wins over legacy state. Keep deck-cache ownership/version stable and migrate older cache generations under the established rules. Catalog changes must be visible online without rebuilding app JavaScript.

### Keep hosting simple and explicit

Serve `web/` at a domain root over HTTPS (localhost HTTP remains suitable for development). Rewrite extensionless application routes to `/index.html`, but return real failures for absent catalog, JSON/scripts/images and other files rather than SPA HTML. Serve correct MIME types, allow worker scope `/`, and revalidate worker/catalog instead of serving them indefinitely immutable. Document an example configuration and catalog-generation workflow. Optional local Go/Python servers continue serving the same generated file.

Use a real static-only browser fixture with no discovery endpoint for acceptance; prove a non-bundled deck works online, then stop the host and test installed shell/catalog/deck, practice generation, reading and reload offline. Existing Go-backed browser journeys remain useful regression coverage with fixture-generated static catalogs.

## Risks / Trade-offs

- Catalog and assets deployed separately → check before deployment and recommend atomic releases.
- Host returns HTML for missing JSON → validate responses and retain only last-known-good catalog; document static-file 404 handling.
- Catalog key migration loses custom offline decks → exercise legacy migration and never replace valid catalog with malformed data.
- Browser HTTP cache hides updates → revalidate catalog fetches and document cache headers.
- Developer forgets regeneration → deterministic check command reports drift and exits nonzero.

## Migration Plan

Generate and check the bundled catalog, then deploy catalog/browser/worker changes together. Existing saved readings are unaffected. Maintain migration-only access to legacy cached discovery. Rollback restores prior runtime assets and advances the shell version; do not clear user storage or deck assets. Acceptance evidence will be recorded here before closing the implementation issue; canonical promotion is a separate reviewed lifecycle operation.
