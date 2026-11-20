# Original artifacts before completion reconciliation

Verbatim historical evidence; not current normative requirements or current status. Prepared deltas and completion-provenance.md explain the accepted reconciliation.

## openspec/changes/specified-card-readings/.openspec.yaml

````text
schema: spec-driven
created: 2026-11-14
````

## openspec/changes/specified-card-readings/design.md

````text
## Baseline reconciliation — 2026-11-15

This remains an active change: core implementation has landed, but browser/offline/keyboard acceptance and the separate mode/primary-action refinement are unfinished. Canonical specs now describe the verified committed baseline. The user confirmed that New Reading is `/new` (Home remains a dashboard) and interpretation is immediately available for random as well as chosen readings. References below to Home/New Reading mean the setup, not the dashboard. The matching deltas use canonical requirement names. Remaining initial-focus implementation is tracked in `card-reader-codex-y5l.1`; do not infer its completion from the scenario text.

## Context

The existing app creates readings by randomly drawing cards from a selected deck. The clarified requirement adds an all-chosen alternative, not a mixture of chosen and random cards. Users confirmed a searchable gallery, selection-order positions with reordering, 1–7 unique cards from one deck, immediate face-up display, and no mode metadata in saved readings or exports.

These deltas extend the existing `pwa-ui-pages-and-navigation` and `ui-overhaul-2026` changes. Unrelated legacy specification differences are outside this change.

## Goals / Non-Goals

**Goals:**
- Support random and chosen readings through one setup and interpretation flow.
- Make card identity, selection order, removal and reordering clear on phone and desktop.
- Prevent accidental random replacement, duplicate cards and cross-deck selections.
- Preserve existing saved data and export formats.

**Non-Goals:**
- Mixing random and chosen cards in a reading.
- Multiple decks, repeated cards, reversals, named spreads or additional positions.
- Identifying the mode in history, reading details or exported/shared content.
- Implementing the feature as part of this documentation update.

## Decisions

### Setup sequence and default

Use question → deck → card count and selection mode → optional chosen-card gallery → start. Keep question-first progressive disclosure and Random draw as the initial mode. Mode and card-count controls can share a setup step; a new page or route is not required.

Both modes require a non-whitespace question, one valid deck and a count from 1 through 7 that the deck can supply without duplicates. Random draw retains the existing start/reveal behavior. Choose cards has a Start reading action that requires exactly the requested number of valid selections.

### Searchable gallery and ordered selection

Search filters card display names case-insensitively within the selected deck. Each result shows its face image and display name. Clearly distinguish selected cards and their position numbers. Keep a separate ordered selection visible independently of the search filter, including when the filter has no matches.

Use deck-card identity, not the display name, for uniqueness. Selecting an unselected card appends it; removing a card compacts subsequent positions. Provide explicit move-earlier/move-later controls usable by keyboard and touch. Drag-and-drop may supplement those controls but is not required. Search must never change the selected cards or their order.

### Draft changes and validation

Changing decks clears chosen cards and the gallery search so cards from the previous deck cannot leak into a reading. Changing modes clears chosen cards but retains the question, deck and count. The application must not silently create a random draw when switching to Choose cards.

Changing the requested count retains chosen cards, making the mismatch visible. If the new count is smaller than the selection, require explicit removal; do not silently discard cards. Prevent adding more than the requested count and explain why. Starting remains unavailable for any count mismatch or invalid selection. If the deck cannot supply the requested number of unique cards, show guidance to lower the count or select another deck.

### Start chosen readings face-up

Transfer the ordered chosen cards into the existing reading draft with positions 1 through N. All are face-up on arrival, with no Reveal All control, face-down placeholders or flip-from-back animation. Interpretation is available immediately, and face-up card inspection uses the existing zoom viewer. Entrance animation remains allowed with the existing reduced-motion behavior.

No random draw is performed in Choose cards mode. The existing random reveal flow is unchanged.

### Keep mode ephemeral

Selection mode belongs only to the in-progress setup. Saved readings use the same existing card snapshots and positions for both modes. Do not add a mode field, mode badge, source label or mode text to saved data, history, detail, single-reading or archive exports, or share previews/payloads. Card order is preserved through interpretation, saving and sharing.

### Offline and accessibility

Use the selected deck's already loaded metadata and normal image-cache behavior; manual selection requires no new network API. A complete cached deck supports gallery search, selection and reordering offline.

Gallery selection and ordering must be keyboard accessible, expose selected state and position to assistive technology, and have touch-friendly controls. Responsive layouts must not make reordering depend on drag-and-drop or page-wide horizontal scrolling.

## Validation Approach

Future implementation tests should exercise both modes, search without selection loss, duplicate prevention, count limits and changes, removal/reordering, deck/mode changes, small decks, face-up entry, offline chosen-card setup, and ordered persistence/sharing without mode metadata. Existing random-reading behavior must remain covered.

## Open Questions

None blocking. Labels and layout details may be refined without changing these behavioral requirements.
````

## openspec/changes/specified-card-readings/proposal.md

````text
## Why

