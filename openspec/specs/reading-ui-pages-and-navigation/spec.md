# reading-ui-pages-and-navigation Specification

## Purpose
Define the implemented application routes, random-reading setup/reveal, immediate interpretation, saved-reading presentation, local management and established share/export contracts. Unfinished chosen-reading extensions remain in their active change.

## Requirements

### Requirement: Application navigation SHALL distinguish Home from reading setup
The application SHALL provide a Home dashboard at `/`, New Reading at `/new`, Draw Cards at `/draw`, Browse Cards at `/browse`, saved Reading Detail at `/reading/:id`, History at `/history` and Settings at `/settings`. Home SHALL provide entry points to reading setup and browsing rather than acting as the reading form.

#### Scenario: Launch application
- **WHEN** the user opens the application root
- **THEN** the Home dashboard is shown with actions to start a new reading or browse cards

#### Scenario: Use global navigation
- **WHEN** the user uses the header navigation
- **THEN** Home, History and Settings are available directly on wide screens or through the compact menu on narrow screens

### Requirement: New Reading SHALL collect reading inputs before draw
New Reading SHALL collect a non-whitespace question, a valid deck and a count from 1 through 7 before starting a random reading. The deck SHALL contain enough distinct cards. Fresh entry to New Reading SHALL reset the question; state-preserving network/cache updates SHALL retain in-progress setup. The question placeholder SHALL be "The question for this reading".

#### Scenario: Fresh reading setup
- **WHEN** the user deliberately enters New Reading from another page
- **THEN** the question is empty and displays its placeholder

#### Scenario: Preserve an in-progress setup
- **WHEN** cache progress or network status refreshes the current setup
- **THEN** its question and valid selections are retained

#### Scenario: Start a random reading
- **WHEN** the user supplies a question, valid deck and supported count and activates Draw cards
- **THEN** that many distinct cards are drawn from the deck and Draw Cards opens with face-down cards

#### Scenario: Reject invalid setup
- **WHEN** required inputs are missing or the deck cannot supply the requested number of distinct cards
- **THEN** starting is unavailable and validation guidance explains the invalid setup

### Requirement: Draw Cards page SHALL support reveal flow
Draw Cards SHALL display the selected number of random cards and support individual reveal and Reveal All. Interpretation SHALL already be available; revealing cards SHALL update the automatic interpretation draft without overwriting user-edited text.

#### Scenario: Reveal a random card
- **WHEN** the user activates a face-down card
- **THEN** its face becomes visible and its name may replace the face-down marker in an unedited interpretation draft

#### Scenario: Reveal the remaining cards
- **WHEN** the user activates Reveal All
- **THEN** remaining cards become face-up and Reveal All is no longer offered as an outstanding action

### Requirement: Draw Cards page SHALL include interpretation entry stage
Draw Cards SHALL immediately provide a multiline interpretation input below the cards and a Save Reading action, without a separate Start your interpretation action. Saving SHALL persist locally and open saved Reading Detail.

#### Scenario: Interpretation is immediately available
- **WHEN** a random reading opens on Draw Cards, before any cards are revealed
- **THEN** interpretation and Save Reading are available below the cards

#### Scenario: Save a reading
- **WHEN** the user edits interpretation and activates Save Reading
- **THEN** the saved reading preserves question, deck, ordered card snapshots and interpretation and Reading Detail opens

### Requirement: Drawn cards SHALL use a large responsive horizontal row
Draw Cards SHALL use a fitted horizontal card row, adjusting card widths and controlled overlap to available container space rather than depending on a horizontally scrolling Draw container. The reading question SHALL be the primary draw title.

#### Scenario: View cards on a narrow screen
- **WHEN** cards do not fit at their normal touch-friendly width
- **THEN** fitted widths and controlled overlap accommodate the cards within their container without changing their order

### Requirement: UI SHALL adapt responsively across phone, tablet, and desktop
The application SHALL adapt layout, spacing and card sizing for phone, tablet and desktop viewports. Page-wide horizontal scrolling SHALL be avoided; horizontal movement SHALL remain scoped to intentional regions such as deck selectors.

#### Scenario: Resize the application
- **WHEN** viewport size or orientation changes
- **THEN** responsive presentation maintains readable content and usable controls without turning intended local scrolling into page-wide overflow

