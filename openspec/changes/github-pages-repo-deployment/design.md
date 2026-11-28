# Deployment design and evidence plan

This is a pre-implementation design, not an implemented acceptance record.

## Observed starting point

Assigned checkout: `/home/keith/src/card-reader-codex`; HEAD `64b7af0b2ebce2f42ddc21758afb2d17995f23e9`. Initial status contains only the parent-owned `.beads/issues.jsonl` modification. That file is out of scope.

`web/app.js` imports origin-root modules, registers `/sw.js`, reads `location.pathname`, uses `history.pushState` and emits root links. `web/sw.js` has an explicit shell list and origin-root deck recognition. Its shell/deck names are shared across paths and its migration/deletion predicates are not repository-isolated. `web/deck-cache.js` independently owns the same deck cache name and root discovery URL. A deploy-only string replacement cannot safely resolve these interacting contracts.

`scripts/design-check.mjs` currently recognizes dependency references with regular expressions and pins inline producer exemptions by whole-file SHA-256 plus exact producer text. Its current dependency matcher is not evidence of a safe exact JavaScript runtime graph. Do not use it as build authorization without independently testing and strengthening graph discovery. Do not refresh whole-file fixture digests indiscriminately when deployment edits touch producer-containing files.

## Runtime boundary

Use one explicit deployment configuration, shared by the page, worker and builder. Distinguish filesystem-relative module imports from deployment URLs. Module imports should be relative in maintained sources, not rewritten in generated output. Derive resource URLs from a validated deployment base, never from a current nested route. Root mode preserves clean paths; Pages mode emits `#/new`, `#/history`, `#/reading/<encoded-id>` and corresponding logical routes. Route decoding must operate once and preserve encoded identifiers. Back/forward, direct hash entry, generated anchors, saved-editor cancellation and current-route guards all use the same routing adapter.

Manifest start URL, scope and icons must resolve inside the deployment base. Register the deployment worker with an explicit matching scope. Resolve static catalog root paths at consumption or by structured JSON serialization in the builder, with exactly one documented owner; never prefix arbitrary persisted strings or free-form source/data text.

## Saved data boundary

Never rewrite localStorage, IndexedDB, imported records or exported reading fields merely to deploy. Resource resolution for saved images is a read-time operation shared by displayed snapshots, viewer, image sharing and HTML image preparation. Recognize only known same-origin legacy deck URLs; preserve root-hosted behavior and external URLs. Repository compatibility must not strip arbitrary path components, adopt another application's URL or change stored snapshots. Include root-relative and absolute same-origin fixtures, already-based URLs and unrelated/external negative cases.

## Cache boundary

Repository shell and deck cache names include an injective, deterministic deployment identifier. Page helpers and worker use identical names. Root mode retains explicit recognized legacy generations and existing seed-before-delete ordering. Repository activation, migration, Settings status and clear operations operate only on that repository's names. Do not scan matching requests across all origin caches as an ownership substitute. Worker fallback reads the owned shell cache rather than origin-wide `caches.match`.

Keep complete-deck reporting, last-known-good catalog handling, validation and metadata-last publication intact. Cache installation must cover the exact transitive runtime shell graph, including modules referenced by modules, CSS imports/URLs, manifest icons and runtime artwork. Reject unsupported/dynamic graph edges rather than silently omitting them. Deck content is separately discovered and validated; it is not a source-code rewrite target.

## Build and workflow boundary

Build with Node built-ins only. Validate the base and output directory before writing, preserve source bytes, copy an explicit runtime allowlist/validated closure plus deck assets, serialize only structured generated configuration/catalog/manifest data and emit `.nojekyll`. Exclude tests, browser fixtures, design tooling, source archives and backend executables. An artifact must never request a backend API; legacy root cache keys may remain migration-only in root runtime code.

Workflow: push `master` and `workflow_dispatch`; checkout, setup Node, build; configure-pages, upload-pages-artifact and deploy-pages. Publish the generated web artifact only. Grant contents read and required pages/id-token permissions, serialize deployments, and expose the deployment URL through the deployment environment. No Go, dependency installation, credential dumps or secret logging.

## Required evidence

Node checks must use `NODE_OPTIONS=--max-old-space-size=256` and test concurrency 1. Existing discovered entry points are `npm test`, `npm run quality`, `npm run design:check`, `npm run decks:check`, `npm run serve:static` and `npm run journey:static`; inspect each selected implementation before claiming it covers repository artifacts.

Graph assurance needs positive and negative parser fixtures before build acceptance: comments/string lookalikes, static exports/imports, escaped literals, literal dynamic imports, unsupported computed imports, CSS imports/URLs, fragments, external schemes, traversal/encoded traversal, missing targets and runtime-only images. Exact graph assertions must detect both missing and unexpected runtime files.

Parent browser evidence must serve the built artifact under `/card-reading-recorder/` on a real static server returning 404 for nonexistent clean paths, not a server SPA fallback. Use a private browser profile and fixture storage. Exercise direct hash URLs, reload, back/forward, random and chosen save/history/detail, saved legacy image display and sharing, and Settings cache clear with sentinel root/other-deployment caches. Wait for complete deck preparation, clear browser HTTP cache, stop the host, then reload and repeat saved detail and Text/HTML preparation. A network-offline toggle without stopped-host/HTTP-cache control does not establish this acceptance.

Independent review must compare the original PWA cache/migration and navigation/share contracts, including active changes, not merely matching scenario headings. The parent owns heavy browser/Go validation, integration, staged/new-file whitespace checks and publication. Stop on scope ambiguity, snapshot drift or unclassified failures rather than reset, broaden assertions or refresh exemptions to make checks pass.
