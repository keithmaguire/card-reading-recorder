# reading-ui-pages-and-navigation Specification

## Purpose
Define the implemented application routes, random and chosen-reading setup/reveal, immediate interpretation, saved-reading presentation, local management and established share/export contracts. Accepted chosen-reading extensions are promoted through the official specified-card-readings archive; unfinished UI and PWA refinements remain active.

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
The New Reading page at `/new`, distinct from the Home dashboard, SHALL collect a non-whitespace question, one deck, a card count from 1 through 7, and a mutually exclusive Random draw or Choose cards mode. Random draw SHALL be the default. The selected deck SHALL contain at least the requested number of distinct cards. The page SHALL provide a Draw cards action for Random draw and a Start reading action for Choose cards. Mixed chosen/random readings SHALL NOT be supported.

#### Scenario: Fresh reading setup
- **WHEN** a fresh New Reading setup at `/new` is shown, distinct from dashboard Home at `/`
- **THEN** the question input is empty and shows placeholder hint text "The question for this reading"

#### Scenario: Visiting Home resets draft question input
- **WHEN** the user deliberately navigates to a fresh New Reading setup at `/new` from another page (the historical scenario name does not mean dashboard Home at `/`)
- **THEN** the question input is reset to an empty value with the placeholder hint text "The question for this reading"

#### Scenario: Preserve an in-progress setup
- **WHEN** an in-progress setup rerenders for cache progress or network status
- **THEN** the question and valid setup selections are retained

#### Scenario: Start a random reading
- **WHEN** the user supplies a question, deck and valid card count in Random draw mode and activates Draw cards
- **THEN** the system draws that number of distinct cards from that deck and navigates to Draw Cards with the existing face-down reveal flow

#### Scenario: Start a chosen reading with required inputs
- **WHEN** the user supplies a question, deck and valid card count in Choose cards mode, chooses exactly that many distinct cards, and activates Start reading
- **THEN** the system navigates to Draw Cards with precisely those cards in their selected order and all cards face-up, without drawing or substituting any random cards

#### Scenario: Reject invalid setup
- **WHEN** the question is blank, no valid deck is selected, the count is outside 1–7, or the deck has fewer distinct cards than requested
- **THEN** starting is unavailable and the user receives guidance about the invalid or missing input

#### Scenario: Incomplete chosen selection
- **WHEN** Choose cards mode has fewer or more selected cards than the requested count, or a selected card is no longer valid for the deck
- **THEN** starting is unavailable and the system does not randomly fill, replace or truncate the selection

### Requirement: Draw Cards page SHALL support reveal flow
The Draw Cards page SHALL display the selected number of cards in position order. Random readings SHALL support the existing user-initiated reveal flow, updating only the unedited automatic interpretation draft rather than overwriting user edits. Chosen-card readings SHALL start with every card face-up and SHALL NOT require a reveal action.

#### Scenario: Reveal a random card
- **WHEN** the user activates a face-down card in a random reading on Draw Cards
- **THEN** its face becomes visible and its name may replace the face-down marker in the unedited automatic interpretation draft without overwriting user-edited text or gating access to interpretation

#### Scenario: Reveal the remaining cards
- **WHEN** the user activates Reveal All in a random reading
- **THEN** the remaining cards become face-up and Reveal All is no longer offered as an outstanding action

#### Scenario: Chosen cards are already revealed
- **WHEN** a chosen-card reading opens on Draw Cards
- **THEN** every chosen card is face-up in its configured position, interpretation is available, and no Reveal All action or face-down placeholder is shown

#### Scenario: Inspect a chosen card
- **WHEN** the user taps or clicks a chosen card on Draw Cards
- **THEN** the system opens the existing face-up card zoom viewer rather than initiating a reveal

### Requirement: Draw Cards page SHALL include interpretation entry stage
The Draw Cards page SHALL immediately provide a multiline interpretation input below the cards and a Save Reading action for both random and chosen readings. Neither mode SHALL require revealing cards or activating an additional interpretation-start action.

#### Scenario: Interpretation is immediately available
- **WHEN** a random reading opens on Draw Cards before cards are revealed
- **THEN** the interpretation input and Save Reading action are already available below the cards

#### Scenario: Chosen reading is ready for interpretation
- **WHEN** a chosen-card reading opens on Draw Cards
- **THEN** the interpretation input and Save Reading action are available below the face-up cards, using the same interpretation conventions as random readings

#### Scenario: Save a reading
- **WHEN** the user enters interpretation text and activates Save Reading
- **THEN** the system persists the question, deck, ordered card snapshots and interpretation locally with its final card order and opens saved Reading Detail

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
Single-reading and archive share sheets SHALL offer separate Save as Text, Save as HTML, Send as Message and Send as email actions with helper text and prepared previews. Save as JSON and JSON preview SHALL no longer be visible options. Send as email SHALL be a native mailto anchor using the same base primary-button typography, border, padding, radius, colors, shadow, focus, hover and disabled styling as other primary actions, while retaining native keyboard activation. Archive sharing SHALL allow selecting which readings to include. Email activation SHALL leave the sheet, archive selection, full text and separate image access available.

