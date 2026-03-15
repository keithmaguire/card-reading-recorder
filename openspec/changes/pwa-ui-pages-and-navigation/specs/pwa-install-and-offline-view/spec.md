## ADDED Requirements

### Requirement: Install help SHALL be explicitly available in UI
The system SHALL provide Install & Offline Help guidance within Settings/Decks and make it easy to find in standard navigation flow.

#### Scenario: User seeks install instructions
- **WHEN** the user opens Settings/Decks
- **THEN** the system shows install guidance for major mobile platforms and desktop browsers

#### Scenario: Platform-specific install guidance is present
- **WHEN** the user views install guidance in Settings/Decks
- **THEN** the system provides distinct guidance for iOS, Android, and desktop installation paths

### Requirement: Deck assets SHALL cache on first use per deck
The system SHALL cache deck assets when a deck is first used and SHALL NOT require pre-caching all decks at install.

#### Scenario: First draw with uncached deck
- **WHEN** the user starts a reading with a deck that is not yet cached
- **THEN** the system fetches and stores that deck's required assets and marks the deck as cached

### Requirement: Offline behavior SHALL support viewing and file sharing
When the app is offline, the system SHALL allow viewing existing saved readings and SHALL allow save-to-file sharing for a single reading and the full archive. The system SHALL block message/email sharing actions that require online mode.

#### Scenario: Offline access
- **WHEN** the user is offline and opens the app
- **THEN** the system allows browsing History and Reading Detail for existing readings, allows Save to File share actions, and clearly indicates that message/email share actions are unavailable

### Requirement: Offline limitations SHALL be clearly communicated
The system SHALL display clear user messaging when an action is unavailable due to offline mode.

#### Scenario: User attempts message/email share offline
- **WHEN** the user tries to send a reading or archive as message/email while offline
- **THEN** the system prevents the action and displays a message describing the offline limitation

#### Scenario: Share sheet shows offline disabled states
- **WHEN** the user opens a share sheet while offline
- **THEN** the system marks message/email options as unavailable with "Online required" state text and guidance to connect to the internet
