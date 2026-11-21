# pwa-install-and-offline-view Specification

## Purpose
Define installed-app guidance, shell and discovered-deck preparation, scoped cache ownership, offline local reading/export and capability-dependent message/email preparation without promising external delivery or unverified physical-platform acceptance.

## Requirements

### Requirement: Install guidance SHALL be available within Settings
Settings SHALL provide distinct installation guidance for iOS, Android and desktop, together with offline-use and deck-management guidance. The application SHALL retain its manifest, standalone display configuration, icons and app-shell service worker.

#### Scenario: Find install help
- **WHEN** the user opens Settings
- **THEN** installation and offline guidance can be read without navigating to a separate help page

### Requirement: Installation SHALL attempt to cache every discovered deck
During service-worker installation the application SHALL attempt to download manifests, cardbacks and referenced cards for all valid discovered decks, including custom decks. Missing or failed network resources SHALL not be represented as a complete cached deck. First-use caching SHALL remain available to prepare or repair a deck when resources can be fetched.

#### Scenario: Install with available decks
- **WHEN** service-worker installation runs with valid discovery and reachable deck resources
- **THEN** the shell and all discovered decks' required assets are downloaded for offline use

#### Scenario: Some deck assets cannot be fetched
- **WHEN** installation encounters a missing or failed deck resource
- **THEN** that incomplete deck is not reported as fully cached and previously valid cached resources are not poisoned by failed responses

### Requirement: Offline operation SHALL support local readings and share preparation
With its required shell and deck resources cached, the application SHALL support local reading activity and viewing saved History/Detail offline. Local persistence and Text/HTML export SHALL remain available. HTML files SHALL contain complete prepared text and available embedded full-source raster card images, with visible card-associated unavailable notices for missing images. Message and email preparation SHALL remain available subject to actual device capabilities and cached resources; availability SHALL NOT be disabled solely by offline status. Sending/delivery through another app MAY depend on that app and connectivity. Email SHALL remain plain text and independent of HTML image preparation. Shell upgrades SHALL preserve existing deck-cache ownership, legacy-cache migration and root-navigation fallback behavior.

#### Scenario: Prepare content offline
- **WHEN** the application is offline and the user opens a share sheet
- **THEN** Text/HTML downloads and message/email preparation are offered according to capability rather than an Online required gate

#### Scenario: Explain delivery limitations
- **WHEN** the user prepares a message or email
- **THEN** helper text explains that the receiving app, device capabilities and connection may affect sending

### Requirement: Cache management SHALL preserve ownership and valid data
Shell upgrades SHALL remove obsolete app-owned caches without deleting unrelated applications' caches. Deck metadata/assets SHALL use the established deck-cache ownership and migration rules. Settings SHALL report complete-deck cache status and allow clearing app deck data without implying browser-wide cache deletion.

#### Scenario: Activate a shell update
- **WHEN** a new app shell activates
- **THEN** required app resources and retained deck assets remain usable and unrelated caches are preserved

#### Scenario: Inspect or clear cached decks
- **WHEN** the user views cache status or clears cached deck data in Settings
- **THEN** status reflects asset completeness and clearing is scoped to this application's deck data