#### Scenario: Select archive readings
- **WHEN** the user selects a subset of readings and prepares an archive share
- **THEN** only those readings are included, retaining each reading's card order

#### Scenario: Inspect prepared content
- **WHEN** the user previews an action
- **THEN** the preview represents the same prepared text, HTML file, message attachments or email plain text used by that action
- **AND** HTML preview uses the exact memoized download document in a sandboxed iframe without scripts or same-origin privileges

### Requirement: Share actions SHALL apply deterministic capability fallbacks
Share preparation SHALL use actual platform capabilities rather than an online-only gate. Native message/file sharing SHALL be used where supported. If message sharing is unavailable, guidance and file export SHALL remain available. Email SHALL use an ordinary mailto link containing the full prepared plain-text body and subject to open an editable, unsent draft, independent of navigator.share/canShare and without image preparation before handoff. Email SHALL NOT generate/download EML, send mail automatically or require backend/OAuth integration. Mail-handler availability SHALL NOT be claimed detectable; no unsupported-device or successful-send claim SHALL be made. Full text SHALL remain manually selectable with guidance for missing handlers and mailto/client length limits. Cancelling native share SHALL preserve state without an error condition. HTML file image preparation SHALL be separately memoized, independent of Web Share file capability and SHALL NOT delay Email or alter Message capability decisions.

#### Scenario: Native message sharing unavailable
- **WHEN** the platform lacks a suitable native share capability
- **THEN** the application explains the limitation and leaves Text/HTML export available

#### Scenario: Native email-file sharing unavailable
- **WHEN** the platform cannot share files natively
- **THEN** text Email remains available as a real mailto link without an EML download
- **AND** selectable full text remains available if the configured handler cannot use the link

#### Scenario: User cancels sharing
- **WHEN** the user cancels the native share sheet
- **THEN** reading state is preserved and cancellation is not treated as a failed reading or save

### Requirement: Share payloads SHALL preserve established formats and ordering
Text/HTML exports SHALL use deterministic sanitized names derived from reading/deck/date or archive timestamp with .txt/.html extensions respectively. HTML SHALL be a standalone complete document containing the complete prepared Unicode/multiline text and ordered full-source embedded card images for the single reading or exactly selected archive readings. HTML SHALL present that content as structured fields rather than a duplicate flat Text dump: each reading SHALL have its actual question as a strong top heading, quiet date/deck/card-count metadata, then its ordered cards in one horizontal row, then its complete verbatim interpretation beneath. Interpretation content SHALL NOT be stripped or rewritten, including numbered card names, whitespace, CR/CRLF/LF and Unicode; empty interpretation SHALL have a clean explicit message. Archive entries SHALL repeat the same hierarchy with clear article separators, exclude unselected readings and retain export timestamp when present. Question, deck, date, card count, card position/name and export timestamp values SHALL remain complete, with CR preserved through both HTML parsing levels. HTML SHALL use a tasteful warm-paper/ink presentation, clear serif question typography, comfortable body line height, restrained accents/dividers, generous responsive padding and bounded text width. One through seven cards SHALL remain in a single row, balanced on desktop-sized viewports. When the row exceeds a narrow viewport, it SHALL scroll horizontally rather than stack or illegibly squash/crop cards; its first and last cards SHALL be reachable and the document SHALL NOT overflow horizontally. Full-source card faces SHALL be centered, bounded and uncropped using contain sizing, with legible complete wrapping captions below. Missing images SHALL retain the same card slot and associated caption/notice. Long questions and names SHALL wrap without clipping or truncation. It SHALL require no app host, remote styles, fonts, scripts or images. All dynamic text and attributes SHALL be escaped; only verified inert raster image data URLs SHALL be embedded, never SVG or arbitrary source URLs. Missing or failed images SHALL retain visible card association and an explicit unavailable notice without losing text or claiming complete images. Async HTML preview/download SHALL not publish after sheet close or archive selection changes; empty selection SHALL not export. Changing only preview mode SHALL not cancel a valid download snapshot. Existing persisted JSON reading records, versions, mode-neutral fields and card ordering SHALL be preserved; removal of JSON export UI SHALL NOT migrate or delete saved records. Message bodies SHALL use prepared text and supported ordered image attachments. Email subject/body and preview SHALL derive from the same prepared payload; archive email SHALL not require card images. Mailto query values SHALL preserve complete Unicode and multiline body content without silent truncation or arbitrary input limits, escape query delimiters and prevent CR/LF subject-header or recipient/query injection. HTML files are distinct from plain-text Email and SHALL NOT restore HTML Email or EML. Text and Email payload formats SHALL remain unchanged by HTML layout; HTML preview SHALL use the exact memoized download bytes in its empty-sandbox iframe without scripts or same-origin privileges.

