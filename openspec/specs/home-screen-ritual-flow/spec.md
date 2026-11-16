# home-screen-ritual-flow Specification

## Purpose
Define the implemented progressive New Reading setup, visual deck selection, accessible count controls and reduced-motion step presentation. New Reading is separate from dashboard Home; unfinished focus, arrow navigation and layout/artwork decisions remain active.

## Requirements

### Requirement: New Reading SHALL present question input as the sole initial setup control
New Reading SHALL initially expose the question input area, with deck/count/start controls hidden until their preceding inputs are supplied. This setup is distinct from the Home dashboard.

#### Scenario: Enter a fresh setup
- **WHEN** the user enters a fresh New Reading setup
- **THEN** the empty question input is shown and later setup controls are hidden

#### Scenario: Supply a question and deck
- **WHEN** the user enters a non-whitespace question and selects a deck
- **THEN** deck selection and then count/start controls become available in order

### Requirement: Deck selector SHALL use visual tiles instead of a dropdown
The setup deck selector SHALL display each deck's name and a preview using its first card face when available, with the cardback as fallback. Tiles SHALL be arranged in a horizontally scrollable row. Selected state SHALL be visually distinct. Tiles SHALL be native keyboard-focusable controls that support Tab focus and Enter/Space activation.

#### Scenario: Select a visual deck tile
- **WHEN** the user activates a deck tile
- **THEN** that deck is selected and its selected styling is updated

#### Scenario: Activate a tile using a keyboard
- **WHEN** a deck tile has keyboard focus and Enter or Space is pressed
- **THEN** that tile is activated as a deck selection without starting a reading

### Requirement: Card count SHALL use a row of tap-target buttons instead of a dropdown
The setup count control SHALL offer counts 1 through 7 as large buttons, with aria-pressed and visual selection state. Buttons SHALL wrap when their row does not fit, rather than claiming the older single-row requirement is implemented at every width.

#### Scenario: Choose a card count
- **WHEN** the user activates a supported count button
- **THEN** its count is selected and its pressed/visual state distinguishes it from other counts

### Requirement: Step transitions SHALL animate with reduced-motion fallback
Newly disclosed setup steps SHALL use fade/slide entrance treatment unless reduced motion is preferred, in which case they SHALL appear without that animation.

#### Scenario: Disclose a setup step
- **WHEN** a setup step becomes available
- **THEN** it enters with the normal transition or appears immediately under reduced motion
