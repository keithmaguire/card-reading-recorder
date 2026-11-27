## Purpose

Make the complete browser application deployable as static files, with published decks registered explicitly by the developer before deployment rather than through an application server.

## ADDED Requirements

### Requirement: Complete web deployment SHALL require only static hosting
Uploading the complete contents of `web/` to an HTTPS domain root with correct static MIME types and application-route fallback SHALL provide reading setup, Practice Query, browsing, interpretation, local saving, History and sharing without a Go process or application API. The host SHALL serve `index.html` for extensionless application routes and return failures for missing static assets rather than replacing JSON or scripts with HTML. Service-worker scope SHALL include the root. Required shell/deck assets SHALL still need successful initial caching before offline operation. Browser-local data and external sharing limitations SHALL remain unchanged.

#### Scenario: Deploy without an application API
- **WHEN** all published assets are served by a static-only host with application navigation fallback
- **THEN** the app loads catalog-listed decks and supports normal and practice readings without any `/api/decks` request

#### Scenario: Open a nested application route
- **WHEN** a user opens or reloads `/new`, `/practice`, `/history` or a saved-reading route directly
- **THEN** the static host serves the app shell and the browser applies the ordinary route behavior

#### Scenario: Missing static data
- **WHEN** a catalog or card asset is missing
- **THEN** the host returns a failure rather than app HTML and the app does not claim the missing deck is complete offline

### Requirement: Developers SHALL publish a validated deterministic deck catalog
Developer tooling SHALL generate `web/decks/catalog.json` as an array of deck definitions from sorted valid deck directories, including custom decks. Each definition SHALL identify its id, label, manifest path, base path and cardback. Each deck SHALL have its matching manifest, cardback and every referenced card file. Invalid or unsafe card paths and incomplete deck-like directories SHALL fail validation. A read-only check command SHALL exit nonzero for invalid deck assets or stale catalog output without modifying files. Unrelated non-deck directories SHALL NOT become published decks. No in-app deck addition/authoring interface SHALL be required.

#### Scenario: Publish a new deck
- **WHEN** the developer supplies a valid deck directory, regenerates/checks the catalog and deploys catalog plus assets
- **THEN** that deck is available without modifying frontend deck definitions or installing a server API

#### Scenario: Detect deployment drift
- **WHEN** a deck is added or removed without regenerating the catalog, or references a missing/unsafe asset
- **THEN** the check command fails with actionable guidance and does not rewrite the deployed catalog

#### Scenario: Repeat generation
- **WHEN** generation is run repeatedly against unchanged valid inputs
- **THEN** output is byte-identical and the check succeeds
