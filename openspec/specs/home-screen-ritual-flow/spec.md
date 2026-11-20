# home-screen-ritual-flow Specification

## Purpose
Define the implemented progressive New Reading setup, visual deck selection, accessible count controls and reduced-motion step presentation. New Reading is separate from dashboard Home; fresh-question focus is implemented and promoted with chosen-reading setup; arrow-key deck navigation remains active UI work.

## Requirements

### Requirement: New Reading SHALL present question input as the sole initial setup control
The New Reading page at `/new`, distinct from the Home dashboard, SHALL initially show only the question input area. After a non-whitespace question is supplied, the flow SHALL progressively expose deck selection, card count and mutually exclusive Random draw / Choose cards controls. Choose cards mode SHALL additionally expose the selected-deck gallery and ordered selection before the reading can start. Random draw SHALL remain the initial mode. Deliberate fresh entry SHALL focus the question textarea, abandon the prior active reading and reset draft-only choices and gallery search. Retained deck/count defaults alone SHALL NOT authorize Draw. Cache/network refreshes and subsequent interaction SHALL preserve the current question, valid setup state and control focus without repeatedly stealing focus. A legitimate nonfresh return to the still-active started reading SHALL retain its revealed cards and interpretation.

#### Scenario: Enter a fresh setup
- **WHEN** the user opens a fresh New Reading setup
- **THEN** only the question textarea is visible and focused; deck, count, mode and chosen-card controls are not visible

#### Scenario: Preserve interaction focus
- **WHEN** cache/network updates refresh an in-progress setup
- **THEN** current question, valid setup state and user control focus are preserved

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

### Requirement: Deck selector SHALL use visual tiles instead of a dropdown
The setup deck selector SHALL display each deck's name and a preview using its first card face when available, with the cardback as fallback. Tiles SHALL be arranged in a horizontally scrollable row. Selected state SHALL be visually distinct. Tiles SHALL be native keyboard-focusable controls that support Tab focus and Enter/Space activation.

#### Scenario: Select a visual deck tile
- **WHEN** the user activates a deck tile
- **THEN** that deck is selected and its selected styling is updated

#### Scenario: Activate a tile using a keyboard
- **WHEN** a deck tile has keyboard focus and Enter or Space is pressed
- **THEN** that tile is activated as a deck selection without starting a reading

### Requirement: Card count SHALL use a row of tap-target buttons instead of a dropdown
The setup count control SHALL offer counts 1 through 7 as large buttons, with aria-pressed and visual selection state. Buttons SHALL wrap when their row does not fit so narrow layouts retain usable tap targets.

#### Scenario: Choose a card count
- **WHEN** the user activates a supported count button
- **THEN** its count is selected and its pressed/visual state distinguishes it from other counts

### Requirement: Step transitions SHALL animate with reduced-motion fallback
Newly disclosed setup steps SHALL use fade/slide entrance treatment unless reduced motion is preferred, in which case they SHALL appear without that animation.

#### Scenario: Disclose a setup step
- **WHEN** a setup step becomes available
- **THEN** it enters with the normal transition or appears immediately under reduced motion
