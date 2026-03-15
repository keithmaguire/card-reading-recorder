## ADDED Requirements

### Requirement: MVP page set SHALL include five named pages
The system SHALL provide exactly these MVP pages: Home/New Reading, Draw Cards, Reading Detail (Saved), History, and Settings/Decks.

#### Scenario: User opens app
- **WHEN** the user launches the app
- **THEN** the system shows the Home/New Reading page as the default entry point

### Requirement: Home/New Reading SHALL collect reading inputs before draw
The Home/New Reading page SHALL include controls for question input, deck selection, and number of cards, and SHALL provide a Start Draw action.

#### Scenario: Question uses placeholder hint text
- **WHEN** the Home/New Reading page is shown
- **THEN** the question input is empty and shows placeholder hint text "The question for this reading"

#### Scenario: Visiting Home resets draft question input
- **WHEN** the user navigates to Home/New Reading from another page
- **THEN** the question input is reset to an empty value with the placeholder hint text

#### Scenario: Start draw with required inputs
- **WHEN** the user enters a question, selects a deck, selects card count, and activates Start Draw
- **THEN** the system navigates to Draw Cards with those selections bound to the in-progress reading

### Requirement: Draw Cards page SHALL support reveal flow
The Draw Cards page SHALL display the selected number of card slots and SHALL support revealing cards by user action.

#### Scenario: Reveal cards
- **WHEN** the user reveals cards on Draw Cards
- **THEN** the system displays the drawn cards and enables the interpretation entry stage on the same page

### Requirement: Draw Cards page SHALL include interpretation entry stage
After the user presses Start your interpretation on Draw Cards, the same page SHALL display a multiline interpretation text input below the drawn cards and a Save Reading action.

#### Scenario: Start interpretation stage
- **WHEN** the user presses Start your interpretation on Draw Cards
- **THEN** the interpretation text input appears below the cards on the Draw Cards page

#### Scenario: Save reading from Draw Cards
- **WHEN** the user enters interpretation text and activates Save Reading from Draw Cards
- **THEN** the system persists the reading locally and navigates to Reading Detail (Saved)

### Requirement: Drawn cards SHALL be presented at large touch-friendly size in one row
The Draw Cards page SHALL render cards at a large touch-friendly size in a single horizontal row.

#### Scenario: Card row on draw screen
- **WHEN** the Draw Cards page is displayed
- **THEN** cards are shown in one horizontally scrollable row with large tap targets

### Requirement: Draw Cards context SHALL emphasize the question text
The Draw Cards page SHALL present the current reading question as the primary section title and SHALL not require showing deck label text in the draw context.

#### Scenario: Draw title content
- **WHEN** the Draw Cards page is displayed
- **THEN** the question appears as the draw section title

### Requirement: Draw Cards SHALL support zoomed card inspection interactions
The Draw Cards page SHALL allow opening a prominent zoom view for card inspection and navigation.

#### Scenario: Open zoom from face-up card
- **WHEN** the user taps or clicks a face-up card
- **THEN** the system opens the card in a prominent zoom view

#### Scenario: Navigate cards while zoomed
- **WHEN** the user is in zoom view and swipes left/right or presses arrow keys
- **THEN** the system navigates to the previous/next card in the current draw

#### Scenario: Reveal a face-down card while zoomed
- **WHEN** the user navigates to a face-down card while zoomed and taps it
- **THEN** the system turns that card face-up in place

#### Scenario: Close zoom view
- **WHEN** the user taps outside the zoomed card, swipes up/down, or presses Escape
- **THEN** the system closes zoom and returns to the row-sized card view

### Requirement: UI SHALL adapt responsively across phone, tablet, and desktop
The system SHALL adjust layout, spacing, and card arrangement to optimize usability across phone, tablet, and desktop viewport sizes.

#### Scenario: Responsive adaptation
- **WHEN** the viewport changes between phone, tablet, and desktop widths
- **THEN** the UI rearranges components and card sizing to maintain readability and interaction quality

#### Scenario: Portrait horizontal overflow prevention
- **WHEN** the user views the app in portrait orientation
- **THEN** the page viewport does not scroll left/right, and horizontal movement remains scoped to intended scroll regions such as the card row

### Requirement: Global navigation SHALL be header-based with responsive collapse
The system SHALL provide global navigation in the top-right header as Home, History, and Settings actions, with a compact menu trigger on narrow viewports.

#### Scenario: Desktop header navigation
- **WHEN** the viewport has sufficient width
- **THEN** the Home, History, and Settings controls are visible directly in the top-right header

#### Scenario: Narrow viewport header navigation
- **WHEN** the viewport is narrow
- **THEN** the header shows a menu trigger and exposes Home, History, and Settings inside the opened menu

### Requirement: Reading Detail page SHALL expose ordered content and share actions
The Reading Detail (Saved) page SHALL display full saved reading content and SHALL provide share actions for that reading.

#### Scenario: Reading Detail field order
- **WHEN** the Reading Detail page is displayed
- **THEN** the content order is Date, Question, Deck, Cards, Interpretation

#### Scenario: Save single reading to file
- **WHEN** the user activates Share Reading and chooses Save to File
- **THEN** the system generates a downloadable file in JSON or human-readable text for that reading

#### Scenario: Send single reading as message
- **WHEN** the user activates Share Reading and chooses Send as Message
- **THEN** the system opens a native share/message flow containing the selected reading

