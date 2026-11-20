## MODIFIED Requirements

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
