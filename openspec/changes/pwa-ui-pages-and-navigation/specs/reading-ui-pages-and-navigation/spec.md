## ADDED Requirements

### Requirement: MVP page set SHALL include six named pages
The system SHALL provide exactly these MVP pages: Home/New Reading, Draw Cards, Reading Detail (Saved), History, Settings/Decks, and Install & Offline Help.

#### Scenario: User opens app
- **WHEN** the user launches the app
- **THEN** the system shows the Home/New Reading page as the default entry point

### Requirement: Home/New Reading SHALL collect reading inputs before draw
The Home/New Reading page SHALL include controls for question input, deck selection, and number of cards, and SHALL provide a Start Draw action.

#### Scenario: Start draw with required inputs
- **WHEN** the user enters a question, selects a deck, selects card count, and activates Start Draw
- **THEN** the system navigates to Draw Cards with those selections bound to the in-progress reading

### Requirement: Draw Cards page SHALL support reveal flow
The Draw Cards page SHALL display the selected number of card slots and SHALL support revealing cards by user action.

#### Scenario: Reveal cards
- **WHEN** the user reveals cards on Draw Cards
- **THEN** the system displays the drawn cards and enables the interpretation entry stage on the same page

### Requirement: Draw Cards page SHALL include interpretation entry stage
After the user presses Continue on Draw Cards, the same page SHALL display a multiline interpretation text input below the drawn cards and a Save Reading action.

#### Scenario: Continue to interpretation stage
- **WHEN** the user presses Continue on Draw Cards
- **THEN** the interpretation text input appears below the cards on the Draw Cards page

#### Scenario: Save reading from Draw Cards
- **WHEN** the user enters interpretation text and activates Save Reading from Draw Cards
- **THEN** the system persists the reading locally and navigates to Reading Detail (Saved)

### Requirement: Drawn cards SHALL be presented at large touch-friendly size
The Draw Cards page SHALL render cards at approximately double the prior baseline display size and SHALL maintain usable tap targets and readability.

#### Scenario: Card size on draw screen
- **WHEN** the Draw Cards page is displayed
- **THEN** each card is rendered with a large presentation size suitable for tap interaction

### Requirement: UI SHALL adapt responsively across phone, tablet, and desktop
The system SHALL adjust layout, spacing, and card arrangement to optimize usability across phone, tablet, and desktop viewport sizes.

#### Scenario: Responsive adaptation
- **WHEN** the viewport changes between phone, tablet, and desktop widths
- **THEN** the UI rearranges components and card grid sizing to maintain readability and interaction quality

### Requirement: Reading Detail page SHALL expose share actions
The Reading Detail (Saved) page SHALL display full saved reading content and SHALL provide share actions for that reading.

#### Scenario: Save single reading to file
- **WHEN** the user activates Share Reading and chooses Save to File
- **THEN** the system generates a downloadable file in JSON or human-readable text for that reading

#### Scenario: Send single reading as message
- **WHEN** the user activates Share Reading and chooses Send as Message
- **THEN** the system opens a native share/message flow containing the selected reading

#### Scenario: Send single reading as email
- **WHEN** the user activates Share Reading and chooses Send as Email
- **THEN** the system opens an email composition flow containing the selected reading

### Requirement: Share sheet SHALL use explicit action labels and helper text
The system SHALL present a share sheet for both single-reading and archive sharing with explicit labels for Save to File, Send as Message, and Send as Email actions, including helper text that describes each action.

#### Scenario: User opens single-reading share sheet
- **WHEN** the user activates Share Reading
- **THEN** the system shows a share sheet titled "Share Reading" with all three action options and helper text

#### Scenario: User opens archive share sheet
- **WHEN** the user activates Share Archive
- **THEN** the system shows a share sheet titled "Share Archive" with all three archive action options and helper text

### Requirement: Share actions SHALL apply deterministic capability fallbacks
The system SHALL apply capability checks and fallbacks for share actions in this order: native share path, email compose path (for email actions), then Save to File fallback with user guidance.

#### Scenario: Message share unavailable on platform
- **WHEN** the user chooses Send as Message on a platform without a supported message/native share target
- **THEN** the system shows a fallback message and keeps Save to File available as the immediate alternative

#### Scenario: Email share unavailable on platform
- **WHEN** the user chooses Send as Email on a platform without a supported email handler
- **THEN** the system shows a fallback message and keeps Save to File available as the immediate alternative

#### Scenario: User cancels native share
- **WHEN** the user opens native share and cancels
- **THEN** the system shows non-error cancellation feedback and keeps the reading unchanged

### Requirement: Share actions SHALL use consistent payload templates and filenames
The system SHALL use deterministic templates for share content and deterministic file naming for Save to File actions for both single-reading and archive sharing.

#### Scenario: Single-reading file naming
- **WHEN** the user saves a single reading to file
- **THEN** the generated filename follows the single-reading naming pattern and sanitized slug rules

#### Scenario: Archive file naming
- **WHEN** the user saves the full archive to file
- **THEN** the generated filename follows the archive naming pattern and timestamp format rules

#### Scenario: Email payload mapping
- **WHEN** the user chooses Send as Email for a reading or archive
- **THEN** the system maps the template title to email subject and template text to email body

#### Scenario: Message payload mapping
- **WHEN** the user chooses Send as Message for a reading or archive
- **THEN** the system uses the text template payload for the share body

### Requirement: History page SHALL list and open prior readings
The History page SHALL list locally saved readings and SHALL allow opening a selected reading in Reading Detail (Saved).

#### Scenario: Open history item
- **WHEN** the user selects a reading in History
- **THEN** the system navigates to Reading Detail (Saved) for the selected item

### Requirement: Settings/Decks page SHALL expose defaults and deck cache controls
The Settings/Decks page SHALL allow changing default deck and default card count, SHALL show per-deck cache status, and SHALL provide clear-cache and share-archive actions.

#### Scenario: Update defaults
- **WHEN** the user updates default deck or card count
- **THEN** the system persists the new defaults for future Home/New Reading sessions

#### Scenario: Save full archive to file
- **WHEN** the user activates Share Archive and chooses Save to File
- **THEN** the system generates a downloadable full archive in JSON or human-readable text

#### Scenario: Send full archive as message
- **WHEN** the user activates Share Archive and chooses Send as Message
- **THEN** the system opens a native share/message flow containing the full archive

#### Scenario: Send full archive as email
- **WHEN** the user activates Share Archive and chooses Send as Email
- **THEN** the system opens an email composition flow containing the full archive