#### Scenario: Send single reading as email
- **WHEN** the user activates Share Reading and chooses Send as Email
- **THEN** the system generates an HTML email draft (.eml) with inline base64-encoded card images and delivers it via the native share sheet on supported platforms, or downloads it directly with guidance to open in an email app on unsupported platforms

### Requirement: Share sheet SHALL use explicit action labels and helper text
The system SHALL present a share sheet for both single-reading and archive sharing with explicit labels for Save to File, Send as Message, and Send as Email actions, including helper text that describes each action.

#### Scenario: User opens single-reading share sheet
- **WHEN** the user activates Share Reading
- **THEN** the system shows a share sheet titled "Share Reading" with all three action options and helper text

#### Scenario: User opens archive share sheet
- **WHEN** the user activates Share Archive
- **THEN** the system shows a share sheet titled "Share Archive" with all three archive action options, helper text, and per-reading selection controls

### Requirement: Share actions SHALL apply deterministic capability fallbacks
The system SHALL apply capability checks and fallbacks so Save to File remains available when channel-specific sharing is unavailable.

#### Scenario: Message share unavailable on platform
- **WHEN** the user chooses Send as Message on a platform without a supported native share target
- **THEN** the system shows fallback guidance and keeps Save to File available as the immediate alternative

#### Scenario: Email file share unavailable on platform
- **WHEN** the user chooses Send as Email on a platform that does not support sharing files via the native share sheet
- **THEN** the system downloads the .eml file directly and displays a message explaining that the file should be opened in an email app

#### Scenario: User cancels native share
- **WHEN** the user opens native share and cancels
- **THEN** the system preserves reading state and returns without an error condition

### Requirement: Share actions SHALL use consistent payload templates and filenames
The system SHALL use deterministic templates for share content and deterministic file naming for Save to File actions for both single-reading and archive sharing.

#### Scenario: Single-reading file naming
- **WHEN** the user saves a single reading to file
- **THEN** the generated filename follows the single-reading naming pattern and sanitized slug rules

#### Scenario: Archive file naming
- **WHEN** the user saves selected archive readings to file
- **THEN** the generated filename follows the archive naming pattern and timestamp format rules

#### Scenario: Single-reading payload includes card images
- **WHEN** the user shares or saves a single reading
- **THEN** the payload includes card image URLs for the reading's cards

#### Scenario: Archive payload excludes image requirement
- **WHEN** the user shares or saves more than one reading from archive
- **THEN** the payload is not required to include card image data

#### Scenario: Archive payload honors selection
- **WHEN** the user selects a subset of archive readings before sharing
- **THEN** only selected readings are included in the generated payload

#### Scenario: Email payload mapping
- **WHEN** the user chooses Send as Email for a reading or archive selection
- **THEN** the system maps template title to email subject, constructs an HTML body (with inline base64 card images for single readings), and includes a plain-text fallback body

#### Scenario: Message payload mapping
- **WHEN** the user chooses Send as Message for a reading or archive selection
- **THEN** the system uses the text template payload for the share body

### Requirement: History page SHALL list and open prior readings
The History page SHALL list locally saved readings and SHALL allow opening a selected reading in Reading Detail (Saved).

#### Scenario: Open history item
- **WHEN** the user selects a reading in History
- **THEN** the system navigates to Reading Detail (Saved) for the selected item

### Requirement: Settings/Decks page SHALL expose defaults and deck cache controls
The Settings/Decks page SHALL allow changing default deck and default card count, SHALL show per-deck cache status, and SHALL provide clear-cache and share-archive actions.

#### Scenario: Install guidance in Settings
- **WHEN** the user opens Settings/Decks
- **THEN** install and offline help guidance is shown at the top of the page

#### Scenario: Add-deck guidance in Settings
- **WHEN** the user opens Settings/Decks
- **THEN** the page shows instructions for adding a deck, including folder naming, required manifest filename pattern, JSON format expectations, and required cardback filename

#### Scenario: Update defaults
- **WHEN** the user updates default deck or card count
- **THEN** the system persists the new defaults for future Home/New Reading sessions

#### Scenario: Save selected archive readings to file
- **WHEN** the user activates Share Archive, selects one or more readings, and chooses Save to File
- **THEN** the system generates a downloadable archive payload in JSON or human-readable text for selected readings

#### Scenario: Send selected archive readings as message
- **WHEN** the user activates Share Archive, selects one or more readings, and chooses Send as Message
- **THEN** the system opens a native share/message flow containing the selected readings

#### Scenario: Send selected archive readings as email
- **WHEN** the user activates Share Archive, selects one or more readings, and chooses Send as Email
- **THEN** the system opens an email composition flow containing the selected readings

### Requirement: Decks SHALL be auto-discovered from the decks directory
The system SHALL discover available decks from the decks directory at runtime and include newly added valid deck folders without hardcoded frontend deck definitions.

#### Scenario: New valid deck folder is added
- **WHEN** a new deck folder with valid required files is added under the decks directory and the app is refreshed
- **THEN** the new deck appears as an available deck in deck selection controls

### Requirement: App branding text SHALL match configured labels
The system SHALL display the app branding labels "Interpretations" and "My Cards Companion" in the main app shell.

#### Scenario: App shell branding
- **WHEN** the user loads the app shell
- **THEN** the primary heading is "Interpretations" and the companion label is "My Cards Companion"