#### Scenario: Export a reading or archive
- **WHEN** a reading or selected archive is exported through Text or HTML
- **THEN** its established content and card order and sanitized deterministic filename are preserved, with a complete standalone document for HTML

#### Scenario: Prepare a long or adversarial email
- **WHEN** prepared content contains long multiline Unicode, query delimiters or subject CR/LF
- **THEN** decoded mailto body equals the full preview text, the subject remains a single header and no extra query fields or recipients are introduced

#### Scenario: Open an HTML file without the application server
- **WHEN** a downloaded HTML file is opened with the server unavailable
- **THEN** full prepared text and embedded available images remain readable in order with no remote dependencies
- **AND** unavailable images show notices at the associated card positions

#### Scenario: Cancel pending HTML preparation
- **WHEN** the sheet closes or archive selection changes while HTML preparation is pending
- **THEN** stale HTML is neither published nor downloaded, even if the selection later returns to its original value

#### Scenario: Read the structured standalone export
- **WHEN** a single reading or multiple selected archive entries are exported
- **THEN** every entry shows question above all cards, captions below uncropped faces and full interpretation below all figures, without a duplicate flat Text dump
- **AND** complete metadata and archive export timestamp remain discreetly visible while unselected readings are excluded

#### Scenario: Scroll a seven-card reading at narrow widths
- **WHEN** the downloaded file is viewed at 320, 390 or 1024 pixels
- **THEN** all seven figures share one top axis and question/card/interpretation hierarchy is retained
- **AND** at narrow widths only the card row overflows horizontally and the first and last cards can be reached; at desktop width the balanced row fits

#### Scenario: Preserve interpretation and hostile fields through preview and file parsing
- **WHEN** content contains mixed CR/CRLF/LF, Unicode, HTML delimiters, numbered card names or a thousand-line interpretation
- **THEN** parsed structured reading-body text equals the source interpretation verbatim, all dynamic metadata and captions retain their full values and preview equals download bytes
- **AND** active user HTML never executes and corrupt HTTP-200 raster resources get associated unavailable notices rather than embedded images

#### Scenario: Export an empty interpretation
- **WHEN** a reading has no interpretation text
- **THEN** a clean explicit message appears beneath its card row without fabricated or duplicated reading content

### Requirement: Decks SHALL be discovered from valid deck directories
The server SHALL discover valid folders under the decks directory using their matching manifest and required cardback rather than hardcoded frontend deck definitions.

#### Scenario: Add a valid deck
- **WHEN** a valid deck folder is added and discovery is refreshed
- **THEN** the deck becomes available in setup and browsing controls

### Requirement: App branding SHALL retain configured labels
The app shell SHALL display "Interpretations" and "Card Reading Recorder", with subtitle "Draw cards, record your interpretation and review your reading history".

#### Scenario: Display app shell
- **WHEN** the application shell loads
- **THEN** both configured branding labels are present

### Requirement: Reading mode choices SHALL be distinct from the primary start action
Random draw and Choose cards SHALL form one mutually exclusive setup selector that changes mode without starting a reading. Draw cards or Start reading SHALL be a visually distinct primary action in a physically separate, spaced action region. Selected, keyboard-focus and disabled states SHALL remain clear at wide and narrow viewport sizes.

#### Scenario: Select a mode without starting
- **WHEN** the user activates Random draw or Choose cards by keyboard or pointer
- **THEN** only setup mode changes and no reading or random draw starts

#### Scenario: Start a valid reading explicitly
- **WHEN** setup is valid and the user activates the separate primary action
- **THEN** the selected mode's start behavior executes
- **AND** invalid setup keeps that primary action disabled

### Requirement: Choose cards SHALL provide a searchable selected-deck gallery
Choose cards mode SHALL provide a visual gallery containing only cards from the currently selected deck. Each card SHALL show its face image and display name, with a clear selected state and its selected position when applicable. Uniqueness SHALL use deck-card identity, not display name. Search SHALL match card display names case-insensitively. The selected-card list SHALL remain visible independently of gallery filtering.

#### Scenario: Search the selected deck
- **WHEN** the user enters search text in Choose cards mode
- **THEN** the gallery shows matching cards from the selected deck only, without changing selected cards or their order

#### Scenario: Clear search
- **WHEN** the user clears the search text
- **THEN** the gallery again shows all cards in the selected deck and preserves the selection

#### Scenario: No search results
- **WHEN** no card names match the search text
- **THEN** the gallery shows an explicit no-results state while retaining the ordered selection and its controls