### Requirement: Cards SHALL support shared zoom inspection
Face-up cards in draw, browsing and saved detail SHALL open the shared zoom viewer. It SHALL support card navigation, face-down reveal where applicable and closing by outside click, vertical swipe or Escape. Keyboard and swipe input within the scrollable identity region SHALL not inadvertently navigate or close the viewer; Escape SHALL still close it.

#### Scenario: Navigate and reveal while zoomed
- **WHEN** the user navigates outside the identity scroller using arrow keys or horizontal swipes
- **THEN** the previous or next card is shown and a face-down card can be turned over in place

#### Scenario: Read a long identity caption
- **WHEN** a zoomed card has a long name or context
- **THEN** the identity region can scroll independently while the image and separate navigation hints remain visible

### Requirement: Reading Detail SHALL present question-first saved content
Saved detail SHALL use the question as its primary heading, followed by date/deck/count metadata, ordered cards and interpretation when present. It SHALL expose sharing for that reading.

#### Scenario: Reopen a saved reading
- **WHEN** the user opens a saved reading from History
- **THEN** its question, metadata, final card order and interpretation are displayed without requiring another draw

### Requirement: History SHALL list, filter and open saved readings
History SHALL support searching question/interpretation, filtering by deck, opening a reading and deleting a selected saved reading locally.

#### Scenario: Open a matching history item
- **WHEN** the user selects a reading from the filtered History view
- **THEN** that reading's saved detail opens

### Requirement: Settings SHALL expose defaults, guidance and cache controls
Settings SHALL expose default deck/count, per-deck cache status, clear-cache and archive-sharing controls. Installation/offline guidance for iOS, Android and desktop and instructions for adding valid deck folders SHALL be available within Settings, not require a separate help route.

#### Scenario: Update defaults
- **WHEN** the user changes default deck or card count
- **THEN** the defaults are saved for future New Reading sessions

### Requirement: Share actions SHALL expose explicit format and channel choices
Single-reading and archive share sheets SHALL offer separate Save as Text, Save as JSON, Send as Message and Send as Email actions with helper text and prepared previews. Archive sharing SHALL allow selecting which readings to include.

#### Scenario: Select archive readings
- **WHEN** the user selects a subset of readings and prepares an archive share
- **THEN** only those readings are included, retaining each reading's card order

#### Scenario: Inspect prepared content
- **WHEN** the user previews an action
- **THEN** the preview represents the same prepared text, JSON, message attachments or email HTML used by that action

### Requirement: Share actions SHALL apply deterministic capability fallbacks
Share preparation SHALL use actual platform capabilities rather than an online-only gate. Native message/file sharing SHALL be used where supported. If message sharing is unavailable, guidance and file export SHALL remain available. Email SHALL be a self-contained HTML email draft with text alternative and inline images where available, shared as an EML file where supported or downloaded with email-app guidance otherwise. Cancelling native share SHALL preserve state without an error condition.

#### Scenario: Native message sharing unavailable
- **WHEN** the platform lacks a suitable native share capability
- **THEN** the application explains the limitation and leaves Text/JSON export available

#### Scenario: Native email-file sharing unavailable
- **WHEN** the platform cannot share the prepared email file natively
- **THEN** the EML is downloaded with guidance to open it in an email app

#### Scenario: User cancels sharing
- **WHEN** the user cancels the native share sheet
- **THEN** reading state is preserved and cancellation is not treated as a failed reading or save

### Requirement: Share payloads SHALL preserve established formats and ordering
Text/JSON exports SHALL use deterministic names derived from reading/deck/date or archive timestamp. Single-reading JSON SHALL retain the existing versioned reading and card-image URL structure; archive JSON SHALL retain version, export timestamp, selected-reading count and readings. Message bodies SHALL use prepared text and supported ordered image attachments. Email subject/body and preview SHALL derive from the same prepared payload; archive email SHALL not require card images.

#### Scenario: Export a reading or archive
- **WHEN** a reading or selected archive is exported through Text or JSON
- **THEN** its established schema, sanitized deterministic filename, content and card order are preserved

### Requirement: Decks SHALL be discovered from valid deck directories
The server SHALL discover valid folders under the decks directory using their matching manifest and required cardback rather than hardcoded frontend deck definitions.

#### Scenario: Add a valid deck
- **WHEN** a valid deck folder is added and discovery is refreshed
- **THEN** the deck becomes available in setup and browsing controls

### Requirement: App branding SHALL retain configured labels
The app shell SHALL display "Interpretations" and "My Cards Companion".

#### Scenario: Display app shell
- **WHEN** the application shell loads
- **THEN** both configured branding labels are present
