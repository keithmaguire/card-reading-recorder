## Why

The project needs a concrete UI blueprint for the MVP so implementation decisions stay aligned with the product goal: a local-only oracle/deck journaling PWA that is installable on phones. Defining pages and navigation now reduces rework before build starts.

## What Changes

- Define the full MVP screen set and primary navigation flow from creating a reading to viewing history and sharing data.
- Define wireframe-level requirements for each page: required UI elements, actions, and state transitions.
- Define install/offline UX expectations, including first-use deck caching behavior and offline share-channel constraints.
- Define share entry points and expected user-facing behavior for saving files and sending content via message or email for both a single reading and the full archive.

## Capabilities

### New Capabilities
- `reading-ui-pages-and-navigation`: Screen inventory, screen-level structure, and required navigation transitions for the reading journey.
- `pwa-install-and-offline-view`: PWA install/help UX and offline behavior rules (offline file sharing allowed, message/email sharing online-only, deck asset caching on first use).

### Modified Capabilities
- None.

## Impact

- Affects frontend information architecture and route/state design.
- Establishes acceptance criteria for PWA installability and offline behavior.
- Defines UX contract that implementation (Go host plus web frontend) must satisfy.