#### Scenario: Select a card
- **WHEN** the user selects an unselected card while below the requested count
- **THEN** it is appended to the ordered selection and receives the next consecutive position starting at 1

#### Scenario: Prevent duplicate cards and excess selections
- **WHEN** a card is already selected or the requested count is reached
- **THEN** the system does not append a duplicate or an additional card and communicates the selected state or count limit

#### Scenario: Choose cards offline
- **WHEN** the selected deck is completely cached and the device is offline
- **THEN** gallery search, selection, removal and reordering remain usable without a new network API

### Requirement: Chosen-card positions SHALL follow editable selection order
The ordered selection SHALL initially follow the order in which cards were selected. Users SHALL be able to remove cards and move cards earlier or later before starting. Positions SHALL remain consecutive from 1 through the selected count. Reordering SHALL be available through touch- and keyboard-operable controls, without requiring drag-and-drop.

#### Scenario: Reorder selected cards
- **WHEN** the user moves a selected card earlier or later
- **THEN** the ordered list and position labels update and that order is used when the reading starts

#### Scenario: Remove a selected card
- **WHEN** the user removes a card from the selection
- **THEN** that card becomes available for selection again and the remaining cards retain their relative order with consecutive position labels

#### Scenario: Re-add a removed card
- **WHEN** the user selects a previously removed card again
- **THEN** it is appended after the currently selected cards rather than reclaiming its former position

#### Scenario: Accessible selection and reordering
- **WHEN** the user operates the gallery and ordered list with a keyboard or assistive technology
- **THEN** selection, removal and earlier/later movement are available and selected states and positions are exposed accessibly

### Requirement: Setup changes SHALL maintain valid chosen-card state
Changing the selected deck SHALL clear chosen cards and gallery search. Changing selection mode SHALL clear chosen cards while preserving the question, deck and requested count. Changing the requested count SHALL retain chosen cards and require explicit correction of any count mismatch rather than silently discarding cards.

#### Scenario: Change decks
- **WHEN** the user changes the deck after choosing cards
- **THEN** the chosen-card list and gallery search are cleared and the gallery contains only the new deck's cards

#### Scenario: Switch selection mode
- **WHEN** the user switches between Random draw and Choose cards
- **THEN** the chosen-card list is cleared, the question/deck/count remain, and only the newly selected mode's setup and start behavior apply

#### Scenario: Increase requested count
- **WHEN** the user increases the requested count above the current chosen selection size
- **THEN** existing choices retain their order and starting remains unavailable until the additional cards are explicitly chosen

#### Scenario: Decrease requested count
- **WHEN** the user reduces the requested count below the current chosen selection size
- **THEN** existing choices are not silently removed and starting remains unavailable until the user removes enough cards

### Requirement: Saved readings and shares SHALL remain selection-mode neutral
Selection mode SHALL be draft-only. The system SHALL NOT store it in saved readings, add it to single-reading or archive exports/share payloads, or display mode badges or labels in saved Reading Detail, History or share previews. The existing reading fields and schemas SHALL remain unchanged, and the final card order SHALL be preserved through interpretation, saving and sharing.

#### Scenario: Save and reopen a chosen-card reading
- **WHEN** a chosen-card reading is saved and reopened from History
- **THEN** it uses the existing saved-reading structure and detail presentation with its final ordered cards and no mode field or label

#### Scenario: Export or share a chosen-card reading
- **WHEN** a chosen-card reading is exported or shared alone or within an archive
- **THEN** existing formats and templates contain its final ordered cards without any selection-mode field or text

#### Scenario: Existing readings remain compatible
- **WHEN** a reading saved before this feature is loaded
- **THEN** no mode metadata or data migration is required to view, export or share it

### Requirement: Card images SHALL be available separately through native browser controls
Email preview SHALL distinguish text-only Email from an optional panel labelled Card images—copy or save separately or View card images. The panel SHALL render real lazy img elements from full sources, preserving reading association and card position/name/order for exactly selected readings. Relative and HTTP(S) URLs SHALL be supported; unsafe protocols SHALL NOT become image/open/save links. Labels SHALL be escaped and missing images handled gracefully. Individual safe open/save options SHALL remain available. No programmatic clipboard, conversion or permission dependency SHALL be introduced. Guidance SHALL explain native browser right-click/long-press copy/save, variable copy/paste availability and save-and-attach fallback, without promising automatic email image inclusion.

#### Scenario: Access images without clipboard permissions
- **WHEN** the user opens the optional image panel
- **THEN** real ordered images and safe individual open/save links are available with native-menu and save-and-attach guidance
- **AND** no programmatic clipboard prompt is needed

#### Scenario: Change selection or close during preparation
- **WHEN** the user changes archive selection or closes the sheet while a preview is pending
- **THEN** stale asynchronous content cannot publish into the current or closed sheet
- **AND** empty selection leaves no actionable mailto link or stale image panel
