## MODIFIED Requirements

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

## ADDED Requirements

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