Users should be able to record a reading using cards they specify, including cards drawn from a physical deck, rather than having to accept an application-generated random draw.

## What Changes

- Add mutually exclusive Random draw and Choose cards modes to New Reading; retain Random draw as the default.
- In Choose cards mode, provide a searchable visual gallery from the selected deck and an ordered selection that can be reordered before starting.
- Retain the required question and 1–7 unique cards from one deck. Require exactly the requested card count before starting; never fill manually chosen readings with random cards.
- Start chosen-card readings face-up with interpretation available, without a reveal step.
- Reuse existing reading detail, history, save and share behavior without recording or exporting the selection mode.

## Capabilities

### New Capabilities

None. This extends the existing reading flow.

### Modified Capabilities

- `reading-ui-pages-and-navigation`: Add mode selection, searchable manual selection, ordering and validation; distinguish chosen-card entry from random reveal; keep persistence and exports mode-neutral.
- `home-screen-ritual-flow`: Extend the sequential setup with mode selection and conditional card selection.
- `card-reveal-cinematic`: Apply reveal animations only to face-down random cards; chosen cards enter face-up.

## Impact

- Core draft state, reading setup, gallery, ordering and chosen Draw entry implementation has landed, but mode/CTA refinement and online/offline/keyboard browser acceptance remain unfinished.
- No backend changes, new route requirement, saved-reading schema migration, export schema changes or history badges.
- Existing random readings remain the default and retain their reveal flow.
- The original specification work was tracked by `card-reader-codex-n32`; current implementation/acceptance is tracked by Beads epic `card-reader-codex-4gq`. This remains an active change, not an assertion that all acceptance passed. No duplicate Markdown implementation checklist is maintained.
````

## openspec/changes/specified-card-readings/specs/card-reveal-cinematic/spec.md

````text
## MODIFIED Requirements

### Requirement: Card reveal SHALL use a 3D flip animation
When a card in a random reading transitions from face-down to face-up, the card slot SHALL play a 3D flip animation revealing the card front, subject to the existing reduced-motion fallback. Manually chosen cards SHALL start face-up and SHALL NOT play a face-down-to-face-up reveal animation on entry. Existing entrance animation and face-up zoom inspection SHALL remain available for both modes.

#### Scenario: Reveal with ordinary motion
- **WHEN** the user reveals a random card by tapping/clicking or via Reveal All
- **THEN** the card slot plays a flip animation transitioning from cardback to card front face

#### Scenario: Card flip uses CSS 3D transforms
- **WHEN** a random card is revealed
- **THEN** the animation is implemented using CSS transform-style: preserve-3d with front and back faces

#### Scenario: Reveal with reduced motion
- **WHEN** a random card is revealed and the user has prefers-reduced-motion: reduce set
- **THEN** the card transitions from back to front face without a 3D rotation, using a crossfade instead

#### Scenario: Chosen cards enter face-up
- **WHEN** a chosen-card reading opens
- **THEN** each card's front face is visible from its first rendered state, without a cardback flash or reveal flip

#### Scenario: Chosen-card entrance respects reduced motion
- **WHEN** a chosen-card reading opens with prefers-reduced-motion: reduce set
- **THEN** its face-up cards appear in their final positions without an entrance animation
````

## openspec/changes/specified-card-readings/specs/home-screen-ritual-flow/spec.md

````text
## MODIFIED Requirements

### Requirement: New Reading SHALL present question input as the sole initial setup control
The New Reading page at `/new`, distinct from the Home dashboard, SHALL initially show only the question input area. After a non-whitespace question is supplied, the flow SHALL progressively expose deck selection, card count and mutually exclusive Random draw / Choose cards controls. Choose cards mode SHALL additionally expose the selected-deck gallery and ordered selection before the reading can start. Random draw SHALL remain the initial mode.

#### Scenario: Enter a fresh setup
- **WHEN** the user opens a fresh New Reading setup
- **THEN** only the question textarea is visible and focused; deck, count, mode and chosen-card controls are not visible

#### Scenario: Supply a question and deck
- **WHEN** the user supplies a non-whitespace question and selects a deck
- **THEN** deck selection followed by count/mode/start controls becomes available in order

#### Scenario: Deck selector appears after question is entered
- **WHEN** the user types any non-whitespace characters into the question textarea
- **THEN** the deck selector step animates into view below the question

#### Scenario: Count and mode appear after deck is chosen
- **WHEN** the user selects a deck
- **THEN** card-count and Random draw / Choose cards controls become available below the deck selector

#### Scenario: Random start becomes available
- **WHEN** the user has a non-empty question, a selected deck, a valid count and Random draw mode
- **THEN** the Draw cards action becomes available without requiring manual card selection

#### Scenario: Chosen-card gallery becomes available
- **WHEN** the user has supplied a question, selected a deck and selected Choose cards mode
- **THEN** the searchable deck gallery and ordered selection are available with the requested count clearly indicated

#### Scenario: Chosen start requires the full ordered selection
- **WHEN** Choose cards mode is active
- **THEN** Start reading becomes available only when the question, deck and count are valid and exactly the requested number of distinct cards has been selected

