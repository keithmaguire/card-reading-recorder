## MODIFIED Requirements

### Requirement: Installation SHALL attempt to cache every discovered deck
During service-worker installation the application SHALL attempt to download manifests, cardbacks and referenced cards for all valid decks in the static `/decks/catalog.json` catalog, including developer-published custom decks. Missing or failed network resources SHALL not be represented as a complete cached deck. First-use caching SHALL remain available to prepare or repair a deck when resources can be fetched. Catalog loading SHALL revalidate online, persist valid data, and fall back to the last valid cached catalog when the network or response is unavailable/invalid. It SHALL NOT require a server discovery endpoint. Valid legacy cached discovery SHALL be usable as a migration-only fallback when no valid current catalog exists; a new valid catalog, including an empty catalog, SHALL take precedence. Existing cache ownership, asset-completeness and manifest-publication safeguards SHALL remain in force.

#### Scenario: Install with available decks
- **WHEN** service-worker installation runs with a valid static catalog and reachable deck resources
- **THEN** the shell and all catalog-listed decks' required assets are downloaded for offline use

#### Scenario: Some deck assets cannot be fetched
- **WHEN** installation encounters a missing or failed deck resource
- **THEN** that incomplete deck is not reported as fully cached and previously valid cached resources are not poisoned by failed responses

#### Scenario: Reopen static deployment offline
- **WHEN** the catalog, shell and selected deck are completely cached and the static host is unreachable
- **THEN** catalog-listed decks remain selectable and normal/practice reading and local saving remain available

#### Scenario: Upgrade with legacy cached discovery
- **WHEN** the new catalog is unavailable and valid legacy discovery/assets are cached but no valid current catalog exists
- **THEN** those cached definitions migrate without a network API request or deleting usable deck assets

#### Scenario: Invalid catalog update
- **WHEN** a catalog fetch fails or returns malformed JSON or app-shell HTML
- **THEN** previously valid cached catalog data remains usable and is not overwritten with that invalid response

#### Scenario: New empty catalog overrides legacy data
- **WHEN** a valid empty catalog is fetched while legacy discovery is cached
- **THEN** the empty catalog is used rather than reviving removed decks
