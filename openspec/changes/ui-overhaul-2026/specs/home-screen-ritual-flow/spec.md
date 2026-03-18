## ADDED Requirements

### Requirement: Home SHALL present question input as the sole focused element on load
The Home/New Reading page SHALL show only the question input area on initial load, with no deck or card-count controls visible until the user has entered a question.

#### Scenario: Home loads with only question visible
- **WHEN** the user opens the Home/New Reading page
- **THEN** only the question textarea is visible and focused; the deck selector and card-count controls are not visible

#### Scenario: Deck selector appears after question is entered
- **WHEN** the user types any non-whitespace characters into the question textarea
- **THEN** the deck selector step animates into view below the question

#### Scenario: Card count selector appears after deck is chosen
- **WHEN** the user selects a deck
- **THEN** the card count selector step animates into view below the deck selector

#### Scenario: Draw button appears after all three steps are complete
- **WHEN** the user has a non-empty question, a selected deck, and a selected card count
- **THEN** the Draw cards button animates into view

### Requirement: Deck selector SHALL use visual tiles instead of a dropdown
The deck selector step SHALL display each available deck as a visual tile showing the deck's cardback image and name, arranged in a horizontally scrollable row.

#### Scenario: Deck tile shows cardback thumbnail
- **WHEN** the deck selector step is visible
- **THEN** each deck is represented by a tile containing the deck's cardback image and the deck display name

#### Scenario: Selected deck tile is visually distinguished
- **WHEN** the user selects a deck tile
- **THEN** the selected tile has a distinct selected state (border or highlight) differentiating it from unselected tiles

#### Scenario: Deck tile keyboard navigation
- **WHEN** the deck selector row has keyboard focus
- **THEN** the user can navigate between tiles using arrow keys and select with Enter or Space

### Requirement: Card count SHALL use a row of tap-target buttons instead of a dropdown
The card count selector step SHALL display counts 1 through 7 as individual large tap-target buttons in a horizontal row.

#### Scenario: Card count button row displayed
- **WHEN** the card count step is visible
- **THEN** seven buttons labelled 1 through 7 are shown in a single row with sufficient tap-target size

#### Scenario: Selected card count is visually distinguished
- **WHEN** the user selects a card count button
- **THEN** the selected button has a distinct selected state using aria-pressed and visual treatment

### Requirement: Step transitions SHALL animate with reduced-motion fallback
Each step that appears SHALL animate into view; if the user prefers reduced motion the step SHALL appear instantly without animation.

#### Scenario: Step animates in by default
- **WHEN** a step becomes visible and no reduced-motion preference is set
- **THEN** the step transitions in with a fade and slide animation

#### Scenario: Step appears instantly with reduced-motion preference
- **WHEN** a step becomes visible and the user has prefers-reduced-motion: reduce set
- **THEN** the step appears immediately without animation