#### Scenario: Conditional steps preserve motion preferences
- **WHEN** mode changes show or hide the chosen-card step
- **THEN** the existing step-transition and reduced-motion requirements continue to apply
````

## openspec/changes/specified-card-readings/specs/reading-ui-pages-and-navigation/spec.md

````text
## MODIFIED Requirements

### Requirement: New Reading SHALL collect reading inputs before draw
The New Reading page at `/new`, distinct from the Home dashboard, SHALL collect a non-whitespace question, one deck, a card count from 1 through 7, and a mutually exclusive Random draw or Choose cards mode. Random draw SHALL be the default. The selected deck SHALL contain at least the requested number of distinct cards. The page SHALL provide a Start Draw action for Random draw and a Start reading action for Choose cards. Mixed chosen/random readings SHALL NOT be supported.

#### Scenario: Fresh reading setup
- **WHEN** a fresh Home/New Reading setup is shown
- **THEN** the question input is empty and shows placeholder hint text "The question for this reading"

#### Scenario: Visiting Home resets draft question input
- **WHEN** the user deliberately navigates to a fresh Home/New Reading setup from another page
- **THEN** the question input is reset to an empty value with the placeholder hint text

#### Scenario: Preserve an in-progress setup
- **WHEN** an in-progress setup rerenders for cache progress or network status
- **THEN** the question and valid setup selections are retained

#### Scenario: Start a random reading
- **WHEN** the user supplies a question, deck and valid card count in Random draw mode and activates Start Draw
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
- **THEN** its face becomes visible and the unedited interpretation draft is updated without gating access to interpretation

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
- **THEN** the system persists the reading locally with its final card order and navigates to Reading Detail (Saved)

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
Choose cards mode SHALL provide a visual gallery containing only cards from the currently selected deck. Each card SHALL show its face image and display name, with a clear selected state and its selected position when applicable. Search SHALL match card display names case-insensitively. The selected-card list SHALL remain visible independently of gallery filtering.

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
````

## openspec/changes/ui-overhaul-2026/specs/home-screen-ritual-flow/spec.md

````text
## MODIFIED Requirements

### Requirement: New Reading SHALL present question input as the sole initial setup control
New Reading SHALL initially expose only the question input area and SHALL focus its textarea on deliberate fresh entry. Deck/count/start controls SHALL stay hidden until their preceding inputs are supplied. Cache/network refreshes and subsequent interaction SHALL not steal focus or reset an in-progress question. This setup is distinct from the Home dashboard.

#### Scenario: Enter a fresh setup
- **WHEN** the user deliberately enters a fresh New Reading setup
- **THEN** the empty question textarea is focused and later setup controls are hidden

#### Scenario: Preserve interaction focus
- **WHEN** cache/network updates refresh an in-progress setup
- **THEN** current question, valid setup state and user control focus are preserved

#### Scenario: Supply a question and deck
- **WHEN** the user enters a non-whitespace question and selects a deck
- **THEN** deck selection and then count/start controls become available in order

### Requirement: Deck selector SHALL use visual tiles instead of a dropdown
The setup deck selector SHALL display each deck's name and a preview using its first card face when available, with the cardback as fallback. Tiles SHALL remain in a horizontally scrollable row with distinct selected styling. In addition to native Tab/Enter/Space behavior, arrow keys SHALL move focus between deck tiles without starting a reading.

#### Scenario: Select a visual deck tile
- **WHEN** the user activates a deck tile
- **THEN** that deck is selected and its selected styling is updated

#### Scenario: Navigate tiles with arrow keys
- **WHEN** a setup deck tile has keyboard focus and an arrow navigation key is pressed
- **THEN** focus moves predictably among deck tiles without starting or navigating away from setup

#### Scenario: Activate a tile using a keyboard
- **WHEN** a deck tile has keyboard focus and Enter or Space is pressed
- **THEN** that tile is activated as a deck selection without starting a reading
````

## openspec/changes/ui-overhaul-2026/specs/card-reveal-cinematic/spec.md

````text
## MODIFIED Requirements

### Requirement: Card reveal SHALL use a 3D flip animation
Random cards SHALL use front/back faces and CSS 3D transforms for ordinary user-initiated reveal. Under reduced motion they SHALL use a non-3D crossfade rather than a reveal rotation. This remaining enhancement SHALL preserve immediate face-up entry for chosen cards when that feature is applied, and SHALL not replay entrance or zoom animations.

#### Scenario: Reveal with ordinary motion
- **WHEN** the user reveals a random card or activates Reveal All
- **THEN** the affected cards animate from cardback to front using the normal flip treatment

#### Scenario: Reveal with reduced motion
- **WHEN** a random card is revealed with reduced motion preferred
- **THEN** it changes from cardback to front using a crossfade without a 3D rotation

#### Scenario: Preserve already face-up cards
- **WHEN** a chosen-card reading enters already face-up
- **THEN** no reveal flip or crossfade is introduced on entry
````
