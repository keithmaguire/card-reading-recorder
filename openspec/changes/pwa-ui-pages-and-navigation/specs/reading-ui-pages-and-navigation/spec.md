## MODIFIED Requirements

### Requirement: Drawn cards SHALL use a large responsive horizontal row
Draw Cards SHALL display cards at large touch-friendly size in one horizontally scrollable row, with the question as the primary draw title. Horizontal movement SHALL remain within that intended region rather than the whole page. This original scrolling intent remains pending explicit resolution of the currently implemented fitted/overlapping row; it SHALL NOT be treated as completed by fitted geometry alone.

#### Scenario: View cards on a narrow screen
- **WHEN** cards do not fit at their normal touch-friendly width
- **THEN** the card row can scroll horizontally without changing card order or causing page-wide horizontal scrolling

### Requirement: Settings SHALL expose defaults, guidance and cache controls
Settings SHALL expose default deck/count, per-deck cache status, clear-cache and archive-sharing controls. Installation/offline guidance for iOS, Android and desktop SHALL appear at the top of Settings before the main settings controls and deck library, as originally requested. Instructions for adding valid deck folders SHALL remain available within Settings, without requiring a separate help route.

#### Scenario: Find guidance before settings controls
- **WHEN** the user opens Settings
- **THEN** installation/offline help is presented at the top before the main controls and deck library

#### Scenario: Update defaults
- **WHEN** the user changes default deck or card count
- **THEN** the defaults are saved for future New Reading sessions

### Requirement: Share actions SHALL apply deterministic capability fallbacks
Share preparation SHALL use actual platform capabilities rather than an online-only gate. Native message/file sharing SHALL be used where supported. If message sharing is unavailable, guidance and file export SHALL remain available. Email SHALL be a self-contained HTML email draft with text alternative and inline images where available, shared as an EML file where supported or downloaded with email-app guidance otherwise. Cancelling native share SHALL preserve state without an error condition. These behaviors SHALL be verified on iOS Safari, Android Chrome and a desktop browser before this historical PWA change is archived.

#### Scenario: Native message sharing unavailable
- **WHEN** the platform lacks a suitable native share capability
- **THEN** the application explains the limitation and leaves Text/JSON export available

#### Scenario: Native email-file sharing unavailable
- **WHEN** the platform cannot share the prepared email file natively
- **THEN** the EML is downloaded with guidance to open it in an email app

#### Scenario: User cancels sharing
- **WHEN** the user cancels the native share sheet
- **THEN** reading state is preserved and cancellation is not treated as a failed reading or save

#### Scenario: Verify actual supported platforms
- **WHEN** acceptance is evaluated on iOS Safari, Android Chrome and a desktop browser
- **THEN** actual device/browser versions and observations confirm supported native paths, capability fallbacks, cancellation, file downloads and offline preparation without claiming unrun checks passed
